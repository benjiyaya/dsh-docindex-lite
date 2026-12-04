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

import type { DatabaseSync } from "node:sqlite";
import { ulid } from "ulid";
import { TABLES } from "../../collections.js";
import type { KbDatabase } from "../../kb-database.js";
import type {
  DocIndexDocDocument,
  DocIndexDocType,
  DocIndexStatus,
  DocNode,
} from "../../types.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-adapter");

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

/** Raw `docindex_docs` row shape. */
interface DocRow {
  doc_id: string;
  namespace: string;
  agent_id: string;
  doc_name: string;
  doc_description: string;
  type: string;
  page_count: number | null;
  line_count: number | null;
  source_path: string | null;
  source_url: string | null;
  tags: string;
  status: string;
  error_message: string | null;
  parser_used: string | null;
  ingest_cost: number | null;
  created_at: string;
  updated_at: string;
}

export class DocIndexAdapter {
  private readonly db: DatabaseSync;
  private readonly namespace: string;
  private readonly agentId: string;

  constructor(options: DocIndexAdapterOptions) {
    this.db = options.kb.db;
    this.namespace = options.namespace;
    this.agentId = options.agentId ?? "default";
  }

  // ── ID helpers ───────────────────────────────────────────────────────────

  /** Mint a namespaced DocIndex node id. */
  static newNodeId(): string {
    return `di_${ulid()}`;
  }

  // ── Status / lifecycle ───────────────────────────────────────────────────

  /**
   * Upsert a metadata row marking ingest status (no tree yet). Returns the
   * doc_id used. Called at the start of ingest and on error.
   *
   * Re-ingesting the same path reuses its doc_id, so a document is refreshed in
   * place instead of accumulating duplicates.
   */
  async markStatus(
    sourcePath: string,
    status: DocIndexStatus,
    opts: {
      docId?: string;
      docName?: string;
      type?: DocIndexDocType;
      errorMessage?: string;
    } = {},
  ): Promise<string> {
    const existing = opts.docId
      ? await this.getDocument(opts.docId)
      : sourcePath
        ? await this.findBySourcePath(sourcePath)
        : null;

    const resolvedId = opts.docId ?? existing?.doc_id ?? `di_doc_${ulid()}`;
    const now = new Date().toISOString();
    const docName =
      opts.docName ??
      existing?.doc_name ??
      (sourcePath ? (sourcePath.split(/[/\\]/).pop() ?? "unknown") : "unknown");
    const type: DocIndexDocType =
      opts.type ?? existing?.type ?? inferType(sourcePath);

    this.db
      .prepare(
        `INSERT INTO ${TABLES.DOCS} (
           doc_id, namespace, agent_id, doc_name, doc_description, type,
           source_path, tags, status, error_message, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(doc_id) DO UPDATE SET
           doc_name      = excluded.doc_name,
           type          = excluded.type,
           source_path   = excluded.source_path,
           status        = excluded.status,
           error_message = excluded.error_message,
           updated_at    = excluded.updated_at`,
      )
      .run(
        resolvedId,
        this.namespace,
        this.agentId,
        docName,
        existing?.doc_description ?? "",
        type,
        sourcePath || (existing?.source_path ?? null),
        JSON.stringify(existing?.tags ?? []),
        status,
        opts.errorMessage ?? null,
        now,
        now,
      );

    return resolvedId;
  }

  // ── Store ────────────────────────────────────────────────────────────────

