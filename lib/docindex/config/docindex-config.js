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
export const docIndexConfigSchema = z.object({
    // ── Ingest ──────────────────────────────────────────────────────────────
    /** Max pages to scan for a table-of-contents before falling back to font heuristics. */
    tocCheckPageNum: z.coerce.number().int().min(1).max(100).default(20),
    /** Max pages a single leaf node may span before recursive splitting. */
    maxPageNumEachNode: z.coerce.number().int().min(1).max(200).default(10),
    /** Max tokens a single leaf node may contain before recursive splitting. */
    maxTokenNumEachNode: z.coerce.number().int().min(1000).max(200_000).default(20_000),
    /**
     * Largest source file this pipeline will read, in bytes.
     *
     * Text extraction happens in memory, and a compressed container can declare
     * far more text than the file weighs (a .docx is a zip). The cap bounds both
     * the file and what it declares on the way out.
     */
    maxDocumentBytes: z.coerce.number().int().min(1024).max(2_147_483_648).default(67_108_864),
    /** Nodes shorter than this (in tokens) skip the LLM summary call and keep raw text. */
    summaryTokenThreshold: z.coerce.number().int().min(50).max(10_000).default(500),
    /** Fuse.js score (0–100) at/above which a header/page match is accepted confidently. */
    fuzzyAcceptThreshold: z.coerce.number().int().min(0).max(100).default(85),
    /** Fuse.js score below which a header/page match is rejected confidently. */
    fuzzyRejectThreshold: z.coerce.number().int().min(0).max(100).default(60),
    // ── Duplicate detection ─────────────────────────────────────────────────
    /** Compare a parsed document against the base before indexing it. */
    duplicateCheck: z.coerce.boolean().default(true),
    /**
     * Similarity at or above which an ingest is refused.
     *
     * 0.85 sits above every non-duplicate measured on a real base (the highest was
     * 0.60, two screenshots of the same app) and below every true duplicate
     * (0.895–0.905). See docindex/retrieve/similarity.ts for the table.
     */
    duplicateRefuseThreshold: z.coerce.number().min(0.5).max(1).default(0.85),
    /** Similarity at or above which a successful ingest reports the near-match. */
    duplicateWarnThreshold: z.coerce.number().min(0.3).max(1).default(0.7),
    // ── Retrieval ───────────────────────────────────────────────────────────
    /** BM25 confidence (0–1) at/above which the fast-track path returns top-K directly. */
    bm25FastTrackConfidence: z.coerce.number().min(0).max(1).default(0.8),
    /** Default number of nodes the retriever returns. */
    defaultTopK: z.coerce.number().int().min(1).max(50).default(5),
    /** Max steps the reasoning retriever loop may take before forcing a return. */
    maxRetrieveSteps: z.coerce.number().int().min(1).max(20).default(6),
    /** Soft token budget for the assembled context bundle. */
    contextTokenBudget: z.coerce.number().int().min(500).max(64_000).default(8_000),
});
/**
 * Build a DocIndexConfig from raw (possibly partial) input, applying defaults.
 * Invalid values throw (caller should wrap in try/catch or pre-validate).
 */
export function loadDocIndexConfig(raw = {}) {
    return docIndexConfigSchema.parse(raw);
}
//# sourceMappingURL=docindex-config.js.map