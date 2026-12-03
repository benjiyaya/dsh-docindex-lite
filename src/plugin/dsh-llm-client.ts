/**
 * DocIndex's LLM backend, implemented over the harness's own model service.
 *
 * This is the piece that makes the plugin zero-config. The upstream framework
 * talks to an OpenAI-compatible endpoint it is given an API key for; here we
 * implement the same {@link DocIndexLLMClient} interface on top of `ctx.llm`, so
 * summarization and branch scoring run on the model the user already selected in
 * DSH, billed through the harness's own accounting.
 *
 * Two details worth knowing:
 *
 *   - **The route is scoped per tool call.** DocIndex calls the LLM from deep
 *     inside the ingest pipeline, far from the tool that started it, but the
 *     provider/model to use belongs to the *calling agent*. An
 *     `AsyncLocalStorage` scope carries the route and abort signal down without
 *     threading them through every framework signature — and, unlike a mutable
 *     field, it stays correct when two tool calls run concurrently.
 *
 *   - **Cost is reported as tokens, not invented dollars.** DSH meters real
 *     usage centrally, so fabricating a USD figure from a hardcoded price table
 *     would be worse than useless. `cost` stays 0 unless the user configures
 *     prices; token counts are accumulated and surfaced instead.
 *
 * @module plugin/dsh-llm-client
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { Context } from "@deepseek-ai/cordis";
import {
  BlockAssembler,
  createUserMessage,
  type ContentBlock,
  type GenerateOptions,
  type Message,
} from "@deepseek-ai/dsh-llm";
import type {
  CompletionOptions,
  CompletionResult,
  DocIndexLLMClient,
} from "../docindex/config/llm-client.js";

/**
 * DocIndex's own messages are attributed to the plugin, not to a user turn.
 *
 * `MessageSourceMap` is declared merge-extensible for exactly this: a producer
 * adds its kind instead of borrowing someone else's, which is what four first-party
 * tool packages do. Without the declaration the calls below type-error against the
 * running dsh-llm even though the runtime has accepted `{ kind: "plugin" }` all
 * along — this brings the types in line with what is already being sent, and
 * changes no bytes on the wire.
 *
 * A consumer that does not know this kind renders it as opaque content, which is
 * the documented fall-through for unknown sources.
 */
declare module "@deepseek-ai/dsh-llm" {
  interface MessageSourceMap {
    /** A model call a plugin made for itself, named by the plugin that made it. */
    plugin: {
      kind: "plugin";
      plugin: string;
    };
  }
}

/** The per-call routing context DocIndex's LLM calls execute under. */
export interface LlmScope {
  provider: string;
  model: string;
  /** Session the work belongs to, for attribution. */
  sessionId?: GenerateOptions["sessionId"];
  /** Cancellation from the owning tool call. */
  signal?: AbortSignal;
}

const scopeStore = new AsyncLocalStorage<LlmScope>();

/**
 * Run `fn` with the model route and cancellation of the current tool call bound
 * for every DocIndex LLM call it makes.
 */
export function withLlmScope<T>(scope: LlmScope, fn: () => Promise<T>): Promise<T> {
  return scopeStore.run(scope, fn);
}

/** Optional USD-per-1K-token prices, if the user wants dollar rollups. */
export interface TokenPrices {
  input: number;
  output: number;
}

/**
 * Floor applied to every output-token budget.
 *
 * The DocIndex framework was written against non-reasoning models, so its call
 * sites ask for very little output — 5 tokens for a yes/no verification, 100 for
 * a one-sentence description, as few as 40 for a batch of branch scores. On a
 * reasoning model those budgets are consumed by internal reasoning before any
 * visible text is emitted, so the answer arrives truncated or empty.
 *
 * That failure is silent and costly: document descriptions quietly fall back to
 * the filename, and branch scores quietly come back unparseable, which downgrades
 * retrieval from the reasoning walk to BM25-only without saying so.
 *
 * Raising the floor here fixes every call site at once, and this is the right
 * layer for it: how much headroom a model needs to produce N *useful* tokens is a
 * property of the model backend, not of any individual prompt.
 */
const DEFAULT_MIN_OUTPUT_TOKENS = 2048;

export interface DshLlmClientOptions {
  ctx: Context;
  /** Route used when no scope is active (e.g. background maintenance). */
  fallbackRoute?: { provider: string; model: string };
  /** Enables USD cost rollups. Omit to report token counts only. */
  prices?: TokenPrices;
  /**
   * Minimum output-token budget per call. Defaults to
   * {@link DEFAULT_MIN_OUTPUT_TOKENS}. Set it to 0 to honour each call site's own
   * (small) request verbatim, which is only safe on a non-reasoning model.
   */
  minOutputTokens?: number;
}

