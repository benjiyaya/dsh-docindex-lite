/**
 * Context assembler — packs the winning nodes into a single retrieval result,
 * respecting a token budget.
 *
 * After the reasoning retriever selects node ids, the assembler:
 *   1. Batch-fetches the full nodes (with text) via the adapter.
 *   2. Resolves a branch hit to its leaves: a section that matched on its title
 *      carries no text of its own, and dropping it wasted a top-K slot while
 *      returning nothing.
 *   3. Orders passages by the retriever's relevance score.
 *   4. Packs passages into the token budget, truncating the last passage if
 *      needed, and dropping lower-ranked passages that don't fit.
 *
 * The output is the finished context bundle the agent's `docindex_search`
 * tool returns — no further tree navigation needed.
 */
import type { DocIndexAdapter } from "../storage/docindex-adapter.js";
/** One ranked node selected for retrieval. */
export interface RankedNode {
    doc_id: string;
    node_id: string;
    /** Relevance score from the retriever (0–1). Higher = packed first. */
    score: number;
}
/** One passage in the assembled context bundle. */
export interface Passage {
    doc_id: string;
    doc_name?: string;
    node_id: string;
    title: string;
    /** Title breadcrumbs from root to this node. */
    breadcrumbs: string[];
    /** The node's text (possibly truncated to fit budget). */
    text: string;
    /** Whether the text was truncated. */
    truncated: boolean;
}
/** The finished retrieval result. */
export interface RetrieveResult {
    passages: Passage[];
    /** Number of nodes that were selected but dropped for budget or emptiness. */
    dropped: number;
    /** Approximate token count of the assembled passages. */
    token_count: number;
}
export declare class ContextAssembler {
    private readonly adapter;
    constructor(adapter: DocIndexAdapter);
    /**
     * Assemble passages for the ranked nodes, packing into `tokenBudget`.
     * Nodes are fetched per-doc in batch.
     */
    assemble(ranked: RankedNode[], tokenBudget: number): Promise<RetrieveResult>;
}
//# sourceMappingURL=context-assembler.d.ts.map