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

import type { DatabaseSync } from "node:sqlite";
import { TABLES } from "../../collections.js";
import type { KbDatabase } from "../../kb-database.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-bm25-cache");

/** One node's tokenization record, as used by the in-memory index. */
export interface BM25NodeRecord {
  doc_id: string;
  node_id: string;
  title: string;
  tokens: string[];
}

export class BM25Cache {
  private readonly db: DatabaseSync;
  private readonly namespace: string;

  constructor(kb: KbDatabase, namespace: string) {
    this.db = kb.db;
    this.namespace = namespace;
  }

  /**
   * Rehydrate all cached node records for this namespace. Used at startup to
   * warm the in-memory BM25 index without re-tokenizing trees.
   */
  async loadAll(): Promise<BM25NodeRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT doc_id, node_id, title, tokens FROM ${TABLES.BM25}
          WHERE namespace = ?`,
      )
      .all(this.namespace) as unknown as Array<{
      doc_id: string;
      node_id: string;
      title: string;
      tokens: string;
    }>;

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
  async storeForDoc(docId: string, records: BM25NodeRecord[]): Promise<void> {
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare(`DELETE FROM ${TABLES.BM25} WHERE doc_id = ?`).run(docId);

      if (records.length > 0) {
        const stmt = this.db.prepare(
          `INSERT INTO ${TABLES.BM25}
             (doc_id, node_id, namespace, title, tokens, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(doc_id, node_id) DO UPDATE SET
             title      = excluded.title,
             tokens     = excluded.tokens,
             updated_at = excluded.updated_at`,
        );
        for (const r of records) {
          stmt.run(
            r.doc_id,
            r.node_id,
            this.namespace,
            r.title,
            JSON.stringify(r.tokens),
            now,
            now,
          );
        }
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    log.debug({ docId, count: records.length }, "BM25 cache updated for doc");
  }

  /** Drop all cached records for a document (used on document deletion). */
  async dropForDoc(docId: string): Promise<void> {
    this.db.prepare(`DELETE FROM ${TABLES.BM25} WHERE doc_id = ?`).run(docId);
  }
}

/** Parse a tokens JSON column, tolerating corruption. */
function parseTokens(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}
