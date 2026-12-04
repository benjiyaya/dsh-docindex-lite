/**
 * SQLite table names used by the DocIndex knowledge base.
 *
 * Upstream these were MongoDB collection names; the `docindex_` prefix is kept
 * so the tables never collide if someone points the plugin at a database that
 * holds other data.
 *
 * @module collections
 */
export declare const TABLES: {
    /** Document metadata (name, type, status, tags, cost). */
    readonly DOCS: "docindex_docs";
    /** Tree structures + cached page text (one row per document). */
    readonly TREES: "docindex_trees";
    /** BM25 warm cache (tokenized node titles + bodies). */
    readonly BM25: "docindex_bm25";
    /** Small key/value store for schema-independent bookkeeping. */
    readonly META: "docindex_meta";
};
/**
 * Back-compat alias. The upstream framework referred to these as collections;
 * some vendored modules still import `COLLECTIONS`.
 *
 * @deprecated Use {@link TABLES}.
 */
export declare const COLLECTIONS: {
    /** Document metadata (name, type, status, tags, cost). */
    readonly DOCS: "docindex_docs";
    /** Tree structures + cached page text (one row per document). */
    readonly TREES: "docindex_trees";
    /** BM25 warm cache (tokenized node titles + bodies). */
    readonly BM25: "docindex_bm25";
    /** Small key/value store for schema-independent bookkeeping. */
    readonly META: "docindex_meta";
};
/**
 * Default filename for the knowledge-base database.
 *
 * Deliberately distinct from the full `dsh-docindex` build so both can be
 * installed against one DSH home without fighting over the same file.
 */
export declare const DOCINDEX_DB_FILENAME = "docindex_lite.sqlite";
/**
 * Directory under DSH home that owns the knowledge base.
 *
 * A dedicated directory, mirroring how DSH stores NCL memory in `ncl/`. It is
 * deliberately not `storages/`, which is the KV storage service's managed root.
 */
export declare const DOCINDEX_DB_DIRNAME = "docindex-lite";
//# sourceMappingURL=collections.d.ts.map