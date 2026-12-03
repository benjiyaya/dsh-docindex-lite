/**
 * The read model behind the DocIndex page: everything the browser shows about
 * the knowledge base, computed from SQLite in one pass per request.
 *
 * Two constraints shape this file.
 *
 *   - **No schema change.** The KB file is user data, and `KbDatabase` rejects a
 *     file stamped with another schema version rather than migrating it. So
 *     "file size" is not a column: it is derived per request from the source
 *     file on disk (`source_bytes`) plus the document's own footprint inside the
 *     database (`kb_bytes` — tree JSON + cached page text + BM25 rows). Both are
 *     honest numbers, and neither needs a migration.
 *
 *   - **A document's tree can be megabytes.** One 53-page paper stores a 6.3 MB
 *     `structure` blob. Parsing that on every poll would be silly, so the tree is
 *     projected once per (doc_id, updated_at) and the projection — node count,
 *     depth, compact nodes — is kept in memory. `updated_at` moves only on
 *     re-ingest, which makes the cache key exact rather than time-based.
 *
 * @module plugin/read-model
 */
import type { DatabaseSync } from "node:sqlite";
/** One row of the documents table. */
export interface DocRow {
    doc_id: string;
    doc_name: string;
    type: string;
    status: "indexing" | "indexed" | "error" | string;
    description: string;
    error_message?: string;
    parser_used?: string;
    source_path?: string;
    source_url?: string;
    tags: string[];
    /** Size of the source file on disk right now, or null when it is gone. */
    source_bytes: number | null;
    /** False when `source_path` is set but the file no longer exists. */
    source_exists: boolean;
    /** Sections in the stored tree (what the retriever reasons over). */
    node_count: number;
    /** Rows in the BM25 warm cache — the searchable nodes actually saved. */
    bm25_rows: number;
    /** Deepest level in the tree (a single flat section is depth 1). */
    tree_depth: number;
    /** Bytes this document occupies inside the knowledge base. */
    kb_bytes: number;
    tree_bytes: number;
    page_bytes: number;
    bm25_bytes: number;
    page_count?: number;
    line_count?: number;
    ingest_cost?: number;
    created_at: string;
    updated_at: string;
    /** Set while an ingest of this document is in flight (see `ledger.ts`). */
    active?: {
        started_at: string;
        via: string;
    };
    /**
     * The closest other document, when the two are near-copies.
     *
     * A knowledge base that quietly accepts the Word rendering of a Markdown file
     * it already holds grows copies that no row count reveals — retrieval simply
     * returns both. This is the field that makes it visible.
     */
    near_duplicate?: {
        doc_id: string;
        doc_name: string;
        similarity: number;
    };
}
/**
 * Knowledge-base totals for the header strip — data only.
 *
 * The model route is merged in by `plugin/api.ts`, which is where the
 * configuration lives: this file answers "what is in the base", and has no
 * business claiming what the Host can run.
 */
export interface OverviewStats {
    database_path: string;
    database_bytes: number;
    namespace: string;
    documents: number;
    indexed: number;
    indexing: number;
    errors: number;
    nodes: number;
    stored_bytes: number;
    source_bytes: number;
    total_cost: number;
    by_type: Array<{
        type: string;
        count: number;
        bytes: number;
    }>;
}
/** A tree node flattened for the graph, with its parent so edges are local. */
export interface GraphSection {
    node_id: string;
    doc_id: string;
    parent_id: string | null;
    title: string;
    depth: number;
    summary?: string;
    start_index?: number;
    end_index?: number;
    /** Tokens of cached text, used for node sizing. */
    weight: number;
}
/** A whole knowledge base as nodes and edges, ready to lay out in 3D. */
export interface KnowledgeGraph {
    nodes: GraphNode[];
    edges: GraphEdge[];
    meta: {
        namespace: string;
        document_count: number;
        section_count: number;
        section_total: number;
        depth: number;
        truncated: boolean;
        similarity_pairs: number;
        generated_at: string;
    };
}
export interface GraphNode {
    id: string;
    kind: "doc" | "section";
    label: string;
    doc_id: string;
    parent?: string;
    depth?: number;
    /** Doc-only fields. */
    type?: string;
    status?: string;
    bytes?: number;
    node_count?: number;
    summary?: string;
    weight: number;
}
export interface GraphEdge {
    source: string;
    target: string;
    kind: "containment" | "similar";
    weight: number;
}
export interface ReadModelOptions {
    /**
     * Similarity at or above which two documents are called near-copies in the
     * table. Kept below the ingest-time refusal threshold on purpose: the page
     * should flag the whole warn band, including the re-render cases that were
     * indexed deliberately.
     */
    nearDuplicateThreshold?: number;
    /** Absolute database path, reported to the page. */
    databasePath: string;
    /** KB namespace to read. */
    namespace: string;
    /** Max tree depth expanded into the graph when the caller asks for "deep". */
    maxGraphDepth: number;
    /** Hard cap on graph section nodes, whatever the caller asks for. */
    maxGraphNodes: number;
    /** Cap on similarity edges. */
    maxSimilarityEdges: number;
    /** Minimum cosine for a similarity edge. */
    minSimilarity: number;
}
/**
 * Reads the knowledge base for the browser page.
 *
 * One instance lives per plugin fiber; it owns only derived caches, never data,
 * so disposing it loses nothing.
 */
export declare class ReadModel {
    private readonly openDb;
    private readonly options;
    private readonly projections;
    private readonly sizes;
    private readonly similarity;
    /**
     * @param openDb - the shared database handle, opened on demand. The knowledge
     * base opens lazily on first use, and a page that is merely polling the
     * overview must not be the thing that creates the file — so this takes the
     * opener rather than a handle.
     */
    constructor(openDb: () => Promise<DatabaseSync>, options: ReadModelOptions);
    /** Drop every derived cache. Called after an ingest or a delete. */
    invalidate(docId?: string): void;
    forgetSource(path: string): void;
    /** The documents table, newest first, with sizes and node counts. */
    documents(filter?: {
        status?: string;
        query?: string;
        type?: string;
    }, active?: Map<string, {
        startedAt: number;
        via: string;
    }>): Promise<DocRow[]>;
    /** Header totals: row counts, bytes, and per-type rollups. */
    overview(active?: Map<string, {
        startedAt: number;
        via: string;
    }>): Promise<{
        stats: OverviewStats;
        documents: DocRow[];
    }>;
    /** One document's row, for the response to its own ingest or a detail open. */
    row(docId: string, active?: Map<string, {
        startedAt: number;
        via: string;
    }>): Promise<DocRow | undefined>;
    /** One document's outline with per-section sizes, for the detail drawer. */
    outline(docId: string): Promise<DocRow | undefined>;
    /** Flat section list for one document, depth-limited by the caller. */
    sections(docId: string, maxDepth: number): Promise<GraphSection[]>;
    /** The whole knowledge base as a graph the browser can lay out in 3D. */
    graph(input?: {
        depth?: number;
        maxNodes?: number;
        docId?: string;
        includeSimilarity?: boolean;
    }): Promise<KnowledgeGraph>;
    /** Storage footprint of one document, without scanning the whole base. */
    private footprintFor;
    /** Row counts and byte totals per table, keyed by document. */
    private footprints;
    /** Cached projection of one document's tree, parsing its JSON at most once. */
    private projection;
    /**
     * Parse and flatten one tree. Only reached on a cache miss, which in practice
     * means the first look after an ingest — `updated_at` is part of the key.
     */
    private readTree;
}
//# sourceMappingURL=read-model.d.ts.map