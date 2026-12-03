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
import type { DocIndexLLMClient, CompletionResult } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
import { TOKEN_RATIO, flattenNodes } from "./tree-builder.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-summarizer");

/** Result of summarizing a tree. */
export interface SummarizeResult {
  /** Total USD spent on summary LLM calls. */
  cost: number;
  /** Number of nodes that received an LLM summary. */
  summarized: number;
  /** Number of nodes that kept raw text (under threshold). */
  skipped: number;
}

export class Summarizer {
  constructor(private readonly llm: DocIndexLLMClient, private readonly config: DocIndexConfig) {}

  /**
   * Summarize all leaf nodes in the tree in parallel. Inner (non-leaf) nodes
   * inherit their children's structure and get no summary — this mirrors
   * PageIndex, which only summarizes nodes with no children.
   *
   * @param structure - The tree (mutated in place — summaries written to node.summary).
   * @param resolveText - Function that returns a node's full text given its id.
   */
  async summarize(
    structure: DocNode[],
    resolveText: (node: DocNode) => string,
  ): Promise<SummarizeResult> {
    const all = flattenNodes(structure);
    const leaves = all.filter((n) => !n.nodes || n.nodes.length === 0);

    let cost = 0;
    let summarized = 0;
    let skipped = 0;

    // Parallel summaries (Promise.all) — port of asyncio.gather.
    const results = await Promise.all(
      leaves.map(async (node) => {
        const text = resolveText(node);
        const tokens = Math.ceil(text.length / TOKEN_RATIO);
        if (tokens < this.config.summaryTokenThreshold || !text.trim()) {
          // Short node → keep raw text, no LLM call.
          return { node, summary: text.trim() ? text : undefined, cost: 0, llm: false };
        }
        try {
          const { content, cost }: CompletionResult = await this.llm.complete({
            prompt: buildSummaryPrompt(text),
            temperature: 0,
            maxTokens: 300,
          });
          return { node, summary: content, cost, llm: true };
        } catch (err) {
          log.warn({ nodeId: node.node_id, err: String(err) }, "Summary failed; falling back to truncated text");
          return { node, summary: truncate(text, 800), cost: 0, llm: false };
        }
      }),
    );

    for (const r of results) {
      if (r.summary !== undefined) {
        r.node.summary = r.summary;
        if (r.llm) summarized++;
        else skipped++;
      }
      cost += r.cost;
    }

    log.info({ leaves: leaves.length, summarized, skipped, cost }, "Summaries generated");
    return { cost, summarized, skipped };
  }
}

/** The summary prompt — ported verbatim from generate_node_summary. */
function buildSummaryPrompt(text: string): string {
  return (
    `You are given a part of a document, your task is to generate a description ` +
    `of the partial document about what are main points covered in the partial document.\n\n` +
    `    Partial Document Text: ${text}\n    \n` +
    `    Directly return the description, do not include any other text.\n    `
  );
}

/** Truncate to a max length on a word boundary. */
function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/\s+\S*$/, "") + "…";
}
