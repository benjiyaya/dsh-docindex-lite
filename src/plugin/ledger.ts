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
export class IngestLedger {
  private readonly attempts = new Map<string, IngestAttempt>();
  private readonly byPath = new Map<string, string>();
  private readonly byDoc = new Map<string, string>();
  private sequence = 0;

  /** Begin an attempt. Returns the id to pass to {@link succeed}/{@link fail}. */
  start(input: { path: string; via: "agent" | "page" }): IngestAttempt {
    this.sequence += 1;
    const attempt: IngestAttempt = {
      id: `ingest-${this.sequence}`,
      path: input.path,
      via: input.via,
      started_at: new Date().toISOString(),
      state: "running",
    };
    this.attempts.set(attempt.id, attempt);
    this.byPath.set(input.path, attempt.id);
    this.trim();
    return attempt;
  }

  /** Record the document an attempt produced. */
  bindDoc(id: string, docId: string): void {
    const attempt = this.attempts.get(id);
    if (attempt === undefined) return;
    attempt.doc_id = docId;
    this.byDoc.set(docId, id);
  }

  succeed(id: string, value: { doc_id?: string; node_count?: number }): void {
    const attempt = this.attempts.get(id);
    if (attempt === undefined) return;
    attempt.state = "done";
    attempt.finished_at = new Date().toISOString();
    attempt.elapsed_ms = Date.parse(attempt.finished_at) - Date.parse(attempt.started_at);
    if (value.doc_id !== undefined) {
      attempt.doc_id = value.doc_id;
      this.byDoc.set(value.doc_id, id);
    }
    if (value.node_count !== undefined) attempt.node_count = value.node_count;
    this.byPath.delete(attempt.path);
  }

  fail(id: string, message: string): void {
    const attempt = this.attempts.get(id);
    if (attempt === undefined) return;
    attempt.state = "error";
    attempt.error_message = message;
    attempt.finished_at = new Date().toISOString();
    attempt.elapsed_ms = Date.parse(attempt.finished_at) - Date.parse(attempt.started_at);
    this.byPath.delete(attempt.path);
  }

  /** Running attempts, keyed for the documents table. */
  active(): Map<string, { startedAt: number; via: string }> {
    const out = new Map<string, { startedAt: number; via: string }>();
    for (const attempt of this.attempts.values()) {
      if (attempt.state !== "running") continue;
      const value = { startedAt: Date.parse(attempt.started_at), via: attempt.via };
      out.set(`path:${attempt.path}`, value);
      if (attempt.doc_id !== undefined) out.set(attempt.doc_id, value);
    }
    return out;
  }

  /** The most recent attempts, newest first, for the page's activity list. */
  recent(limit = 20): IngestAttempt[] {
    return [...this.attempts.values()]
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
      .slice(0, limit);
  }

  /** An attempt for `path` that is still running, if any (dedupe for the page). */
  running(path: string): IngestAttempt | undefined {
    const id = this.byPath.get(path);
    const attempt = id === undefined ? undefined : this.attempts.get(id);
    return attempt?.state === "running" ? attempt : undefined;
  }

  private trim(): void {
    if (this.attempts.size <= 60) return;
    const finished = [...this.attempts.values()]
      .filter((a) => a.state !== "running")
      .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
    for (const attempt of finished.slice(0, this.attempts.size - 60)) {
      this.attempts.delete(attempt.id);
      if (this.byPath.get(attempt.path) === attempt.id) this.byPath.delete(attempt.path);
      if (attempt.doc_id !== undefined && this.byDoc.get(attempt.doc_id) === attempt.id) {
        this.byDoc.delete(attempt.doc_id);
      }
    }
  }
}
