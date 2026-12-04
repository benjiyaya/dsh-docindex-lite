/**
 * The DocIndex knowledge-base database — one local SQLite file.
 *
 * Replaces the upstream framework's MongoDB + GridFS dependency. A DSH
 * knowledge base is single-user and local, so a server process buys nothing and
 * costs a lot: it has to be installed, kept running, and its absence turns the
 * whole plugin into a no-op. SQLite makes the KB a file you can copy, back up,
 * inspect, or delete.
 *
 * We use Node's built-in `node:sqlite` (`DatabaseSync`) rather than
 * `better-sqlite3`: no native build step, so the plugin installs cleanly from
 * GitHub on any platform. This is also what DSH itself uses for session
 * persistence, session search, and NCL memory, so the KB matches house style.
 *
 * The open sequence mirrors `@deepseek-ai/dsh-storage-sqlite`: create the file
 * owner-only, enable foreign keys and WAL, then stamp `PRAGMA user_version`
 * last so a crash mid-materialization leaves the file unstamped and the next
 * open retries from scratch. A file stamped with any other version is rejected
 * rather than silently migrated.
 *
 * @module kb-database
 */

import { DatabaseSync } from "node:sqlite";
import { mkdir, open } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { TABLES } from "./collections.js";
import { createLogger } from "./logger.js";

const log = createLogger("docindex-db");

/**
 * On-disk schema version, stored in `PRAGMA user_version`. Bump only on a
 * breaking table-layout change.
 */
export const DOCINDEX_SCHEMA_VERSION = 1;

/**
 * Journal modes we allow. `wal` is the default and right answer for a local
 * file. The rollback-journal modes exist for filesystems where WAL's shared
 * memory does not work (some network mounts). `memory`/`off` are excluded
 * because they trade away the durability the KB is supposed to provide.
 */
export type JournalMode = "wal" | "delete" | "truncate" | "persist";

/** Raised when the database cannot be opened or is an incompatible version. */
export class KbDatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KbDatabaseError";
  }
}

export interface KbOpenOptions {
  /** SQLite file path, or `:memory:` for an ephemeral KB (tests). */
  path: string;
  /** Journal pragma. Defaults to `wal`. */
  journalMode?: JournalMode;
}

/**
 * An open knowledge-base database. Owns exactly one connection; the storage
 * classes (adapter, BM25 cache) borrow it.
 */
export class KbDatabase {
  private constructor(
    private readonly handle: DatabaseSync,
    /** Resolved path this database was opened from (or `:memory:`). */
    readonly path: string,
  ) {}

  /** Open (creating if needed) the KB database and ensure its schema. */
  static async open(opts: KbOpenOptions): Promise<KbDatabase> {
    const journalMode = opts.journalMode ?? "wal";
    const actual = opts.path === ":memory:" ? opts.path : resolve(opts.path);

    if (actual !== ":memory:") {
      await mkdir(dirname(actual), { recursive: true });
      await createDatabaseFile(actual);
    }

    const handle = new DatabaseSync(actual);
    try {
      configure(handle, actual, journalMode);
      ensureSchema(handle);
      stampIfFresh(handle);
      log.info({ path: actual, journalMode }, "DocIndex KB opened");
      return new KbDatabase(handle, actual);
    } catch (error) {
      handle.close();
      throw error;
    }
  }

  /** The raw connection. Throws nothing — the handle lives until `close()`. */
  get db(): DatabaseSync {
    return this.handle;
  }

  /** Close the connection. Safe to call more than once. */
  close(): void {
    try {
      this.handle.close();
    } catch {
      // Already closed — nothing to do.
    }
  }

  /** Cheap liveness probe. */
  healthCheck(): boolean {
    try {
      this.handle.prepare("SELECT 1 AS ok").get();
      return true;
    } catch {
      return false;
    }
  }

