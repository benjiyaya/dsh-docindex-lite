/**
 * BM25 index — in-memory scorer over node titles + text, with warm-cache
 * persistence.
 *
 * Replaces PageIndex's Mongo `$regex` document search with proper BM25 ranking
 * across all nodes of all indexed docs.
 *
 * Important design note on the wink-bm25 engine lifecycle: wink-bm25 is a
 * single-shot engine — you add all docs, consolidate once, then search. You
 * cannot add documents after consolidation. So we keep our own address map +
 * cached tokens as the source of truth, and rebuild the wink engine lazily on
 * the first search after any mutation (add/remove). Rebuild is cheap because we
 * cache tokenized titles+bodies (no re-tokenization of bodies — only whitespace
 * joins). For very large corpora, a future optimization could batch rebuilds on
 * a debounce; v1 rebuilds per search.
 *
 * The warm cache (docindex_bm25) survives restarts so the address map can be
 * rehydrated without re-walking trees. Cached tokens carry an implicit
 * tokenizer version: when `TOKENIZER_VERSION` changes, the records are stale and
 * the bridge rebuilds them from the stored trees (see `warmStart` in bridge.ts).
 */
import bm25, {} from "wink-bm25-text-search";
import { BM25Cache } from "../storage/bm25-cache.js";
import { flattenNodes } from "../ingest/tree-builder.js";
import { createLogger } from "../../logger.js";
const log = createLogger("docindex-bm25");
export class BM25Index {
    /**
     * Source of truth: the cached records. The wink engine is rebuilt from this
     * lazily on search (it's single-shot, so we can't incrementally update it).
     */
    recordsByDoc = new Map();
    /** The (possibly stale) wink engine. Rebuilt when `dirty` is true. */
    engine = bm25();
    dirty = true;
    consolidated = false;
    cache;
    constructor(cache) {
        this.cache = cache;
        this.configureEngine();
    }
    /** (Re)initialize the engine config + tokenizer. */
    configureEngine() {
        this.engine.defineConfig({ fldWeights: { title: 2, body: 1 } });
        this.engine.definePrepTasks([tokenize]);
    }
    // ── Warm start ────────────────────────────────────────────────────────────
    /** Rehydrate the records map from the warm cache (called at server startup).
     * Optionally pass a set of live doc_ids to prune stale entries (docs that
     * were deleted/re-indexed but whose BM25 cache rows weren't cleaned up). */
    async warmStart(liveDocIds) {
        if (!this.cache)
            return;
        const records = await this.cache.loadAll();
        if (records.length === 0) {
            log.info("BM25 warm cache empty — index starts cold");
            return;
        }
        this.recordsByDoc.clear();
        let pruned = 0;
        for (const r of records) {
            if (liveDocIds && !liveDocIds.has(r.doc_id)) {
                pruned++;
                continue;
            }
            const arr = this.recordsByDoc.get(r.doc_id) ?? [];
            arr.push(r);
            this.recordsByDoc.set(r.doc_id, arr);
        }
        this.dirty = true;
        if (pruned > 0 && liveDocIds) {
            const staleDocIds = new Set();
            for (const r of records) {
                if (!liveDocIds.has(r.doc_id))
                    staleDocIds.add(r.doc_id);
            }
            await Promise.all([...staleDocIds].map((id) => this.cache.dropForDoc(id)));
            log.info({ pruned, staleDocs: staleDocIds.size }, "Pruned stale BM25 cache entries");
        }
        log.info({ docs: this.recordsByDoc.size, nodes: records.length - pruned, pruned }, "BM25 records warmed from cache");
    }
    // ── Add / remove ──────────────────────────────────────────────────────────
    /**
     * Add (or replace) all nodes of a document. Records are cached; the wink
     * engine is rebuilt lazily on the next search.
     *
     * Leaf nodes are indexed on their full text plus their summary, so an
     * identifier buried in a long section is still findable. Branch nodes get
     * their title only: they carry no content of their own, and indexing a
     * synthesized body made every parent outrank its own children while returning
     * nothing usable. A branch that does win on its title is resolved to its
     * leaves at assembly time.
     */
    async addDocument(docId, structure) {
        const records = flattenNodes(structure).map((node) => {
            const isBranch = (node.nodes?.length ?? 0) > 0;
            const parts = [];
            if (!isBranch) {
                if (node.text)
                    parts.push(node.text);
                // Short nodes keep their raw text as the summary; only add the summary
                // when it says something the body does not.
                if (node.summary && node.summary !== node.text)
                    parts.push(node.summary);
            }
            const tokens = tokenize(`${node.title} ${parts.join("\n")}`);
            return { doc_id: docId, node_id: node.node_id, title: node.title, tokens };
        });
        this.recordsByDoc.set(docId, records);
        this.dirty = true;
        if (this.cache)
            await this.cache.storeForDoc(docId, records);
        log.debug({ docId, nodes: records.length }, "Document added to BM25 index");
    }
    /** Remove a document from the index + cache. */
    removeDocument(docId) {
        if (this.recordsByDoc.delete(docId)) {
            this.dirty = true;
        }
    }
    /** Drop every record (used when the cache is stale and must be rebuilt). */
    clear() {
        this.recordsByDoc.clear();
        this.dirty = true;
    }
    /** Drop cache records for a doc (used on document deletion). */
    async dropCached(docId) {
        if (this.cache)
            await this.cache.dropForDoc(docId);
    }
    // ── Search ────────────────────────────────────────────────────────────────
    /**
     * Search across all indexed nodes. Returns up to `limit` hits sorted by score.
     * Optionally restrict to a set of doc ids.
     *
     * Uses wink-bm25 when the corpus is large enough (≥3 docs). Falls back to a
     * token-overlap keyword search for small corpora — wink-bm25 cannot
     * consolidate with fewer than 3 documents, which would make small KBs
     * completely unsearchable.
     */
    search(query, limit = 10, docIds) {
        if (this.size === 0)
            return [];
        if (this.dirty)
            this.rebuildEngine();
        const allow = docIds ? new Set(docIds) : undefined;
        // Primary path: wink-bm25 (only when consolidation succeeded).
        if (this.consolidated) {
            const raw = this.engine.search(query, this.size);
            const hits = [];
            for (const [indexId, score] of raw) {
                const [docId, nodeId] = parseIndexId(String(indexId));
                if (!docId || !nodeId)
                    continue;
                if (allow && !allow.has(docId))
                    continue;
                const title = this.findTitle(docId, nodeId);
                hits.push({ doc_id: docId, node_id: nodeId, title, score, confidence: 0 });
                if (hits.length >= limit)
                    break;
            }
            assignConfidence(hits);
            if (hits.length > 0)
                return hits;
            // Fall through to keyword fallback if BM25 found nothing.
        }
        // Fallback: token-overlap keyword search over all records.
        // Works for any corpus size (including <3 docs where wink can't consolidate).
        return this.keywordSearch(query, limit, allow);
    }
    /**
     * Simple token-overlap search over the records map. Scores by the fraction
     * of query tokens that appear in the node's title+body tokens. Not as
     * sophisticated as BM25 (no IDF), but always works — including on small KBs.
     */
    keywordSearch(query, limit, allow) {
        const queryTokens = new Set(tokenize(query));
        if (queryTokens.size === 0)
            return [];
        const hits = [];
        for (const [docId, records] of this.recordsByDoc) {
            if (allow && !allow.has(docId))
                continue;
            for (const r of records) {
                const nodeTokens = new Set([...tokenize(r.title), ...r.tokens]);
                let overlap = 0;
                for (const t of queryTokens) {
                    if (nodeTokens.has(t))
                        overlap++;
                }
                if (overlap === 0)
                    continue;
                const score = overlap / queryTokens.size; // 0–1 relevance
                hits.push({
                    doc_id: docId,
                    node_id: r.node_id,
                    title: r.title,
                    score,
                    confidence: 0,
                });
            }
        }
        hits.sort((a, b) => b.score - a.score);
        const top = hits.slice(0, limit);
        assignConfidence(top);
        return top;
    }
    /**
     * Token profiles per document, best-effort and in memory.
     *
     * Retrieval never needs these — it scores through the wink engine — but
     * document-similarity work does, and the data is already here: every section
     * keeps its tokenized title + body. Yielding per-document token lists rather
     * than a built profile keeps this module free of the similarity maths, which
     * lives in `similarity.ts`.
     */
    *docTokens() {
        for (const [docId, records] of this.recordsByDoc) {
            const tokens = [];
            for (const record of records)
                tokens.push(...record.tokens);
            yield [docId, tokens];
        }
    }
    /** Number of nodes currently indexed. */
    get size() {
        let n = 0;
        for (const records of this.recordsByDoc.values())
            n += records.length;
        return n;
    }
    // ── Internal ──────────────────────────────────────────────────────────────
    /** Rebuild the wink engine from the records map (add-all + consolidate). */
    rebuildEngine() {
        this.engine.reset();
        this.configureEngine();
        for (const records of this.recordsByDoc.values()) {
            for (const r of records) {
                this.engine.addDoc({ title: r.title, body: r.tokens.join(" ") }, `${r.doc_id}:${r.node_id}`);
            }
        }
        try {
            this.engine.consolidate();
            this.consolidated = true;
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!/too small/i.test(msg))
                throw err;
            log.debug({ size: this.size }, "BM25 collection too small to consolidate");
            this.consolidated = false;
        }
        this.dirty = false;
    }
    /** Look up a node's title by (doc, node) in the records map. */
    findTitle(docId, nodeId) {
        const records = this.recordsByDoc.get(docId);
        if (!records)
            return "";
        return records.find((r) => r.node_id === nodeId)?.title ?? "";
    }
}
/** Parse a "<docId>:<nodeId>" index id back into its parts. */
function parseIndexId(indexId) {
    const sep = indexId.indexOf(":");
    if (sep < 0)
        return ["", ""];
    // node_ids are "di_<ulid>" — no colons — so the first ":" is the separator.
    return [indexId.slice(0, sep), indexId.slice(sep + 1)];
}
/**
 * Assign a 0–1 confidence to each hit based on the score distribution.
 * The top hit's confidence reflects how separated it is from the rest.
 *
 * A single hit has no distribution to compare against, so it cannot be called
 * decisive: `top / (top + 0)` used to yield 1.0 and skip the reasoning walk
 * entirely. One hit is reported as 0.5, below the default fast-track threshold,
 * so the walk still runs.
 */
