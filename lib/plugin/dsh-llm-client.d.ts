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
import type { Context } from "@deepseek-ai/cordis";
import { type GenerateOptions } from "@deepseek-ai/dsh-llm";
import type { CompletionOptions, CompletionResult, DocIndexLLMClient } from "../docindex/config/llm-client.js";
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
/**
 * Run `fn` with the model route and cancellation of the current tool call bound
 * for every DocIndex LLM call it makes.
 */
export declare function withLlmScope<T>(scope: LlmScope, fn: () => Promise<T>): Promise<T>;
/** Optional USD-per-1K-token prices, if the user wants dollar rollups. */
export interface TokenPrices {
    input: number;
    output: number;
}
export interface DshLlmClientOptions {
    ctx: Context;
    /** Route used when no scope is active (e.g. background maintenance). */
    fallbackRoute?: {
        provider: string;
        model: string;
    };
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
export declare class DshLlmClient implements DocIndexLLMClient {
    private readonly ctx;
    private readonly fallbackRoute?;
    private readonly prices?;
    private readonly minOutputTokens;
    private tally;
    constructor(opts: DshLlmClientOptions);
    /** Snapshot the token totals accumulated so far. */
    usage(): TokenTally;
    /** Reset the token totals (called at the start of an ingest). */
    resetUsage(): void;
    complete(opts: CompletionOptions): Promise<CompletionResult>;
    /** Drive one streamed model call and assemble its text. */
    private run;
    /** USD for one call, or 0 when no price table is configured. */
    private priceOf;
    /**
     * Resolve the active route, or explain precisely why there is none. Ingest
     * runs entirely inside {@link withLlmScope}, so a miss here is a programming
     * error rather than something the user did wrong.
     */
    private requireScope;
}
//# sourceMappingURL=dsh-llm-client.d.ts.map