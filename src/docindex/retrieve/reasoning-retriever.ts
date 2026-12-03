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

import type { DocNode } from "../../types.js";
import type { DocIndexAdapter } from "../storage/docindex-adapter.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
import { BM25Index, type BM25Hit } from "./bm25-index.js";
import { BranchScorer, type ScoredNode } from "./branch-scorer.js";
import { ContextAssembler, type RetrieveResult, type RankedNode } from "./context-assembler.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-retriever");

/** Options for a single retrieve() call. */
export interface RetrieveOptions {
  /** Max passages to return. Defaults to config.defaultTopK. */
  topK?: number;
  /** Restrict search to these doc ids. */
  docIds?: string[];
  /** Token budget for the assembled bundle. Defaults to config.contextTokenBudget. */
  tokenBudget?: number;
}

export class ReasoningRetriever {
  private readonly scorer: BranchScorer;
  private readonly assembler: ContextAssembler;

  constructor(
    private readonly adapter: DocIndexAdapter,
    private readonly bm25: BM25Index,
    llm: DocIndexLLMClient,
    private readonly config: DocIndexConfig,
  ) {
    this.scorer = new BranchScorer(llm);
    this.assembler = new ContextAssembler(adapter);
  }

  /**
   * Retrieve a context bundle for the query. Returns the assembled passages.
   */
  async retrieve(query: string, opts: RetrieveOptions = {}): Promise<RetrieveResult> {
    const topK = opts.topK ?? this.config.defaultTopK;
    const tokenBudget = opts.tokenBudget ?? this.config.contextTokenBudget;

    if (this.bm25.size === 0) {
      log.debug("BM25 index empty — nothing to retrieve");
      return { passages: [], dropped: 0, token_count: 0 };
    }

    // Step 1: BM25 fast-track.
    const bm25Hits = this.bm25.search(query, topK * 3, opts.docIds);

    // If BM25 found nothing AND there are indexed docs, fall back to walking
    // ALL docs (BM25 may have failed due to small-corpus consolidate limits or
    // tokenization gaps). This ensures the reasoning retriever still runs.
    let effectiveHits = bm25Hits;
    if (bm25Hits.length === 0) {
      const allDocs = await this.adapter.listIndexedDocuments();
      if (allDocs.length > 0) {
        log.info({ docs: allDocs.length }, "BM25 empty — falling back to walk-all-docs");
        effectiveHits = allDocs.map((d) => ({
          doc_id: d.doc_id,
          node_id: "",
          title: d.doc_name,
          score: 0,
          confidence: 0,
        }));
      }
    }

    const ranked = await this.decideAndWalk(query, effectiveHits, topK, opts.docIds);

    if (ranked.length === 0) {
      return { passages: [], dropped: 0, token_count: 0 };
    }

    // Step 3: pack into a context bundle.
    return this.assembler.assemble(ranked, tokenBudget);
  }

  /**
   * Decide fast-track vs reasoning walk, return ranked nodes.
   */
  private async decideAndWalk(
    query: string,
    bm25Hits: BM25Hit[],
    topK: number,
    docIds?: string[],
  ): Promise<RankedNode[]> {
    if (bm25Hits.length === 0) return [];

    // Fast-track: top hit confidence ≥ threshold → trust BM25, return top-K.
    const top = bm25Hits[0]!;
    if (top.confidence >= this.config.bm25FastTrackConfidence) {
      log.debug({ query, confidence: top.confidence }, "BM25 fast-track");
      return bm25Hits.slice(0, topK).map((h) => ({
        doc_id: h.doc_id,
        node_id: h.node_id,
        score: h.score,
      }));
    }

    // Reasoning walk over candidate docs (deduped from BM25 hits).
    const candidateDocIds = dedupeDocIds(bm25Hits, docIds);
    return this.reasoningWalk(query, candidateDocIds, bm25Hits, topK);
  }

