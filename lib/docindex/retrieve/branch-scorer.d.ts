/**
 * Branch scorer — scores how relevant a set of sibling nodes are to a query.
 *
 * The reasoning retriever uses this when it needs to decide which children of
 * a node to descend into. Rather than making one LLM call per child, we score
 * all siblings in parallel via the LLM in a SINGLE batched call (the LLM
 * receives the query + all sibling titles+summaries and returns a ranked list).
 *
 * This is the query-time analog of PageIndex's ingest-time asyncio.gather: we
 * evaluate branches concurrently, not sequentially. The "parallel" here is at
 * the LLM-prompt level (one call covers all siblings) rather than N concurrent
 * calls — which is both cheaper and avoids rate-limit issues.
 */
import type { DocNode } from "../../types.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
/** A node + its relevance score (0–1). */
export interface ScoredNode {
    node_id: string;
    title: string;
    /** 0–1 relevance to the query. */
    score: number;
}
/** Result of scoring a branch's children. */
export interface BranchScoreResult {
    /** Children sorted by score descending. */
    ranked: ScoredNode[];
    /** USD cost of the scoring call. */
    cost: number;
}
export declare class BranchScorer {
    private readonly llm;
    constructor(llm: DocIndexLLMClient);
    /**
     * Score all sibling nodes against the query in one batched LLM call.
     * Returns the children sorted by relevance, descending.
     */
    scoreBranch(query: string, children: DocNode[]): Promise<BranchScoreResult>;
}
//# sourceMappingURL=branch-scorer.d.ts.map