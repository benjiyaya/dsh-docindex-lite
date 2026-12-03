/**
 * LLM configuration for DocIndex's summarizer, verifier, branch scorer,
 * and doc-description generator.
 *
 * Any OpenAI-compatible API endpoint works.
 *
 * In the parent project this type is Zod-inferred; here it's a plain
 * interface to keep the standalone demo dependency-light.
 */
export interface LLMConfig {
    /** API key for the LLM provider. */
    apiKey: string;
    /** Base URL for the OpenAI-compatible API endpoint. */
    baseUrl: string;
    /** Model identifier (e.g. "gpt-4o", "claude-sonnet-4"). */
    model: string;
    /**
     * Inject empty reasoning_content on assistant turns before API calls.
     * Required by some OpenAI-compatible reasoning endpoints for tool loops.
     */
    patchAssistantReasoningContent?: boolean;
}
//# sourceMappingURL=llm-config.d.ts.map