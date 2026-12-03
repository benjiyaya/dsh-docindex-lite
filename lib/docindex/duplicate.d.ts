/**
 * Duplicate detection at ingest time.
 *
 * The problem it exists to stop is a specific one that happened here: a `.docx`
 * was indexed into a base that already held the Markdown it was generated from,
 * and nothing — not the tool, not the page, not the agent — thought to ask. The
 * content was 90.3% the same document under a second name. That is not a
 * retrieval problem, since BM25 will happily return both, and it is not visible
 * in a table of row counts. It is the knowledge base quietly filling up with
 * copies.
 *
 * Two bands, because one threshold cannot serve both purposes. Measured against a
 * real base, true duplicates score 89.5–90.5%, the highest non-duplicate pair
 * scored 60.2%, and the same document re-parsed can sag to 82.2% because stored
 * profiles cap branch bodies. So:
 *
 *   ≥ refuse threshold (0.85)  → the ingest is blocked, and the caller decides
 *   warn … refuse              → indexed, and the result carries the near-match
 *   < warn  (0.70)             → nothing to say
 *
 * The check runs on the text the parser produced, before any summarisation, so
 * refusing costs nothing: no LLM calls, no rows written.
 *
 * @module docindex/duplicate
 */
import type { BM25Index } from "./retrieve/bm25-index.js";
import type { DocIndexAdapter } from "./storage/docindex-adapter.js";
/** A document in the base that is, or nearly is, the one being indexed. */
export interface DuplicateMatch {
    doc_id: string;
    doc_name: string;
    /** Cosine of the two tf-idf profiles, 0–1. */
    similarity: number;
}
/** Raised when an ingest is blocked as a duplicate. */
export declare class DuplicateDocumentError extends Error {
    /** The stored document this new one matches. */
    readonly match: DuplicateMatch;
    /** The path that was about to be indexed. */
    readonly path: string;
    readonly name = "DuplicateDocumentError";
    constructor(
    /** The stored document this new one matches. */
    match: DuplicateMatch, 
    /** The path that was about to be indexed. */
    path: string);
}
export interface DuplicateOptions {
    /** Similarity at or above which an ingest is refused. */
    refuseThreshold: number;
    /** Similarity at or above which a result carries a near-duplicate warning. */
    warnThreshold: number;
    /**
     * Upper bound on the text profiled, in characters.
     *
     * A 153-page report parses to about half a megabyte, which is cheap to count
     * once; the cap exists so a pathological multi-megabyte extract cannot turn a
     * refusal check into the most expensive part of an ingest.
     */
    maxTextChars?: number;
}
export declare class DuplicateDetector {
    private readonly bm25;
    private readonly adapter;
    private readonly options;
    constructor(bm25: BM25Index, adapter: DocIndexAdapter, options: DuplicateOptions);
    /**
     * Every stored document at or above the warn threshold, best match first.
     *
     * @param text - the freshly parsed document text.
     * @param selfDocId - the id this ingest will write to. Re-ingesting a path
     *   updates its document in place, so that row is the same work, not a
     *   duplicate of it; comparing against it would refuse every re-index forever.
     */
    inspect(text: string, selfDocId?: string): Promise<DuplicateMatch[]>;
    /** The threshold above which a caller should refuse. */
    get refuseThreshold(): number;
    /** The threshold above which a result should carry the match. */
    get warnThreshold(): number;
}
//# sourceMappingURL=duplicate.d.ts.map