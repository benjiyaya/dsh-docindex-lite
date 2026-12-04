/**
 * DocIndex SQLite adapter.
 *
 * Owns the knowledge base's metadata tables:
 *   - `docindex_docs`   — document metadata
 *   - `docindex_trees`  — tree structures + cached source text (one row per doc)
 *
 * A port of the upstream MongoDB adapter to `node:sqlite`. The public method
 * surface is deliberately identical, so the ingest and retrieval pipelines above
 * it are untouched by the storage swap.
 *
 * Lazy loading is structural, exactly as upstream: `getDocumentStructure`
 * returns only titles + node_ids + summaries (text stripped) — what the
 * retriever reasons over — while `getNode`/`getNodes` fetch full text on demand
 * for the passages actually being returned. The retriever never pulls a full
 * tree just to rank it.
 *
 * @module docindex/storage/docindex-adapter
 */
import type { KbDatabase } from "../../kb-database.js";
import type { DocIndexDocDocument, DocIndexDocType, DocIndexStatus, DocNode } from "../../types.js";
/** Metadata accepted by storeDocument(). */
export interface DocIndexStoreMeta {
    doc_name: string;
    doc_description: string;
    type: DocIndexDocType;
    page_count?: number;
    line_count?: number;
    source_path?: string;
    source_url?: string;
    tags?: string[];
    parser_used?: string;
    ingest_cost?: number;
}
/** Options for the adapter. */
export interface DocIndexAdapterOptions {
    kb: KbDatabase;
    /** KB namespace ("default" unless the user keeps separate knowledge bases). */
    namespace: string;
    agentId?: string;
}
/** Result of storing a document. */
export interface DocIndexStoreResult {
    doc_id: string;
    doc_name: string;
    type: DocIndexDocType;
}
/** A single node with its location resolved (used by the retriever). */
export interface ResolvedNode {
    doc_id: string;
    node: DocNode;
    /** Path of titles from root to this node. */
    breadcrumbs: string[];
}
export declare class DocIndexAdapter {
    private readonly db;
    private readonly namespace;
    private readonly agentId;
    constructor(options: DocIndexAdapterOptions);
    /** Mint a namespaced DocIndex node id. */
    static newNodeId(): string;
    /**
     * Upsert a metadata row marking ingest status (no tree yet). Returns the
     * doc_id used. Called at the start of ingest and on error.
     *
     * Re-ingesting the same path reuses its doc_id, so a document is refreshed in
     * place instead of accumulating duplicates.
     */
    markStatus(sourcePath: string, status: DocIndexStatus, opts?: {
        docId?: string;
        docName?: string;
        type?: DocIndexDocType;
        errorMessage?: string;
    }): Promise<string>;
    /**
     * Store a finished document: metadata + tree + cached source text. Written in
     * one transaction, so a crash can never leave a document marked `indexed`
     * without the tree that claim depends on.
     */
    storeDocument(docId: string, meta: DocIndexStoreMeta, structure: DocNode[], pages?: Array<{
        page: number;
        content: string;
    }>): Promise<DocIndexStoreResult>;
    /** List all documents in this namespace (metadata only, newest first). */
    listDocuments(): Promise<DocIndexDocDocument[]>;
    /** List only documents that have a non-empty indexed tree. */
    listIndexedDocuments(): Promise<DocIndexDocDocument[]>;
    /**
     * List documents that have a stored tree, whatever their status.
     *
     * A failed re-ingest leaves the previous tree in place, and that tree is what
     * BM25 is built from, so pruning the cache by status discarded usable data.
     */
    listDocumentsWithTrees(): Promise<DocIndexDocDocument[]>;
    /**
     * Close out rows a dead process left in `indexing`.
     *
     * Nothing else reconciles them: the ledger that shows live work is in memory,
     * so a crashed ingest would otherwise display as running forever.
     */
    reconcileInterrupted(message: string): Promise<number>;
    getDocument(docId: string): Promise<DocIndexDocDocument | null>;
    /**
     * Find a document by source path, comparing case- and separator-insensitively
     * so `C:\a\B.pdf` and `c:/a/b.pdf` resolve to the same document.
     */
    findBySourcePath(sourcePath: string): Promise<DocIndexDocDocument | null>;
    /**
     * Get the tree structure with `text` and `bm25_tokens` stripped — titles,
     * node_ids, summaries and shape only. This is the lazy view the retriever
     * reasons over; full text is fetched per node via getNode()/getNodes().
     */
    getDocumentStructure(docId: string): Promise<DocNode[] | null>;
    /** Get the full tree (with text). */
    getDocumentStructureFull(docId: string): Promise<DocNode[] | null>;
    /**
     * Fetch a single node by id (deep search), with breadcrumbs from the root.
     * The retriever's lazy-load primitive.
     */
    getNode(docId: string, nodeId: string): Promise<ResolvedNode | null>;
    /**
     * Batch fetch multiple nodes from one document. Used by the context assembler
     * to pack the winning nodes into a single retrieval result.
     */
    getNodes(docId: string, nodeIds: string[]): Promise<ResolvedNode[]>;
    /** Get cached source text by page number. */
    getPages(docId: string, pageNumbers: number[]): Promise<Array<{
        page: number;
        content: string;
    }>>;
    /** Read a small key/value flag (see `TABLES.META`). */
    getMeta(key: string): Promise<string | undefined>;
    /** Write a small key/value flag. */
    setMeta(key: string, value: string): Promise<void>;
    /**
     * Drop the BM25 cache rows for this namespace. They are derived data: the
     * trees are the source of truth, so rebuilding from them loses nothing.
     */
    wipeBm25(): Promise<void>;
    /**
     * Delete a document, its tree and its BM25 rows.
     *
     * Trees and BM25 rows cascade via foreign keys.
     */
    deleteDocument(docId: string): Promise<boolean>;
    /** Delete every document in this namespace. Returns the count removed. */
    deleteAll(): Promise<number>;
}
/** Walk all nodes depth-first, passing title breadcrumbs to the visitor. */
export declare function walkWithCrumbs(nodes: DocNode[], crumbs: string[], visit: (node: DocNode, breadcrumbs: string[]) => void): void;
/** Find a node by id, returning the node + title breadcrumbs. */
export declare function findNode(nodes: DocNode[], nodeId: string, crumbs: string[]): {
    node: DocNode;
    breadcrumbs: string[];
} | null;
/** Strip text + bm25_tokens from a tree (the lazy-load view). */
export declare function stripHeavyFields(nodes: DocNode[]): DocNode[];
/** Count total nodes (recursive). */
export declare function countNodes(nodes: DocNode[]): number;
/** Infer doc type from a filename extension. */
export declare function inferType(sourcePath: string): DocIndexDocType;
//# sourceMappingURL=docindex-adapter.d.ts.map