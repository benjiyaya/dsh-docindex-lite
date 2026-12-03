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
/**
 * On-disk schema version, stored in `PRAGMA user_version`. Bump only on a
 * breaking table-layout change.
 */
export declare const DOCINDEX_SCHEMA_VERSION = 1;
/**
 * Journal modes we allow. `wal` is the default and right answer for a local
 * file. The rollback-journal modes exist for filesystems where WAL's shared
 * memory does not work (some network mounts). `memory`/`off` are excluded
 * because they trade away the durability the KB is supposed to provide.
 */
export type JournalMode = "wal" | "delete" | "truncate" | "persist";
/** Raised when the database cannot be opened or is an incompatible version. */
export declare class KbDatabaseError extends Error {
    constructor(message: string);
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
export declare class KbDatabase {
    private readonly handle;
    /** Resolved path this database was opened from (or `:memory:`). */
    readonly path: string;
    private constructor();
    /** Open (creating if needed) the KB database and ensure its schema. */
    static open(opts: KbOpenOptions): Promise<KbDatabase>;
    /** The raw connection. Throws nothing — the handle lives until `close()`. */
    get db(): DatabaseSync;
    /** Close the connection. Safe to call more than once. */
    close(): void;
    /** Cheap liveness probe. */
    healthCheck(): boolean;
    /** Aggregate row counts, for the status tool. */
    stats(): {
        docs: number;
        nodes_cached: number;
    };
}
//# sourceMappingURL=kb-database.d.ts.map