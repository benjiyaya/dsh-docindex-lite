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
import { createLogger } from "../../logger.js";
const log = createLogger("docindex-branch-scorer");
export class BranchScorer {
    llm;
    constructor(llm) {
        this.llm = llm;
    }
    /**
     * Score all sibling nodes against the query in one batched LLM call.
     * Returns the children sorted by relevance, descending.
     */
    async scoreBranch(query, children) {
        if (children.length === 0)
            return { ranked: [], cost: 0 };
        if (children.length === 1) {
            const only = children[0];
            return {
                ranked: [{ node_id: only.node_id, title: only.title, score: 1 }],
                cost: 0,
            };
        }
        // Build a compact catalog of siblings for the LLM.
        const catalog = children.map((c, i) => ({
            i,
            node_id: c.node_id,
            title: c.title,
            summary: (c.summary ?? "").slice(0, 200),
        }));
        const prompt = `You are selecting which document sections to read to answer a question.\n` +
            `Question: "${query}"\n\n` +
            `Sections (id | title | summary):\n` +
            catalog.map((c) => `${c.i} | ${c.title} | ${c.summary}`).join("\n") +
            `\n\nReturn a JSON array of objects {"i": <index>, "score": <0-1>} for each section, ` +
            `where score is the probability this section contains the answer. Respond with ONLY the JSON array.`;
        try {
            const { content, cost } = await this.llm.complete({
                prompt,
                temperature: 0,
                maxTokens: Math.min(800, children.length * 40),
            });
            const parsed = parseScores(content);
            // If the LLM returned unparseable output, don't zero every score (that
            // would kill candidate collection downstream). Fall back to 0.5 so the
            // reasoning walk continues with neutral confidence.
            if (parsed.length === 0) {
                log.warn({ content: content.slice(0, 200) }, "Branch scoring: unparseable LLM output; using neutral fallback");
                return {
                    ranked: children.map((c) => ({ node_id: c.node_id, title: c.title, score: 0.5 })),
                    cost,
                };
            }
            const byIndex = new Map(parsed.map((p) => [p.i, p.score]));
            const ranked = children
                .map((c, i) => ({
                node_id: c.node_id,
                title: c.title,
                score: byIndex.get(i) ?? 0.5,
            }))
                .sort((a, b) => b.score - a.score);
            return { ranked, cost };
        }
        catch (err) {
            log.warn({ err: String(err) }, "Branch scoring failed; returning neutral fallback");
            // Fallback: equal scores, original order.
            return {
                ranked: children.map((c) => ({ node_id: c.node_id, title: c.title, score: 0.5 })),
                cost: 0,
            };
        }
    }
}
/** Parse the LLM's JSON array of {i, score}. Tolerant of surrounding prose. */
function parseScores(content) {
    // Find the first '[' ... ']' span.
    const start = content.indexOf("[");
    const end = content.lastIndexOf("]");
    if (start < 0 || end < 0)
        return [];
    const slice = content.slice(start, end + 1);
    try {
        const arr = JSON.parse(slice);
        if (!Array.isArray(arr))
            return [];
        return arr
            .filter((x) => typeof x === "object" && x !== null &&
            "i" in x && "score" in x &&
            typeof x.i === "number" &&
            typeof x.score === "number")
            .map((x) => ({ i: x.i, score: clamp01(x.score) }));
    }
    catch {
        return [];
    }
}
function clamp01(n) {
    if (!Number.isFinite(n))
        return 0;
    return Math.max(0, Math.min(1, n));
}
//# sourceMappingURL=branch-scorer.js.map