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

import type { DocIndexAdapter, ResolvedNode } from "../storage/docindex-adapter.js";
import type { DocNode } from "../../types.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-context-assembler");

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

const CHARS_PER_TOKEN = 4;

/** A candidate passage after branch resolution. */
interface Candidate {
  doc_id: string;
  resolved: ResolvedNode;
  score: number;
}

export class ContextAssembler {
  constructor(private readonly adapter: DocIndexAdapter) {}

  /**
   * Assemble passages for the ranked nodes, packing into `tokenBudget`.
   * Nodes are fetched per-doc in batch.
   */
  async assemble(ranked: RankedNode[], tokenBudget: number): Promise<RetrieveResult> {
    if (ranked.length === 0) return { passages: [], dropped: 0, token_count: 0 };

    // The caller asked for this many; expansion must not turn one hit into ten.
    const maxPassages = ranked.length;
    const sorted = [...ranked].sort((a, b) => b.score - a.score);

    // Group by doc for batched node fetch.
    const byDoc = new Map<string, RankedNode[]>();
    for (const r of sorted) {
      const arr = byDoc.get(r.doc_id) ?? [];
      arr.push(r);
      byDoc.set(r.doc_id, arr);
    }

    // Fetch resolved nodes (with breadcrumbs) per doc.
    const resolvedByDoc = new Map<string, Map<string, ResolvedNode>>();
    const docNames = new Map<string, string | undefined>();
    for (const [docId, nodes] of byDoc) {
      const resolved = await this.adapter.getNodes(
        docId,
        nodes.map((n) => n.node_id),
      );
      resolvedByDoc.set(
        docId,
        new Map(resolved.map((r) => [r.node.node_id, r])),
      );
      const meta = await this.adapter.getDocument(docId);
      docNames.set(docId, meta?.doc_name);
    }

    // Resolve every hit to something with text. A branch node matched on its
    // title, so hand back the leaves underneath it instead of an empty passage.
    const candidates: Candidate[] = [];
    let dropped = 0;
    for (const r of sorted) {
      const resolved = resolvedByDoc.get(r.doc_id)?.get(r.node_id);
      if (!resolved) {
        log.debug({ doc_id: r.doc_id, node_id: r.node_id }, "drop: node not resolved (not found in tree)");
        dropped++;
        continue;
      }
      if (textOf(resolved.node).trim()) {
        candidates.push({ doc_id: r.doc_id, resolved, score: r.score });
        continue;
      }
      const leafIds = collectLeafIds(resolved.node);
      if (leafIds.length === 0) {
        log.debug({ doc_id: r.doc_id, node_id: r.node_id }, "drop: empty text + summary");
        dropped++;
        continue;
      }
      const leaves = await this.adapter.getNodes(r.doc_id, leafIds);
      const usable = leaves.filter((leaf) => textOf(leaf.node).trim());
      if (usable.length === 0) {
        dropped++;
        continue;
      }
      // Slightly below the branch that pointed at them, so a direct leaf hit
      // still sorts above a section that merely contained it.
      for (const leaf of usable) {
        candidates.push({ doc_id: r.doc_id, resolved: leaf, score: r.score * 0.98 });
      }
    }

    candidates.sort((a, b) => b.score - a.score);

    // Build passages in score order, respecting budget and the passage cap.
    const passages: Passage[] = [];
    const seen = new Set<string>();
    let used = 0;

    for (const candidate of candidates) {
      if (passages.length >= maxPassages) break;
      const key = `${candidate.doc_id}:${candidate.resolved.node.node_id}`;
      if (seen.has(key)) continue;

      const nodeText = textOf(candidate.resolved.node);
      if (!nodeText.trim()) continue;

      const remainingChars = (tokenBudget - used) * CHARS_PER_TOKEN;
      if (remainingChars <= 0) {
        dropped++;
        continue;
      }

      let text = nodeText;
      let truncated = false;
      if (nodeText.length > remainingChars) {
        text = `${nodeText.slice(0, Math.max(0, remainingChars)).replace(/\s+\S*$/, "")}…`;
        truncated = true;
      }
      seen.add(key);
      passages.push({
        doc_id: candidate.doc_id,
        doc_name: docNames.get(candidate.doc_id),
        node_id: candidate.resolved.node.node_id,
        title: candidate.resolved.node.title,
        breadcrumbs: candidate.resolved.breadcrumbs,
        text,
        truncated,
      });
      used += Math.ceil(text.length / CHARS_PER_TOKEN);
      if (truncated) break; // budget exhausted by this passage
    }

    log.info(
      { requested: sorted.length, packed: passages.length, dropped, tokens: used },
      "Context assembled",
    );
    return { passages, dropped, token_count: used };
  }
}

/** The text a node can offer as a passage. */
function textOf(node: DocNode): string {
  return node.text ?? node.summary ?? "";
}

/** Every leaf node id underneath (and including) this node. */
function collectLeafIds(node: DocNode): string[] {
  const out: string[] = [];
  const walk = (n: DocNode): void => {
    if (n.nodes === undefined || n.nodes.length === 0) {
      out.push(n.node_id);
      return;
    }
    for (const child of n.nodes) walk(child);
  };
  walk(node);
  return out;
}
