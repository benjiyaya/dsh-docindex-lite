/**
 * Plugin configuration.
 *
 * Declared with schemastery so DSH validates the `config:` block on the plugin
 * row and fills defaults before {@link apply} sees it. Every field has a working
 * default: installing the plugin and restarting is enough to get a usable
 * knowledge base, with no keys, services, or paths to set up.
 *
 * @module plugin/config
 */
import z from "@deepseek-ai/schemastery";
export interface Config {
    /**
     * Knowledge-base SQLite file. Relative paths resolve against the DSH home
     * directory. Defaults to `<DSH_HOME>/docindex-lite/docindex_lite.sqlite`.
     */
    dbPath?: string;
    /**
     * Namespace, letting one file hold several independent knowledge bases.
     * Switch it to keep, say, work and personal material from seeing each other.
     */
    namespace?: string;
    /** SQLite journal mode. Use a rollback mode on network filesystems. */
    journalMode?: "wal" | "delete" | "truncate" | "persist";
    /** Nodes shorter than this (tokens) skip the LLM summary and keep raw text. */
    summaryTokenThreshold?: number;
    /** Max tokens per leaf node before recursive splitting. */
    maxTokenNumEachNode?: number;
    /**
     * Largest source file the pipeline will read, in bytes (default 64 MB).
     *
     * Applies to files ingested by path and, on the page, to the base64 payload
     * before it is decoded. Also bounds what a .docx may declare inside its zip.
     */
    maxDocumentBytes?: number;
    /** BM25 confidence (0-1) at/above which search skips the reasoning walk. */
    bm25FastTrackConfidence?: number;
    /** Default number of passages returned. */
    defaultTopK?: number;
    /** Max reasoning-walk steps before the retriever must return. */
    maxRetrieveSteps?: number;
    /** Soft token budget for an assembled result bundle. */
    contextTokenBudget?: number;
    /**
     * Provider override for DocIndex's own model calls. By default DocIndex uses
     * whichever model the calling agent is routed to, which is usually what you
     * want; set this to pin ingestion to a cheaper model.
     */
    provider?: string;
    /** Model override paired with {@link provider}. */
    model?: string;
    /** USD per 1K input tokens, enabling dollar rollups on ingest results. */
    inputPricePer1K?: number;
    /** USD per 1K output tokens, enabling dollar rollups on ingest results. */
    outputPricePer1K?: number;
    /**
     * Minimum output-token budget for DocIndex's own model calls.
     *
     * Reasoning models spend output tokens on internal reasoning before emitting
     * visible text, so the framework's small per-call budgets (as low as 5 tokens)
     * come back empty — silently costing you document descriptions and branch
     * scores. This floor keeps them intact. Set to 0 only if you have pinned a
     * non-reasoning model.
     */
    minOutputTokens?: number;
    /**
     * Compare a parsed document against the base before indexing it.
     *
     * Worth its default: a knowledge base that quietly accepts the Word rendering
     * of a Markdown file it already has grows copies, and retrieval then returns
     * the same passage twice under two names. Set to false only if you want every
     * ingest unconditional.
     */
    duplicateCheck?: boolean;
    /** Similarity at or above which an ingest is refused (default 0.85). */
    duplicateRefuseThreshold?: number;
    /** Similarity at or above which a result reports the near-match (0.70). */
    duplicateWarnThreshold?: number;
    /**
     * Serve the knowledge-base page's API at `/api/docindex-lite`.
     *
     * The page itself lives in the browser bundle and needs no setting; this only
     * turns its data source on or off. Leave it on to get the documents table and
     * the knowledge graph; turn it off to keep the plugin tools-only.
     */
    enableUi?: boolean;
    /** Largest browser-uploaded file the page will stage, in bytes. */
    maxUploadBytes?: number;
    /** Where uploads are staged before ingestion; empty means beside the database. */
    uploadDir?: string;
    /** Upper bound on section nodes one graph response may carry. */
    graphMaxNodes?: number;
}
export declare const Config: z<Config>;
/** Config with every default applied, as {@link apply} actually receives it. */
export type ResolvedConfig = Required<Config>;
//# sourceMappingURL=config.d.ts.map