  /**
   * The autonomous reasoning loop. Lazy-loads tree structure (summaries only),
   * asks the LLM which branches to explore, descends with parallel branch
   * scoring, and collects candidate leaves.
   */
  private async reasoningWalk(
    query: string,
    candidateDocIds: string[],
    bm25Hits: BM25Hit[],
    topK: number,
  ): Promise<RankedNode[]> {
    const candidates: RankedNode[] = [];
    const seen = new Set<string>();

    // Seed candidates with BM25's top hits (cheap insurance: even when the
    // reasoning walk doesn't descend into them, BM25 thought they were relevant).
    for (const h of bm25Hits) {
      if (seen.has(h.node_id)) continue;
      seen.add(h.node_id);
      candidates.push({ doc_id: h.doc_id, node_id: h.node_id, score: h.score });
    }

    let steps = 0;
    let cost = 0;

    for (const docId of candidateDocIds) {
      if (steps >= this.config.maxRetrieveSteps) break;

      const structure = await this.adapter.getDocumentStructure(docId);
      if (!structure || structure.length === 0) continue;

      // Walk down from the roots, scoring siblings at each level.
      let frontier: DocNode[] = structure;
      const breadcrumbs: string[] = [];
      while (frontier.length > 0 && steps < this.config.maxRetrieveSteps) {
        steps++;

        // If this level has leaves (no children), collect the relevant ones.
        const leaves = frontier.filter((n) => !n.nodes || n.nodes.length === 0);
        const branches = frontier.filter((n) => n.nodes && n.nodes.length > 0);

        // Score everything at this level in one batched call.
        const { ranked, cost: stepCost } = await this.scorer.scoreBranch(query, frontier);
        cost += stepCost;
        const byScore = new Map(ranked.map((r) => [r.node_id, r.score]));

        // Collect high-scoring leaves as candidates.
        for (const leaf of leaves) {
          const score = byScore.get(leaf.node_id) ?? 0;
          if (score >= 0.4 && !seen.has(leaf.node_id)) {
            seen.add(leaf.node_id);
            candidates.push({ doc_id: docId, node_id: leaf.node_id, score });
          }
        }

        // Descend into the top-scoring branch only (depth-first, bounded).
        if (branches.length === 0) break;
        const branchRanked = ranked.filter((r) =>
          branches.some((b) => b.node_id === r.node_id),
        );
        const best = branchRanked[0];
        if (!best || best.score < 0.3) break; // no promising branch — stop
        const bestNode = branches.find((b) => b.node_id === best.node_id);
        if (!bestNode?.nodes) break;

        breadcrumbs.push(bestNode.title);
        frontier = bestNode.nodes;
      }
    }

    log.info(
      { query, docs: candidateDocIds.length, steps, candidates: candidates.length, cost },
      "Reasoning walk complete",
    );

    // Dedup + rank + trim to topK. Boost scores by combining BM25 (if any)
    // with the reasoning score. We weight reasoning 0.6, BM25 0.4.
    const bm25Score = new Map(bm25Hits.map((h) => [`${h.doc_id}:${h.node_id}`, h.score] as const));
    const maxBm25 = Math.max(1, ...bm25Hits.map((h) => h.score));
    const maxReason = Math.max(1, ...candidates.map((c) => c.score));

    const merged = candidates.map((c) => {
      const bm = bm25Score.get(`${c.doc_id}:${c.node_id}`) ?? 0;
      const normBm = bm / maxBm25;
      const normRe = c.score / maxReason;
      return { ...c, score: 0.4 * normBm + 0.6 * normRe };
    });
    merged.sort((a, b) => b.score - a.score);
    return merged.slice(0, topK);
  }
}

/** Dedupe BM25 hits' doc ids, optionally intersected with an explicit allow-list. */
function dedupeDocIds(hits: BM25Hit[], allow?: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of hits) {
    if (allow && !allow.includes(h.doc_id)) continue;
    if (seen.has(h.doc_id)) continue;
    seen.add(h.doc_id);
    out.push(h.doc_id);
  }
  return out;
}

// Re-export types the bridge/tools will need.
export type { RetrieveResult, RankedNode, ScoredNode };
