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
import type { DocNode } from "../../types.js";
import { BM25Cache } from "../storage/bm25-cache.js";
/** A node's address in the index (doc + node). */
export interface NodeAddress {
    doc_id: string;
    node_id: string;
    title: string;
}
/** One scored search hit. */
export interface BM25Hit {
    doc_id: string;
    node_id: string;
    title: string;
    /** Raw BM25 score from wink. */
    score: number;
    /**
     * Normalized confidence 0–1. Heuristic: top score / (top score + median gap).
     * Used by the retriever's fast-track threshold.
     */
    confidence: number;
}
export declare class BM25Index {
    /**
     * Source of truth: the cached records. The wink engine is rebuilt from this
     * lazily on search (it's single-shot, so we can't incrementally update it).
     */
    private readonly recordsByDoc;
    /** The (possibly stale) wink engine. Rebuilt when `dirty` is true. */
    private engine;
    private dirty;
    private consolidated;
    private readonly cache?;
    constructor(cache?: BM25Cache);
    /** (Re)initialize the engine config + tokenizer. */
    private configureEngine;
    /** Rehydrate the records map from the warm cache (called at server startup).
     * Optionally pass a set of live doc_ids to prune stale entries (docs that
     * were deleted/re-indexed but whose BM25 cache rows weren't cleaned up). */
    warmStart(liveDocIds?: Set<string>): Promise<void>;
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
    addDocument(docId: string, structure: DocNode[]): Promise<void>;
    /** Remove a document from the index + cache. */
    removeDocument(docId: string): void;
    /** Drop every record (used when the cache is stale and must be rebuilt). */
    clear(): void;
    /** Drop cache records for a doc (used on document deletion). */
    dropCached(docId: string): Promise<void>;
    /**
     * Search across all indexed nodes. Returns up to `limit` hits sorted by score.
     * Optionally restrict to a set of doc ids.
     *
     * Uses wink-bm25 when the corpus is large enough (≥3 docs). Falls back to a
     * token-overlap keyword search for small corpora — wink-bm25 cannot
     * consolidate with fewer than 3 documents, which would make small KBs
     * completely unsearchable.
     */
    search(query: string, limit?: number, docIds?: string[]): BM25Hit[];
    /**
     * Simple token-overlap search over the records map. Scores by the fraction
     * of query tokens that appear in the node's title+body tokens. Not as
     * sophisticated as BM25 (no IDF), but always works — including on small KBs.
     */
    private keywordSearch;
    /**
     * Token profiles per document, best-effort and in memory.
     *
     * Retrieval never needs these — it scores through the wink engine — but
     * document-similarity work does, and the data is already here: every section
     * keeps its tokenized title + body. Yielding per-document token lists rather
     * than a built profile keeps this module free of the similarity maths, which
     * lives in `similarity.ts`.
     */
    docTokens(): IterableIterator<[string, string[]]>;
    /** Number of nodes currently indexed. */
    get size(): number;
    /** Rebuild the wink engine from the records map (add-all + consolidate). */
    private rebuildEngine;
    /** Look up a node's title by (doc, node) in the records map. */
    private findTitle;
}
/**
 * Recursively collect text + summaries from all descendant leaves of a branch
 * node. Retained for callers that want a section's whole text in one string;
 * the index itself no longer synthesizes branch bodies.
 */
export declare function collectDescendantText(node: DocNode, cap?: number): string;
/**
 * Bump when the tokenizer's output shape changes.
 *
 * Cached BM25 rows hold tokens, not text, so a tokenizer change makes every
 * stored row unusable: the query is tokenized one way and the corpus another,
 * and nothing matches. The bridge compares this against the stored marker and
 * rebuilds the cache from the trees when they differ.
 */
export declare const TOKENIZER_VERSION = 2;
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
export declare function tokenize(text: string): string[];
//# sourceMappingURL=bm25-index.d.ts.map