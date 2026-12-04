/**
 * DocIndex configuration — Zod schema + loader.
 *
 * Design decision (locked): DocIndex reuses the main agent LLM config
 * (API_KEY / API_BASE_URL / MODEL) for both ingest and retrieval. There is no
 * separate retrieve-model or tiered-model block. Deterministic font-based
 * heading detection replaces LLM TOC detection for clean digital PDFs, which
 * is what offsets the loss of tiering.
 *
 * This schema holds only the tunable ingest/retrieval knobs — no credentials.
 * Credentials come from the shared LLMConfig (see ../../llm-config.ts).
 */
import { z } from "zod";
/** DocIndex tunable configuration. */
export declare const docIndexConfigSchema: z.ZodObject<{
    /** Max pages to scan for a table-of-contents before falling back to font heuristics. */
    tocCheckPageNum: z.ZodDefault<z.ZodNumber>;
    /** Max pages a single leaf node may span before recursive splitting. */
    maxPageNumEachNode: z.ZodDefault<z.ZodNumber>;
    /** Max tokens a single leaf node may contain before recursive splitting. */
    maxTokenNumEachNode: z.ZodDefault<z.ZodNumber>;
    /**
     * Largest source file this pipeline will read, in bytes.
     *
     * Text extraction happens in memory, and a compressed container can declare
     * far more text than the file weighs (a .docx is a zip). The cap bounds both
     * the file and what it declares on the way out.
     */
    maxDocumentBytes: z.ZodDefault<z.ZodNumber>;
    /** Nodes shorter than this (in tokens) skip the LLM summary call and keep raw text. */
    summaryTokenThreshold: z.ZodDefault<z.ZodNumber>;
    /** Fuse.js score (0–100) at/above which a header/page match is accepted confidently. */
    fuzzyAcceptThreshold: z.ZodDefault<z.ZodNumber>;
    /** Fuse.js score below which a header/page match is rejected confidently. */
    fuzzyRejectThreshold: z.ZodDefault<z.ZodNumber>;
    /** Compare a parsed document against the base before indexing it. */
    duplicateCheck: z.ZodDefault<z.ZodBoolean>;
    /**
     * Similarity at or above which an ingest is refused.
     *
     * 0.85 sits above every non-duplicate measured on a real base (the highest was
     * 0.60, two screenshots of the same app) and below every true duplicate
     * (0.895–0.905). See docindex/retrieve/similarity.ts for the table.
     */
    duplicateRefuseThreshold: z.ZodDefault<z.ZodNumber>;
    /** Similarity at or above which a successful ingest reports the near-match. */
    duplicateWarnThreshold: z.ZodDefault<z.ZodNumber>;
    /** BM25 confidence (0–1) at/above which the fast-track path returns top-K directly. */
    bm25FastTrackConfidence: z.ZodDefault<z.ZodNumber>;
    /** Default number of nodes the retriever returns. */
    defaultTopK: z.ZodDefault<z.ZodNumber>;
    /** Max steps the reasoning retriever loop may take before forcing a return. */
    maxRetrieveSteps: z.ZodDefault<z.ZodNumber>;
    /** Soft token budget for the assembled context bundle. */
    contextTokenBudget: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    summaryTokenThreshold: number;
    maxTokenNumEachNode: number;
    maxDocumentBytes: number;
    bm25FastTrackConfidence: number;
    defaultTopK: number;
    maxRetrieveSteps: number;
    contextTokenBudget: number;
    duplicateCheck: boolean;
    duplicateRefuseThreshold: number;
    duplicateWarnThreshold: number;
    tocCheckPageNum: number;
    maxPageNumEachNode: number;
    fuzzyAcceptThreshold: number;
    fuzzyRejectThreshold: number;
}, {
    summaryTokenThreshold?: number | undefined;
    maxTokenNumEachNode?: number | undefined;
    maxDocumentBytes?: number | undefined;
    bm25FastTrackConfidence?: number | undefined;
    defaultTopK?: number | undefined;
    maxRetrieveSteps?: number | undefined;
    contextTokenBudget?: number | undefined;
    duplicateCheck?: boolean | undefined;
    duplicateRefuseThreshold?: number | undefined;
    duplicateWarnThreshold?: number | undefined;
    tocCheckPageNum?: number | undefined;
    maxPageNumEachNode?: number | undefined;
    fuzzyAcceptThreshold?: number | undefined;
    fuzzyRejectThreshold?: number | undefined;
}>;
export type DocIndexConfig = z.infer<typeof docIndexConfigSchema>;
/**
 * Build a DocIndexConfig from raw (possibly partial) input, applying defaults.
 * Invalid values throw (caller should wrap in try/catch or pre-validate).
 */
export declare function loadDocIndexConfig(raw?: Partial<DocIndexConfig>): DocIndexConfig;
//# sourceMappingURL=docindex-config.d.ts.map