/** Running token totals, surfaced so ingest can report real usage. */
export interface TokenTally {
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

export class DshLlmClient implements DocIndexLLMClient {
  private readonly ctx: Context;
  private readonly fallbackRoute?: { provider: string; model: string };
  private readonly prices?: TokenPrices;
  private readonly minOutputTokens: number;
  private tally: TokenTally = { inputTokens: 0, outputTokens: 0, calls: 0 };

  constructor(opts: DshLlmClientOptions) {
    this.ctx = opts.ctx;
    this.fallbackRoute = opts.fallbackRoute;
    this.prices = opts.prices;
    this.minOutputTokens = opts.minOutputTokens ?? DEFAULT_MIN_OUTPUT_TOKENS;
  }

  /** Snapshot the token totals accumulated so far. */
  usage(): TokenTally {
    return { ...this.tally };
  }

  /** Reset the token totals (called at the start of an ingest). */
  resetUsage(): void {
    this.tally = { inputTokens: 0, outputTokens: 0, calls: 0 };
  }

  async complete(opts: CompletionOptions): Promise<CompletionResult> {
    const message = createUserMessage({
      content: [{ type: "text", text: opts.prompt }],
      source: { kind: "plugin", plugin: "dsh-docindex-lite" },
    });
    return this.run([message], {
      ...(opts.system !== undefined ? { system: opts.system } : {}),
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      ...(opts.maxTokens !== undefined ? { maxTokens: opts.maxTokens } : {}),
    });
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /** Drive one streamed model call and assemble its text. */
  private async run(
    messages: Message[],
    extra: {
      system?: string;
      temperature?: number;
      maxTokens?: number;
    },
  ): Promise<CompletionResult> {
    const scope = this.requireScope();
    const llm = this.ctx.get("llm");
    if (llm === undefined) {
      throw new Error("the llm service is not available");
    }

    const options: GenerateOptions = {
      provider: scope.provider,
      model: scope.model,
      messages,
      ...(extra.system !== undefined ? { system: extra.system } : {}),
      ...(extra.temperature !== undefined
        ? { temperature: extra.temperature }
        : {}),
      // Raise the caller's budget to the configured floor. See
      // DEFAULT_MIN_OUTPUT_TOKENS for why the framework's own numbers are too
      // small for a reasoning model.
      ...(extra.maxTokens !== undefined || this.minOutputTokens > 0
        ? {
            maxTokens: Math.max(extra.maxTokens ?? 0, this.minOutputTokens),
          }
        : {}),
      ...(scope.sessionId !== undefined ? { sessionId: scope.sessionId } : {}),
      ...(scope.signal !== undefined ? { signal: scope.signal } : {}),
    };

    const assembler = new BlockAssembler();
    for await (const chunk of llm.stream(options)) {
      scope.signal?.throwIfAborted();
      assembler.push(chunk);
    }

    const text = assembler
      .blocks()
      .filter((b): b is Extract<ContentBlock, { type: "text" }> => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

    const usage = assembler.usage;
    if (usage) {
      this.tally = {
        inputTokens: this.tally.inputTokens + usage.inputTokens,
        outputTokens: this.tally.outputTokens + usage.outputTokens,
        calls: this.tally.calls + 1,
      };
    } else {
      this.tally = { ...this.tally, calls: this.tally.calls + 1 };
    }

    return { content: text, cost: this.priceOf(usage) };
  }

  /** USD for one call, or 0 when no price table is configured. */
  private priceOf(
    usage: { inputTokens: number; outputTokens: number } | undefined,
  ): number {
    if (!usage || !this.prices) return 0;
    const value =
      (usage.inputTokens / 1000) * this.prices.input +
      (usage.outputTokens / 1000) * this.prices.output;
    return Math.round(value * 1e6) / 1e6;
  }

  /**
   * Resolve the active route, or explain precisely why there is none. Ingest
   * runs entirely inside {@link withLlmScope}, so a miss here is a programming
   * error rather than something the user did wrong.
   */
  private requireScope(): LlmScope {
    const scope = scopeStore.getStore();
    if (scope) return scope;
    if (this.fallbackRoute) {
      return { provider: this.fallbackRoute.provider, model: this.fallbackRoute.model };
    }
    throw new Error(
      "no model route is active for this DocIndex call, and no fallback " +
        "provider/model is configured",
    );
  }
}
