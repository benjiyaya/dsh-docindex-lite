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
/**
 * The default OpenAI-compatible implementation of {@link DocIndexLLMClient}.
 * Works against any endpoint exposing `/chat/completions`.
 */
export declare class OpenAICompatibleLLMClient implements DocIndexLLMClient {
    private readonly llm;
    constructor(llm: LLMConfig);
    /** Run a text completion. */
    complete(opts: CompletionOptions): Promise<CompletionResult>;
}
//# sourceMappingURL=llm-client.d.ts.map