function assignConfidence(hits) {
    if (hits.length === 0)
        return;
    if (hits.length === 1) {
        if (hits[0])
            hits[0].confidence = 0.5;
        return;
    }
    const top = hits[0].score;
    const rest = hits.slice(1);
    const meanRest = rest.length > 0 ? rest.reduce((s, h) => s + h.score, 0) / rest.length : 0;
    // Confidence = top score relative to (top + mean rest). High when top dominates.
    const denom = top + meanRest || 1;
    const conf = Math.min(1, top / denom);
    if (hits[0])
        hits[0].confidence = conf;
}
/** English stopword set (small, dependency-free). */
const STOPWORDS = new Set([
    "the", "a", "an", "and", "or", "but", "if", "of", "at", "by", "for", "with",
    "about", "to", "from", "in", "on", "is", "are", "was", "were", "be", "been",
    "being", "this", "that", "these", "those", "it", "as", "not", "no", "do",
    "does", "did", "has", "have", "had", "i", "you", "he", "she", "we", "they",
]);
/**
 * Recursively collect text + summaries from all descendant leaves of a branch
 * node. Retained for callers that want a section's whole text in one string;
 * the index itself no longer synthesizes branch bodies.
 */
export function collectDescendantText(node, cap = 2000) {
    const parts = [];
    const walk = (n) => {
        if (!n.nodes || n.nodes.length === 0) {
            if (n.text)
                parts.push(n.text);
            else if (n.summary)
                parts.push(n.summary);
        }
        else {
            for (const child of n.nodes)
                walk(child);
        }
    };
    walk(node);
    return parts.join(" ").slice(0, cap);
}
/**
 * Bump when the tokenizer's output shape changes.
 *
 * Cached BM25 rows hold tokens, not text, so a tokenizer change makes every
 * stored row unusable: the query is tokenized one way and the corpus another,
 * and nothing matches. The bridge compares this against the stored marker and
 * rebuilds the cache from the trees when they differ.
 */
