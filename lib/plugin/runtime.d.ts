/**
 * Knowledge-base runtime: one lazily-opened database and DocIndex instance,
 * shared by every tool in the plugin.
 *
 * Opening is deferred until the first tool call rather than done at plugin load
 * for two reasons: a user who never touches the KB never pays for a database
 * file, and a failure (unwritable path, incompatible schema) surfaces as a
 * legible tool error instead of breaking profile boot.
 *
 * The instance is shared because it must be: DocIndex holds the BM25 index in
 * memory, so a fresh instance per call would re-read and re-tokenize the whole
 * corpus every time. Concurrent first calls are collapsed onto a single
 * in-flight open promise.
 *
 * @module plugin/runtime
 */
import type { Context } from "@deepseek-ai/cordis";
import { KbDatabase } from "../kb-database.js";
import { DocIndex } from "../docindex/bridge.js";
import { IngestLedger } from "./ledger.js";
import { DshLlmClient } from "./dsh-llm-client.js";
import type { ResolvedConfig } from "./config.js";
export declare class KnowledgeBaseRuntime {
    private readonly ctx;
    private readonly config;
    private opening;
    private opened;
    readonly llm: DshLlmClient;
    /**
     * Who is ingesting right now, and what the last few attempts did. Tool calls
     * and the knowledge-base page both record here, which is what lets the page
     * show an honest elapsed timer for work an agent started.
     */
    readonly activity: IngestLedger;
    /**
     * Outcome of mounting the page's `/api` route, set once by `mountDocIndexApi`.
     *
     * Reported by `docindex_status` and the page's own `health` call, because the
     * alternative is a page that says "no API" while the host log — which is where
     * this would normally be visible — goes to a terminal nobody can read from a
     * session. One field turns that into a question you can ask.
     */
    apiMount: {
        state: "registered" | "disabled" | "no-carrier" | "pending";
        path?: string;
    };
    constructor(ctx: Context, config: ResolvedConfig);
    /** Absolute path of the knowledge-base file this runtime will use. */
    get databasePath(): string;
    /** The KB namespace in use. */
    get namespace(): string;
    /** Whether the database has been opened in this process. */
    get isOpen(): boolean;
    /**
     * Get the shared DocIndex, opening the database and warming BM25 on first use.
     * Concurrent callers share one open.
     */
    index(): Promise<DocIndex>;
    /** The open database handle (opening it if needed). */
    database(): Promise<KbDatabase>;
    /** Close the database. Called on plugin disposal. */
    close(): void;
    /** Resolve the model route for a tool call, preferring an explicit override. */
    resolveRoute(routed: {
        provider?: string | undefined;
        model?: string | undefined;
    }): {
        provider: string;
        model: string;
    };
    /** Resolve the configured route, or `undefined` — for callers that must ask politely. */
    resolveRouteSafe(): {
        provider: string;
        model: string;
    } | undefined;
    private open;
    /** Project the plugin config onto the framework's tuning knobs. */
    private frameworkConfig;
}
/**
 * Resolve the configured database path.
 *
 * An empty setting means "the standard place": `<DSH_HOME>/docindex/`. The
 * knowledge base gets its own directory rather than sharing one, following the
 * convention DSH uses for NCL memory (`<DSH_HOME>/ncl/ncl-memory.db`). In
 * particular it deliberately avoids `<DSH_HOME>/storages/`, which is the managed
 * root of the KV storage service — a foreign database file there would sit inside
 * another service's territory.
 *
 * A relative path is taken as relative to DSH home rather than the process
 * working directory, which changes per session.
 */
export declare function resolveDbPath(configured: string): string;
/** The DSH home directory (`$DSH_HOME`, else `~/.dsh`). */
export declare function dshHome(): string;
//# sourceMappingURL=runtime.d.ts.map