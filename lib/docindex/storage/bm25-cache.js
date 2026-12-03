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
import { TABLES } from "../../collections.js";
import { createLogger } from "../../logger.js";
const log = createLogger("docindex-bm25-cache");
export class BM25Cache {
    db;
    namespace;
    constructor(kb, namespace) {
        this.db = kb.db;
        this.namespace = namespace;
    }
    /**
     * Rehydrate all cached node records for this namespace. Used at startup to
     * warm the in-memory BM25 index without re-tokenizing trees.
     */
    async loadAll() {
        const rows = this.db
            .prepare(`SELECT doc_id, node_id, title, tokens FROM ${TABLES.BM25}
          WHERE namespace = ?`)
            .all(this.namespace);
        return rows.map((r) => ({
            doc_id: r.doc_id,
            node_id: r.node_id,
            title: r.title,
            tokens: parseTokens(r.tokens),
        }));
    }
    /**
     * Persist node records for a single document, replacing any prior records for
     * that document. Called after each ingest so the cache never disagrees with
     * the stored tree.
     */
    async storeForDoc(docId, records) {
        const now = new Date().toISOString();
        this.db.exec("BEGIN IMMEDIATE");
        try {
            this.db.prepare(`DELETE FROM ${TABLES.BM25} WHERE doc_id = ?`).run(docId);
            if (records.length > 0) {
                const stmt = this.db.prepare(`INSERT INTO ${TABLES.BM25}
             (doc_id, node_id, namespace, title, tokens, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(doc_id, node_id) DO UPDATE SET
             title      = excluded.title,
             tokens     = excluded.tokens,
             updated_at = excluded.updated_at`);
                for (const r of records) {
                    stmt.run(r.doc_id, r.node_id, this.namespace, r.title, JSON.stringify(r.tokens), now, now);
                }
            }
            this.db.exec("COMMIT");
        }
        catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
        log.debug({ docId, count: records.length }, "BM25 cache updated for doc");
    }
    /** Drop all cached records for a document (used on document deletion). */
    async dropForDoc(docId) {
        this.db.prepare(`DELETE FROM ${TABLES.BM25} WHERE doc_id = ?`).run(docId);
    }
}
/** Parse a tokens JSON column, tolerating corruption. */
function parseTokens(value) {
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
//# sourceMappingURL=bm25-cache.js.map