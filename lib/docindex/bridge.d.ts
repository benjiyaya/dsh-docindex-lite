/**
 * DocIndex bridge — the public ingest + retrieve entry points.
 *
 * Construct one DocIndex per (database, namespace) and reuse it: the BM25 index
 * is held in memory across calls and warmed at startup via {@link DocIndex.warmStart}.
 *
 * Ingest flow (ingestDocument):
 *   markStatus("indexing") → parse → duplicate check → build tree → summarize →
 *   verify → storeDocument → reindex BM25.
 *
 * Retrieve flow (retrieve):
 *   delegate to the ReasoningRetriever (BM25 fast-track + reasoning walk +
 *   context assembly).
 *
 * Two departures from the upstream framework:
 *
 *   1. **Storage is local SQLite**, not MongoDB + GridFS (see ../kb-database.ts).
 *   2. **The LLM client is injected** as a {@link DocIndexLLMClient}, so a host
 *      application can back summarization and branch scoring with a model it
 *      already has configured instead of a second API key.
 *
 * @module docindex/bridge
 */
import type { KbDatabase } from "../kb-database.js";
import type { DocIndexDocType } from "../types.js";
import type { DocIndexConfig } from "./config/docindex-config.js";
import type { DocIndexLLMClient } from "./config/llm-client.js";
import { DocIndexAdapter } from "./storage/docindex-adapter.js";
import { BM25Index } from "./retrieve/bm25-index.js";
import { type RetrieveOptions } from "./retrieve/reasoning-retriever.js";
import type { RetrieveResult } from "./retrieve/context-assembler.js";
import { DuplicateDetector } from "./duplicate.js";
/** Result of an ingest run. */
export interface IngestResult {
    doc_id: string;
    doc_name: string;
    type: DocIndexDocType;
    status: "indexed" | "error";
    /** Estimated USD cost of the full ingest (LLM summaries + verify). */
    ingest_cost: number;
    /** Number of nodes in the final tree. */
    node_count: number;
    /** Header verification accuracy (0–1). PDFs only. */
    verify_accuracy?: number;
    /**
     * Leaves whose summary call failed and fell back to truncated text.
     *
     * The document is still indexed (its body is searchable), but the reasoning
     * walk over summaries is weaker for those nodes, and the caller should know
     * rather than discovering it as vague answers.
     */
    summaries_failed?: number;
    /**
     * A stored document this one closely resembles, when it was indexed anyway.
     *
     * Present when similarity is at or above the warn threshold but below the
     * refuse threshold — the re-render case (a deck exported to PDF, a Word file
     * of a Markdown document) where the content is genuinely related but not
     * identical enough to block. Callers should surface it: it is how a knowledge
     * base stops accumulating near-copies under different names.
     */
    near_duplicate?: {
        doc_id: string;
        doc_name: string;
        similarity: number;
    };
    error_message?: string;
}
/** Construction options. */
export interface DocIndexOptions {
    /** The open knowledge-base database. */
    kb: KbDatabase;
    /** KB namespace, e.g. "default". Isolates independent knowledge bases. */
    namespace: string;
    agentId?: string;
    /** The model backend used for summaries and branch scoring. */
    llm: DocIndexLLMClient;
    config?: Partial<DocIndexConfig>;
}
export declare class DocIndex {
    readonly adapter: DocIndexAdapter;
    readonly bm25: BM25Index;
    readonly config: DocIndexConfig;
    private readonly parserRegistry;
    private readonly summarizer;
    private readonly verifier;
    private readonly retriever;
    private readonly llmClient;
    /**
     * "Is this already in here?" — see `docindex/duplicate.ts`. Public because a
     * caller that wants to ask without ingesting (the page's pre-flight check)
     * should use the same arithmetic rather than invent its own.
     */
    readonly duplicates: DuplicateDetector;
    private readonly bm25Cache;
    constructor(opts: DocIndexOptions);
    /**
     * Warm the BM25 index from cache. Call once at startup.
     *
     * The cache stores tokens, so it is only usable while the tokenizer that wrote
     * it is the tokenizer reading it. When the stamp does not match (a tokenizer
     * change, or a cache written by an older build), the rows are dropped and
     * rebuilt from the stored trees: derived data, so nothing is lost.
     */
    warmStart(): Promise<void>;
    /**
     * Ingest a file: parse → duplicate check → tree → summarize → store.
     *
     * Marks the document `indexing` at the start and `indexed`/`error` at the end,
     * and re-indexes BM25 on success. Never throws for a bad document — failures
     * come back as `status: "error"` with a message.
     *
     * The one thing it does throw for is a duplicate, and that is deliberate: a
     * near-copy is not a failure of the file, it is a decision the caller has to
     * make, and swallowing it into `status: "error"` would bury it among parse
     * errors. `force: true` makes the caller's decision explicit.
     */
    ingestDocument(filePath: string, options?: {
        force?: boolean;
        signal?: AbortSignal;
    }): Promise<IngestResult>;
    /** Retrieve a context bundle for a query. */
    retrieve(query: string, opts?: RetrieveOptions): Promise<RetrieveResult>;
    /** Delete a document and every trace of it (tree, BM25 rows). */
    deleteDocument(docId: string): Promise<boolean>;
    /** Generate a one-sentence document description. */
    private generateDocDescription;
}
//# sourceMappingURL=bridge.d.ts.map