/**
 * Ingest activity ledger.
 *
 * The `docindex_docs.status` column already says `indexing` while a document is
 * being built, but a page that polls the table cannot tell *when* that started,
 * who asked for it, or what just failed — and a failed ingest that never got a
 * row is invisible. This ledger keeps the last few dozen ingest attempts in
 * memory so the page can show a live elapsed timer, name the trigger (agent tool
 * or page), and list attempts that died before they could write a row.
 *
 * It is deliberately not durable. A knowledge base that survived a crash is; an
 * ingest that was halfway through was not, and replaying its bookkeeping would
 * only invent history.
 *
 * @module plugin/ledger
 */
/** One ingest attempt, from start to finish. */
export interface IngestAttempt {
    /** Stable id for the UI's list keys. */
    id: string;
    /** Absolute path being ingested. */
    path: string;
    /** `agent` for a tool call, `page` for the DocIndex panel. */
    via: "agent" | "page";
    started_at: string;
    finished_at?: string;
    state: "running" | "done" | "error";
    doc_id?: string;
    node_count?: number;
    error_message?: string;
    /** Wall-clock milliseconds, filled when the attempt ends. */
    elapsed_ms?: number;
}
/**
 * A bounded, in-memory record of ingest attempts.
 *
 * `byPath` is what the table joins against while a row still says `indexing`;
 * `byDoc` covers the window after the row exists but before the caller has seen
 * the result, which is exactly when a user is watching for it.
 */
export declare class IngestLedger {
    private readonly attempts;
    private readonly byPath;
    private readonly byDoc;
    private sequence;
    /** Begin an attempt. Returns the id to pass to {@link succeed}/{@link fail}. */
    start(input: {
        path: string;
        via: "agent" | "page";
    }): IngestAttempt;
    /** Record the document an attempt produced. */
    bindDoc(id: string, docId: string): void;
    succeed(id: string, value: {
        doc_id?: string;
        node_count?: number;
    }): void;
    fail(id: string, message: string): void;
    /** Running attempts, keyed for the documents table. */
    active(): Map<string, {
        startedAt: number;
        via: string;
    }>;
    /** The most recent attempts, newest first, for the page's activity list. */
    recent(limit?: number): IngestAttempt[];
    /** An attempt for `path` that is still running, if any (dedupe for the page). */
    running(path: string): IngestAttempt | undefined;
    private trim;
}
//# sourceMappingURL=ledger.d.ts.map