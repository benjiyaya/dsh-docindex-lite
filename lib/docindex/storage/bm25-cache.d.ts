/**
 * BM25 warm cache.
 *
 * The BM25 index itself is in-memory (see ../retrieve/bm25-index.ts). To keep
 * cold starts fast, each node's tokenized title+summary is persisted to
 * `docindex_bm25`, so the index rehydrates from a single query instead of
 * re-walking every tree and re-tokenizing every node.
 *
 * Scoring lives in the in-memory index; this module is pure persistence. Rows
 * cascade away with their document, so a deleted document can never leave
 * orphan tokens that resolve to nothing at retrieval time.
 *
 * @module docindex/storage/bm25-cache
 */
import type { KbDatabase } from "../../kb-database.js";
/** One node's tokenization record, as used by the in-memory index. */
export interface BM25NodeRecord {
    doc_id: string;
    node_id: string;
    title: string;
    tokens: string[];
}
export declare class BM25Cache {
    private readonly db;
    private readonly namespace;
    constructor(kb: KbDatabase, namespace: string);
    /**
     * Rehydrate all cached node records for this namespace. Used at startup to
     * warm the in-memory BM25 index without re-tokenizing trees.
     */
    loadAll(): Promise<BM25NodeRecord[]>;
    /**
     * Persist node records for a single document, replacing any prior records for
     * that document. Called after each ingest so the cache never disagrees with
     * the stored tree.
     */
    storeForDoc(docId: string, records: BM25NodeRecord[]): Promise<void>;
    /** Drop all cached records for a document (used on document deletion). */
    dropForDoc(docId: string): Promise<void>;
}
//# sourceMappingURL=bm25-cache.d.ts.map