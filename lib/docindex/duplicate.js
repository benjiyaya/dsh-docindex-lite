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
import { tokenize } from "./retrieve/bm25-index.js";
import { buildProfiles, mostSimilar, termCounts } from "./retrieve/similarity.js";
import { createLogger } from "../logger.js";
const log = createLogger("docindex-duplicate");
/** Raised when an ingest is blocked as a duplicate. */
export class DuplicateDocumentError extends Error {
    match;
    path;
    name = "DuplicateDocumentError";
    constructor(
    /** The stored document this new one matches. */
    match, 
    /** The path that was about to be indexed. */
    path) {
        super(`"${baseName(path)}" is ${(match.similarity * 100).toFixed(0)}% the same content ` +
            `as "${match.doc_name}" (doc_id ${match.doc_id}), which is already in the ` +
            `knowledge base.`);
        this.match = match;
        this.path = path;
    }
}
export class DuplicateDetector {
    bm25;
    adapter;
    options;
    constructor(bm25, adapter, options) {
        this.bm25 = bm25;
        this.adapter = adapter;
        this.options = options;
    }
    /**
     * Every stored document at or above the warn threshold, best match first.
     *
     * @param text - the freshly parsed document text.
     * @param selfDocId - the id this ingest will write to. Re-ingesting a path
     *   updates its document in place, so that row is the same work, not a
     *   duplicate of it; comparing against it would refuse every re-index forever.
     */
    async inspect(text, selfDocId) {
        if (text.trim().length < 200) {
            // Too little content for a cosine to mean anything; short notes match
            // everything and nothing.
            return [];
        }
        const capped = text.slice(0, this.options.maxTextChars ?? 4_000_000);
        const counts = new Map();
        counts.set("__candidate__", termCounts(tokenize(capped)));
        for (const [docId, tokens] of this.bm25.docTokens()) {
            if (docId === selfDocId)
                continue;
            counts.set(docId, termCounts(tokens));
        }
        if (counts.size < 2)
            return [];
        const profiles = buildProfiles(counts);
        const candidate = profiles.get("__candidate__");
        const corpus = [...profiles.values()].filter((p) => p.id !== "__candidate__");
        const hits = mostSimilar(candidate, corpus, 5, this.options.warnThreshold);
        if (hits.length === 0)
            return [];
        // Names come from the metadata table; a deleted-but-still-indexed id is
        // dropped rather than reported as an empty name.
        const out = [];
        for (const hit of hits) {
            const doc = await this.adapter.getDocument(hit.id);
            if (doc === null)
                continue;
            out.push({ doc_id: hit.id, doc_name: doc.doc_name, similarity: hit.score });
        }
        log.debug({ matches: out.length, top: out[0]?.similarity }, "Duplicate inspection");
        return out;
    }
    /** The threshold above which a caller should refuse. */
    get refuseThreshold() {
        return this.options.refuseThreshold;
    }
    /** The threshold above which a result should carry the match. */
    get warnThreshold() {
        return this.options.warnThreshold;
    }
}
function baseName(path) {
    return path.replace(/\\/gu, "/").split("/").pop() ?? path;
}
//# sourceMappingURL=duplicate.js.map