/**
 * Minimal OpenAI-compatible LLM client for DocIndex.
 *
 * DocIndex reuses the main agent LLM config (API_KEY / API_BASE_URL / MODEL) —
 * there is no separate retrieve/ingest model (design decision 7). This client
 * mirrors the call shape used elsewhere in the codebase
 * (src/cognitive/conversation-compressor.ts) so behavior stays consistent.
 *
 * Kept deliberately small: plain completions. No streaming, no tool-calling,
 * no vision — DocIndex's retriever uses structured text prompts, and this build
 * ingests text only.
 */

import type { LLMConfig } from "../../llm-config.js";

/** A text-only completion request. */
export interface CompletionOptions {
  /** System instruction (optional). */
  system?: string;
  /** User prompt. */
  prompt: string;
  /** Sampling temperature (default 0 — deterministic ingest/verify). */
  temperature?: number;
  /** Max tokens to generate. */
  maxTokens?: number;
}

/** Result of an LLM call, including a rough cost estimate (USD). */
export interface CompletionResult {
  content: string;
  /** Estimated USD cost of this call (best-effort, for ingest_cost rollup). */
  cost: number;
}

/**
 * The LLM capability surface DocIndex depends on.
 *
 * Declaring this as an interface (rather than hard-wiring the fetch client) is
 * what lets the DSH plugin back DocIndex with the harness's own configured
 * model and credentials — no second API key — while the standalone framework
 * keeps using {@link OpenAICompatibleLLMClient} against any OpenAI-style API.
 */
export interface DocIndexLLMClient {
  /** Run a text completion. */
  complete(opts: CompletionOptions): Promise<CompletionResult>;
}

/** Best-effort per-1K-token pricing for cost rollups (USD). Update as needed. */
const PRICE_PER_1K = {
  input: 0.0025,
  output: 0.01,
};

/**
 * The default OpenAI-compatible implementation of {@link DocIndexLLMClient}.
 * Works against any endpoint exposing `/chat/completions`.
 */
export class OpenAICompatibleLLMClient implements DocIndexLLMClient {
  constructor(private readonly llm: LLMConfig) {}

  /** Run a text completion. */
  async complete(opts: CompletionOptions): Promise<CompletionResult> {
    const messages = [
      ...(opts.system ? [{ role: "system", content: opts.system }] : []),
      { role: "user", content: opts.prompt },
    ];
    const url = `${this.llm.baseUrl}/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.llm.apiKey}`,
      },
      body: JSON.stringify({
        model: this.llm.model,
        messages,
        temperature: opts.temperature ?? 0,
        max_tokens: opts.maxTokens,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`DocIndex LLM error ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = data.choices?.[0]?.message?.content?.trim() ?? "";
    const cost = estimateCost(data.usage);
    return { content, cost };
  }
}

/** Best-effort USD cost from token usage. */
function estimateCost(usage?: { prompt_tokens?: number; completion_tokens?: number }): number {
  if (!usage) return 0;
  const inCost = (usage.prompt_tokens ?? 0) / 1000 * PRICE_PER_1K.input;
  const outCost = (usage.completion_tokens ?? 0) / 1000 * PRICE_PER_1K.output;
  return Math.round((inCost + outCost) * 1e6) / 1e6;
}