  /** Aggregate row counts, for the status tool. */
  stats(): { docs: number; nodes_cached: number } {
    const one = (sql: string): number => {
      const row = this.handle.prepare(sql).get() as { n?: number } | undefined;
      return Number(row?.n ?? 0);
    };
    return {
      docs: one(`SELECT COUNT(*) AS n FROM ${TABLES.DOCS}`),
      nodes_cached: one(`SELECT COUNT(*) AS n FROM ${TABLES.BM25}`),
    };
  }
}

/**
 * Exclusively create a missing database file with owner-only permissions.
 * Existing files keep their modes; anything other than `EEXIST` propagates.
 */
async function createDatabaseFile(path: string): Promise<void> {
  try {
    const handle = await open(path, "wx", 0o600);
    await handle.close();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

function configure(db: DatabaseSync, path: string, journalMode: JournalMode): void {
  db.exec("PRAGMA foreign_keys = ON");
  // The value comes from a closed union, so it is safe in a non-bindable PRAGMA.
  db.exec(`PRAGMA journal_mode = ${journalMode.toUpperCase()}`);
  db.exec("PRAGMA busy_timeout = 5000");

  const row = db.prepare("PRAGMA user_version").get() as {
    user_version: number;
  };
  const onDisk = row.user_version;
  if (onDisk !== 0 && onDisk !== DOCINDEX_SCHEMA_VERSION) {
    throw new KbDatabaseError(
      `DocIndex KB at "${path}" has schema version ${onDisk}, which this build ` +
        `(${DOCINDEX_SCHEMA_VERSION}) cannot read. Point dbPath at a new file, ` +
        `or delete the old one to re-ingest.`,
    );
  }
}

/**
 * Create every table and index.
 *
 * Tree structures, page text, tag lists and BM25 token arrays are stored as
 * JSON text. They are always read and written whole — never queried
 * field-by-field — so JSON keeps the upstream document shapes intact without a
 * relational decomposition that would buy nothing.
 */
function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${TABLES.DOCS} (
      doc_id           TEXT PRIMARY KEY,
      namespace        TEXT NOT NULL,
      agent_id         TEXT NOT NULL,
      doc_name         TEXT NOT NULL,
      doc_description  TEXT NOT NULL DEFAULT '',
      type             TEXT NOT NULL,
      page_count       INTEGER,
      line_count       INTEGER,
      source_path      TEXT,
      source_url       TEXT,
      tags             TEXT NOT NULL DEFAULT '[]',
      status           TEXT NOT NULL,
      error_message    TEXT,
      parser_used      TEXT,
      ingest_cost      REAL,
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL
    ) STRICT
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_docs_ns ON ${TABLES.DOCS}(namespace, updated_at DESC)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_docs_src ON ${TABLES.DOCS}(namespace, source_path)`,
  );

  db.exec(`
    CREATE TABLE IF NOT EXISTS ${TABLES.TREES} (
      doc_id     TEXT PRIMARY KEY
                 REFERENCES ${TABLES.DOCS}(doc_id) ON DELETE CASCADE,
      namespace  TEXT NOT NULL,
      structure  TEXT NOT NULL,
      pages      TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS ${TABLES.BM25} (
      doc_id     TEXT NOT NULL
                 REFERENCES ${TABLES.DOCS}(doc_id) ON DELETE CASCADE,
      node_id    TEXT NOT NULL,
      namespace  TEXT NOT NULL,
      title      TEXT NOT NULL,
      tokens     TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (doc_id, node_id)
    ) STRICT
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_bm25_ns ON ${TABLES.BM25}(namespace)`,
  );

  // Bookkeeping that is not worth a column on any row: the tokenizer version
  // stamps the caches derived from it, so a tokenizer change can rebuild them
  // instead of leaving every stored token unmatchable. Additive table, no
  // schema-version bump: older builds simply ignore it.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${TABLES.META} (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT
  `);
}

function stampIfFresh(db: DatabaseSync): void {
  const row = db.prepare("PRAGMA user_version").get() as {
    user_version: number;
  };
  if (row.user_version === 0) {
    // Stamp LAST: the stamp asserts the layout is complete.
    db.exec(`PRAGMA user_version = ${DOCINDEX_SCHEMA_VERSION}`);
  }
}
