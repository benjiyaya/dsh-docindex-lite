/**
 * Context assembler — packs the winning nodes into a single retrieval result,
 * respecting a token budget.
 *
 * After the reasoning retriever selects node ids, the assembler:
 *   1. Batch-fetches the full nodes (with text) via the adapter.
 *   2. Orders passages by the retriever's relevance score.
 *   3. Packs passages into the token budget, truncating the last passage if
 *      needed, and dropping lower-ranked passages that don't fit.
 *
 * The output is the finished context bundle the agent's `docindex_search`
 * tool returns — no further tree navigation needed.
 */
import { createLogger } from "../../logger.js";
const log = createLogger("docindex-context-assembler");
const CHARS_PER_TOKEN = 4;
export class ContextAssembler {
    adapter;
    constructor(adapter) {
        this.adapter = adapter;
    }
    /**
     * Assemble passages for the ranked nodes, packing into `tokenBudget`.
     * Nodes are fetched per-doc in batch.
     */
    async assemble(ranked, tokenBudget) {
        if (ranked.length === 0)
            return { passages: [], dropped: 0, token_count: 0 };
        // Sort by score desc — highest relevance packed first.
        const sorted = [...ranked].sort((a, b) => b.score - a.score);
        // Group by doc for batched node fetch.
        const byDoc = new Map();
        for (const r of sorted) {
            const arr = byDoc.get(r.doc_id) ?? [];
            arr.push(r);
            byDoc.set(r.doc_id, arr);
        }
        // Fetch resolved nodes (with breadcrumbs) per doc.
        const resolvedByDoc = new Map();
        const docNames = new Map();
        for (const [docId, nodes] of byDoc) {
            const resolved = await this.adapter.getNodes(docId, nodes.map((n) => n.node_id));
            resolvedByDoc.set(docId, new Map(resolved.map((r) => [r.node.node_id, r])));
            const meta = await this.adapter.getDocument(docId);
            docNames.set(docId, meta?.doc_name);
        }
        // Build passages in score order, respecting budget.
        const passages = [];
        let used = 0;
        let dropped = 0;
        for (const r of sorted) {
            const resolved = resolvedByDoc.get(r.doc_id)?.get(r.node_id);
            if (!resolved) {
                log.debug({ doc_id: r.doc_id, node_id: r.node_id }, "drop: node not resolved (not found in tree)");
                dropped++;
                continue;
            }
            const nodeText = resolved.node.text ?? resolved.node.summary ?? "";
            // Skip nodes with no retrievable text — they waste budget and produce
            // blank passages that look broken to the agent.
            if (!nodeText.trim()) {
                log.debug({ doc_id: r.doc_id, node_id: r.node_id, title: resolved.node.title, hasText: !!resolved.node.text, hasSummary: !!resolved.node.summary }, "drop: empty text + summary");
                dropped++;
                continue;
            }
            const remainingTokens = tokenBudget - used;
            const remainingChars = remainingTokens * CHARS_PER_TOKEN;
            if (remainingChars <= 0) {
                dropped++;
                continue;
            }
            let text = nodeText;
            let truncated = false;
            if (nodeText.length > remainingChars) {
                text = nodeText.slice(0, Math.max(0, remainingChars)).replace(/\s+\S*$/, "") + "…";
                truncated = true;
            }
            passages.push({
                doc_id: r.doc_id,
                doc_name: docNames.get(r.doc_id),
                node_id: r.node_id,
                title: resolved.node.title,
                breadcrumbs: resolved.breadcrumbs,
                text,
                truncated,
            });
            used += Math.ceil(text.length / CHARS_PER_TOKEN);
            if (truncated)
                break; // budget exhausted by this passage
        }
        log.info({ requested: sorted.length, packed: passages.length, dropped, tokens: used }, "Context assembled");
        return { passages, dropped, token_count: used };
    }
}
//# sourceMappingURL=context-assembler.js.map