export const TOKENIZER_VERSION = 2;
/** Scripts that are written without spaces and need character n-grams. */
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const CJK_RUNS_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;
/**
 * Tokenizer: NFKC → lowercase → split on anything that is not a letter or
 * digit → drop stopwords and tokens of one or two characters.
 *
 * CJK runs are written without spaces, so a whitespace split produces one
 * enormous token per sentence and nothing ever matches. Those runs are emitted
 * as character bigrams instead (a single-character run as itself), which is the
 * standard cheap approach for Chinese, Japanese and Korean text and needs no
 * dictionary.
 *
 * Exported because a similarity comparison is only meaningful when both sides
 * surface the same way; a second tokenizer would silently shift every score.
 */
export function tokenize(text) {
    const normalized = text.normalize("NFKC").toLowerCase();
    const out = [];
    for (const part of normalized.split(/[^\p{L}\p{N}]+/u)) {
        if (part.length === 0)
            continue;
        if (!CJK_RE.test(part)) {
            if (part.length > 2 && !STOPWORDS.has(part))
                out.push(part);
            continue;
        }
        // Mixed part: walk its CJK and non-CJK runs separately.
        for (const run of part.match(CJK_RUNS_RE) ?? []) {
            if (!CJK_RE.test(run)) {
                if (run.length > 2 && !STOPWORDS.has(run))
                    out.push(run);
                continue;
            }
            const chars = [...run];
            if (chars.length === 1) {
                out.push(chars[0]);
                continue;
            }
            for (let i = 0; i < chars.length - 1; i++) {
                out.push(`${chars[i]}${chars[i + 1]}`);
            }
        }
    }
    return out;
}
//# sourceMappingURL=bm25-index.js.map