  /**
   * Store a finished document: metadata + tree + cached source text. Written in
   * one transaction, so a crash can never leave a document marked `indexed`
   * without the tree that claim depends on.
   */
  async storeDocument(
    docId: string,
    meta: DocIndexStoreMeta,
    structure: DocNode[],
    pages?: Array<{ page: number; content: string }>,
  ): Promise<DocIndexStoreResult> {
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO ${TABLES.DOCS} (
             doc_id, namespace, agent_id, doc_name, doc_description, type,
             page_count, line_count, source_path, source_url,
             tags, status, error_message, parser_used, ingest_cost,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'indexed', NULL, ?, ?, ?, ?)
           ON CONFLICT(doc_id) DO UPDATE SET
             doc_name         = excluded.doc_name,
             doc_description  = excluded.doc_description,
             type             = excluded.type,
             page_count       = excluded.page_count,
             line_count       = excluded.line_count,
             source_path      = excluded.source_path,
             source_url       = excluded.source_url,
             tags             = excluded.tags,
             status           = 'indexed',
             error_message    = NULL,
             parser_used      = excluded.parser_used,
             ingest_cost      = excluded.ingest_cost,
             updated_at       = excluded.updated_at`,
        )
        .run(
          docId,
          this.namespace,
          this.agentId,
          meta.doc_name,
          meta.doc_description,
          meta.type,
          meta.page_count ?? null,
          meta.line_count ?? null,
          meta.source_path ?? null,
          meta.source_url ?? null,
          JSON.stringify(meta.tags ?? []),
          meta.parser_used ?? null,
          meta.ingest_cost ?? null,
          now,
          now,
        );

      this.db
        .prepare(
          `INSERT INTO ${TABLES.TREES} (doc_id, namespace, structure, pages, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(doc_id) DO UPDATE SET
             structure  = excluded.structure,
             pages      = excluded.pages,
             updated_at = excluded.updated_at`,
        )
        .run(
          docId,
          this.namespace,
          JSON.stringify(structure),
          JSON.stringify(pages ?? []),
          now,
          now,
        );

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    log.info(
      {
        docId,
        docName: meta.doc_name,
        type: meta.type,
        nodes: countNodes(structure),
      },
      "DocIndex document stored",
    );
    return { doc_id: docId, doc_name: meta.doc_name, type: meta.type };
  }

  // ── Read ─────────────────────────────────────────────────────────────────

  /** List all documents in this namespace (metadata only, newest first). */
  async listDocuments(): Promise<DocIndexDocDocument[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM ${TABLES.DOCS} WHERE namespace = ? ORDER BY created_at DESC`,
      )
      .all(this.namespace) as unknown as DocRow[];
    return rows.map(rowToDoc);
  }

  /** List only documents that have a non-empty indexed tree. */
  async listIndexedDocuments(): Promise<DocIndexDocDocument[]> {
    const rows = this.db
      .prepare(
        `SELECT d.* FROM ${TABLES.DOCS} d
           JOIN ${TABLES.TREES} t ON t.doc_id = d.doc_id
          WHERE d.namespace = ?
            AND d.status = 'indexed'
            AND t.structure NOT IN ('[]', '')
          ORDER BY d.created_at DESC`,
      )
      .all(this.namespace) as unknown as DocRow[];
    return rows.map(rowToDoc);
  }

  /**
   * List documents that have a stored tree, whatever their status.
   *
   * A failed re-ingest leaves the previous tree in place, and that tree is what
   * BM25 is built from, so pruning the cache by status discarded usable data.
   */
  async listDocumentsWithTrees(): Promise<DocIndexDocDocument[]> {
    const rows = this.db
      .prepare(
        `SELECT d.* FROM ${TABLES.DOCS} d
           JOIN ${TABLES.TREES} t ON t.doc_id = d.doc_id
          WHERE d.namespace = ?
            AND t.structure NOT IN ('[]', '')
          ORDER BY d.created_at DESC`,
      )
      .all(this.namespace) as unknown as DocRow[];
    return rows.map(rowToDoc);
  }

