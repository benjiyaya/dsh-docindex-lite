/**
 * Summarizer — generate per-node summaries via the LLM.
 *
 * Direct port of PageIndex's get_node_summary + generate_node_summary
 * (scripts/pageindex/utils.py:537-555). Nodes shorter than the threshold keep
 * their raw text as the summary (no LLM call). Summaries for all qualifying
 * nodes are generated in parallel (Promise.all) — the TS equivalent of
 * PageIndex's asyncio.gather.
 *
 * For PDF nodes, the node's "text" is materialized from the cached pages on
 * demand; for markdown/docx it's already present on the node.
 */
import type { DocNode } from "../../types.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
/** Result of summarizing a tree. */
export interface SummarizeResult {
    /** Total USD spent on summary LLM calls. */
    cost: number;
    /** Number of nodes that received an LLM summary. */
    summarized: number;
    /** Number of nodes that kept raw text (under threshold). */
    skipped: number;
    /** Number of summary calls that failed and fell back to truncated text. */
    failed: number;
}
export declare class Summarizer {
    private readonly llm;
    private readonly config;
    constructor(llm: DocIndexLLMClient, config: DocIndexConfig);
    /**
     * Summarize all leaf nodes in the tree in parallel. Inner (non-leaf) nodes
     * inherit their children's structure and get no summary — this mirrors
     * PageIndex, which only summarizes nodes with no children.
     *
     * @param structure - The tree (mutated in place — summaries written to node.summary).
     * @param resolveText - Function that returns a node's full text given its id.
     */
    summarize(structure: DocNode[], resolveText: (node: DocNode) => string): Promise<SummarizeResult>;
}
//# sourceMappingURL=summarizer.d.ts.map