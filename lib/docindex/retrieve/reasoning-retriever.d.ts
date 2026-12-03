/**
 * Reasoning retriever — DocIndex's core retrieval loop.
 *
 * This is the part PageIndex never had. It walks document trees autonomously
 * (lazy-loading only summaries) and returns a ranked context bundle. The agent
 * calls ONE tool — `knowledge_retrieve` — and gets finished context.
 *
 * Flow:
 *   1. BM25 fast-track: search all nodes; if the top hit's confidence ≥
 *      `bm25FastTrackConfidence`, return the top-K node addresses directly
 *      (no reasoning loop). Resolves ~70% of simple queries in <2s.
 *   2. Else: autonomous reasoning loop over candidate docs (BM25 top docs):
 *        - Load root summaries only (NOT full trees — lazy).
 *        - LLM picks which branches to explore.
 *        - Branch scorer ranks siblings in parallel (one batched LLM call).
 *        - Descend into the top-scoring children, repeat.
 *        - At each leaf, mark it as a candidate to return.
 *      Bounded by `maxRetrieveSteps` to prevent runaway.
 *   3. Context assembler packs the winners into a token-budgeted bundle.
 *
 * Uses the main agent MODEL (design decision 7) — no separate retrieve model.
 */
import type { DocIndexAdapter } from "../storage/docindex-adapter.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
import { BM25Index } from "./bm25-index.js";
import { type ScoredNode } from "./branch-scorer.js";
import { type RetrieveResult, type RankedNode } from "./context-assembler.js";
/** Options for a single retrieve() call. */
export interface RetrieveOptions {
    /** Max passages to return. Defaults to config.defaultTopK. */
    topK?: number;
    /** Restrict search to these doc ids. */
    docIds?: string[];
    /** Token budget for the assembled bundle. Defaults to config.contextTokenBudget. */
    tokenBudget?: number;
}
export declare class ReasoningRetriever {
    private readonly adapter;
    private readonly bm25;
    private readonly config;
    private readonly scorer;
    private readonly assembler;
    constructor(adapter: DocIndexAdapter, bm25: BM25Index, llm: DocIndexLLMClient, config: DocIndexConfig);
    /**
     * Retrieve a context bundle for the query. Returns the assembled passages.
     */
    retrieve(query: string, opts?: RetrieveOptions): Promise<RetrieveResult>;
    /**
     * Decide fast-track vs reasoning walk, return ranked nodes.
     */
    private decideAndWalk;
    /**
     * The autonomous reasoning loop. Lazy-loads tree structure (summaries only),
     * asks the LLM which branches to explore, descends with parallel branch
     * scoring, and collects candidate leaves.
     */
    private reasoningWalk;
}
export type { RetrieveResult, RankedNode, ScoredNode };
//# sourceMappingURL=reasoning-retriever.d.ts.map