  /**
   * Close out rows a dead process left in `indexing`.
   *
   * Nothing else reconciles them: the ledger that shows live work is in memory,
   * so a crashed ingest would otherwise display as running forever.
   */
  async reconcileInterrupted(message: string): Promise<number> {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `UPDATE ${TABLES.DOCS}
            SET status = 'error',
                error_message = COALESCE(error_message, ?),
                updated_at = ?
          WHERE namespace = ? AND status = 'indexing'`,
      )
      .run(message, now, this.namespace);
    const changed = Number(result.changes);
    if (changed > 0) {
      log.warn({ docs: changed }, "Reconciled interrupted ingests at open");
    }
    return changed;
  }

  async getDocument(docId: string): Promise<DocIndexDocDocument | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM ${TABLES.DOCS} WHERE doc_id = ? AND namespace = ?`,
      )
      .get(docId, this.namespace) as unknown as DocRow | undefined;
    return row ? rowToDoc(row) : null;
  }

  /**
   * Find a document by source path, comparing case- and separator-insensitively
   * so `C:\a\B.pdf` and `c:/a/b.pdf` resolve to the same document.
   */
  async findBySourcePath(
    sourcePath: string,
  ): Promise<DocIndexDocDocument | null> {
    const target = normalizeSourcePath(sourcePath);
    const matches = (await this.listDocuments()).filter(
      (d) => d.source_path && normalizeSourcePath(d.source_path) === target,
    );
    if (matches.length === 0) return null;
    matches.sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime());
    return matches[0] ?? null;
  }

  /**
   * Get the tree structure with `text` and `bm25_tokens` stripped — titles,
   * node_ids, summaries and shape only. This is the lazy view the retriever
   * reasons over; full text is fetched per node via getNode()/getNodes().
   */
  async getDocumentStructure(docId: string): Promise<DocNode[] | null> {
    const structure = await this.getDocumentStructureFull(docId);
    return structure ? stripHeavyFields(structure) : null;
  }

  /** Get the full tree (with text). */
  async getDocumentStructureFull(docId: string): Promise<DocNode[] | null> {
    const row = this.db
      .prepare(
        `SELECT structure FROM ${TABLES.TREES} WHERE doc_id = ? AND namespace = ?`,
      )
      .get(docId, this.namespace) as { structure?: string } | undefined;
    if (!row?.structure) return null;
    try {
      return JSON.parse(row.structure) as DocNode[];
    } catch (error) {
      log.warn(
        { docId, err: String(error) },
        "Corrupt tree JSON — treating document as unindexed",
      );
      return null;
    }
  }

  /**
   * Fetch a single node by id (deep search), with breadcrumbs from the root.
   * The retriever's lazy-load primitive.
   */
  async getNode(docId: string, nodeId: string): Promise<ResolvedNode | null> {
    const structure = await this.getDocumentStructureFull(docId);
    if (!structure) return null;
    const found = findNode(structure, nodeId, []);
    return found
      ? { doc_id: docId, node: found.node, breadcrumbs: found.breadcrumbs }
      : null;
  }

  /**
   * Batch fetch multiple nodes from one document. Used by the context assembler
   * to pack the winning nodes into a single retrieval result.
   */
  async getNodes(docId: string, nodeIds: string[]): Promise<ResolvedNode[]> {
    if (nodeIds.length === 0) return [];
    const structure = await this.getDocumentStructureFull(docId);
    if (!structure) return [];
    const want = new Set(nodeIds);
    const out: ResolvedNode[] = [];
    walkWithCrumbs(structure, [], (node, crumbs) => {
      if (want.has(node.node_id)) {
        out.push({ doc_id: docId, node, breadcrumbs: crumbs });
      }
    });
    return out;
  }

  /** Get cached source text by page number. */
  async getPages(
    docId: string,
    pageNumbers: number[],
  ): Promise<Array<{ page: number; content: string }>> {
    const row = this.db
      .prepare(
        `SELECT pages FROM ${TABLES.TREES} WHERE doc_id = ? AND namespace = ?`,
      )
      .get(docId, this.namespace) as { pages?: string } | undefined;
    if (!row?.pages) return [];
    let pages: Array<{ page: number; content: string }>;
    try {
      pages = JSON.parse(row.pages) as Array<{ page: number; content: string }>;
    } catch {
      return [];
    }
    const map = new Map(pages.map((p) => [p.page, p.content]));
    return pageNumbers
      .filter((p) => map.has(p))
      .map((p) => ({ page: p, content: map.get(p) as string }));
  }

  // ── Bookkeeping ──────────────────────────────────────────────────────────

  /** Read a small key/value flag (see `TABLES.META`). */
  async getMeta(key: string): Promise<string | undefined> {
    const row = this.db
      .prepare(`SELECT value FROM ${TABLES.META} WHERE key = ?`)
      .get(key) as { value: string } | undefined;
    return row?.value;
  }

  /** Write a small key/value flag. */
  async setMeta(key: string, value: string): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO ${TABLES.META} (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }

  /**
   * Drop the BM25 cache rows for this namespace. They are derived data: the
   * trees are the source of truth, so rebuilding from them loses nothing.
   */
  async wipeBm25(): Promise<void> {
    this.db
      .prepare(`DELETE FROM ${TABLES.BM25} WHERE namespace = ?`)
      .run(this.namespace);
  }

  // ── Delete ───────────────────────────────────────────────────────────────

  /**
   * Delete a document, its tree and its BM25 rows.
   *
   * Trees and BM25 rows cascade via foreign keys.
   */
  async deleteDocument(docId: string): Promise<boolean> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.db
        .prepare(
          `DELETE FROM ${TABLES.DOCS} WHERE doc_id = ? AND namespace = ?`,
        )
        .run(docId, this.namespace);
      this.db.exec("COMMIT");
      return Number(result.changes) > 0;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /** Delete every document in this namespace. Returns the count removed. */
  async deleteAll(): Promise<number> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.db
        .prepare(`DELETE FROM ${TABLES.DOCS} WHERE namespace = ?`)
        .run(this.namespace);
      this.db.exec("COMMIT");
      return Number(result.changes);
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

// ── Row mapping ─────────────────────────────────────────────────────────────

function rowToDoc(row: DocRow): DocIndexDocDocument {
  return {
    doc_id: row.doc_id,
    namespace: row.namespace,
    agent_id: row.agent_id,
    doc_name: row.doc_name,
    doc_description: row.doc_description,
    type: row.type as DocIndexDocType,
    ...(row.page_count !== null ? { page_count: row.page_count } : {}),
    ...(row.line_count !== null ? { line_count: row.line_count } : {}),
    ...(row.source_path !== null ? { source_path: row.source_path } : {}),
    ...(row.source_url !== null ? { source_url: row.source_url } : {}),
    tags: parseJsonArray(row.tags),
    status: row.status as DocIndexStatus,
    ...(row.error_message !== null ? { error_message: row.error_message } : {}),
    ...(row.parser_used !== null ? { parser_used: row.parser_used } : {}),
    ...(row.ingest_cost !== null ? { ingest_cost: row.ingest_cost } : {}),
    created_at: new Date(row.created_at),
    updated_at: new Date(row.updated_at),
  };
}

/** Parse a JSON array column, tolerating corruption. */
function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

// ── Pure helpers (exported for reuse by retriever / bridge) ─────────────────

/** Walk all nodes depth-first, passing title breadcrumbs to the visitor. */
export function walkWithCrumbs(
  nodes: DocNode[],
  crumbs: string[],
  visit: (node: DocNode, breadcrumbs: string[]) => void,
): void {
  for (const node of nodes) {
    const here = [...crumbs, node.title];
    visit(node, here);
    if (node.nodes?.length) walkWithCrumbs(node.nodes, here, visit);
  }
}

/** Find a node by id, returning the node + title breadcrumbs. */
export function findNode(
  nodes: DocNode[],
  nodeId: string,
  crumbs: string[],
): { node: DocNode; breadcrumbs: string[] } | null {
  for (const node of nodes) {
    const here = [...crumbs, node.title];
    if (node.node_id === nodeId) return { node, breadcrumbs: here };
    if (node.nodes?.length) {
      const found = findNode(node.nodes, nodeId, here);
      if (found) return found;
    }
  }
  return null;
}

/** Strip text + bm25_tokens from a tree (the lazy-load view). */
export function stripHeavyFields(nodes: DocNode[]): DocNode[] {
  return nodes.map((n) => {
    const stripped: DocNode = {
      title: n.title,
      node_id: n.node_id,
      start_index: n.start_index,
      end_index: n.end_index,
      ...(n.summary !== undefined ? { summary: n.summary } : {}),
      ...(n.line_num !== undefined ? { line_num: n.line_num } : {}),
      ...(n.parser_meta ? { parser_meta: n.parser_meta } : {}),
      ...(n.nodes?.length ? { nodes: stripHeavyFields(n.nodes) } : {}),
    };
    return stripped;
  });
}

/** Count total nodes (recursive). */
export function countNodes(nodes: DocNode[]): number {
  let n = 0;
  for (const node of nodes) {
    n += 1;
    if (node.nodes?.length) n += countNodes(node.nodes);
  }
  return n;
}

/**
 * Normalize a filesystem path for dedup comparison.
 *
 * Case is folded only where the filesystem folds it. Unconditionally lowercasing
 * made `case.md` and `CASE.md` the same document on Linux, so ingesting the second
 * silently replaced the first.
 */
function normalizeSourcePath(p: string): string {
  const slashed = p.replace(/\\/g, "/");
  return process.platform === "win32" || process.platform === "darwin"
    ? slashed.toLowerCase()
    : slashed;
}

/** Infer doc type from a filename extension. */
export function inferType(sourcePath: string): DocIndexDocType {
  const lower = sourcePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".txt")) return "txt";
  return "md";
}
