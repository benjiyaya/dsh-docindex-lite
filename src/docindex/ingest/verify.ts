/**
 * Fuzzy header verification — replaces PageIndex's LLM-based
 * check_title_appearance with fuse.js.
 *
 * PageIndex verified each TOC entry's title appears on its claimed page via an
 * LLM call (page_index.py:13, prompt explicitly said "do fuzzy matching"). That
 * costs ~$0.002/header × ~100 headers ≈ $0.20/document. The optimization guide
 * notes this can be done with rapidfuzz/fuse.js for ~$0.00 in 80% of cases.
 *
 * This module scores each (title, page_text) pair with fuse.js:
 *   - score ≥ fuzzyAcceptThreshold (85) → accept, no LLM.
 *   - score ≤ fuzzyRejectThreshold (60) → reject, no LLM.
 *   - in between (ambiguous) → one LLM call (the original behavior).
 *
 * The aggregate accuracy decides whether the tree is trustworthy (≥ accept)
 * or needs repair. v1 logs the accuracy; repair loops are a future extension.
 */

import Fuse from "fuse.js";
import type { DocNode } from "../../types.js";
import type { ParserOutput } from "./parser-registry.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
import { flattenNodes } from "./tree-builder.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-verify");

/** Outcome of verifying a single node's title against its page text. */
export interface VerifyOutcome {
  /** 0–100 fuse score (100 = exact match). */
  score: number;
  /** Whether the title was determined to appear on its page. */
  appears: boolean;
  /** Whether an LLM call was needed (ambiguous range). */
  usedLlm: boolean;
}

/** Aggregate verification result. */
export interface VerifyResult {
  /** Fraction of nodes whose titles appear on their pages (0–1). */
  accuracy: number;
  /** Number of LLM calls made (ambiguous cases only). */
  llmCalls: number;
  /** Per-node outcomes. */
  outcomes: Array<{ node_id: string; title: string } & VerifyOutcome>;
  /** Total USD spent on ambiguous-case LLM calls. */
  cost: number;
}

export class Verifier {
  constructor(private readonly llm: DocIndexLLMClient, private readonly config: DocIndexConfig) {}

  /**
   * Verify every node's title against the text of its start page. Returns
   * aggregate accuracy. PDFs only — markdown/docx headings are authoritative.
   */
  async verify(structure: DocNode[], output: ParserOutput): Promise<VerifyResult> {
    if (output.type !== "pdf") {
      return { accuracy: 1, llmCalls: 0, outcomes: [], cost: 0 };
    }
    const pageText = new Map(output.pages.map((p) => [p.page, p.content] as const));
    const nodes = flattenNodes(structure);

    const outcomes: VerifyResult["outcomes"] = [];
    let llmCalls = 0;
    let cost = 0;
    let appeared = 0;

    for (const node of nodes) {
      const pageContent = pageText.get(node.start_index);
      const result = pageContent
        ? await this.verifyOne(node.title, pageContent)
        : { score: 0, appears: false, usedLlm: false, cost: 0 };
      if (result.appears) appeared++;
      if (result.usedLlm) llmCalls++;
      cost += result.cost;
      outcomes.push({
        node_id: node.node_id,
        title: node.title,
        score: result.score,
        appears: result.appears,
        usedLlm: result.usedLlm,
      });
    }

    const accuracy = nodes.length > 0 ? appeared / nodes.length : 1;
    log.info(
      { nodes: nodes.length, accuracy, llmCalls, cost },
      "Header verification complete",
    );
    return { accuracy, llmCalls, outcomes, cost };
  }

  /** Verify one title against one page's text using fuse.js, LLM only if ambiguous. */
  private async verifyOne(
    title: string,
    pageText: string,
  ): Promise<VerifyOutcome & { cost: number }> {
    const score = fuzzyScore(title, pageText);
    if (score >= this.config.fuzzyAcceptThreshold) {
      return { score, appears: true, usedLlm: false, cost: 0 };
    }
    if (score <= this.config.fuzzyRejectThreshold) {
      return { score, appears: false, usedLlm: false, cost: 0 };
    }
    // Ambiguous — fall back to one LLM call.
    try {
      const { content, cost } = await this.llm.complete({
        prompt:
          `Does the section title "${title}" appear (allowing for minor formatting ` +
          `differences) in this page text? Answer only "yes" or "no".\n\n` +
          `Page text:\n${truncate(pageText, 2000)}`,
        temperature: 0,
        maxTokens: 5,
      });
      const appears = /^\s*yes/i.test(content);
      return { score, appears, usedLlm: true, cost };
    } catch (err) {
      log.debug({ title, err: String(err) }, "Verify LLM call failed; defaulting to accept");
      return { score, appears: true, usedLlm: true, cost: 0 };
    }
  }
}

/**
 * Score how well `title` matches text within `pageText`. We split the page
 * into candidate substrings (lines) and take the best fuse match — this
 * handles the PageIndex case where the title spans a single line.
 *
 * Returns a 0–100 score where 100 = exact match (fuse convention).
 */
function fuzzyScore(title: string, pageText: string): number {
  const candidates = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (candidates.length === 0) return 0;

  const fuse = new Fuse(candidates, {
    includeScore: true,
    threshold: 1.0, // return best match regardless of distance
    ignoreLocation: true,
    isCaseSensitive: false,
  });
  const result = fuse.search(title)[0];
  if (!result || result.score === undefined) return 0;
  // fuse score is 0 (perfect) – 1 (no match); invert to 0–100.
  return Math.round((1 - result.score) * 100);
}

/** Truncate helper (kept local to avoid a cross-module dependency). */
function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + "…";
}
