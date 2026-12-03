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
import type { DocNode } from "../../types.js";
import type { ParserOutput } from "./parser-registry.js";
import type { DocIndexLLMClient } from "../config/llm-client.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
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
    outcomes: Array<{
        node_id: string;
        title: string;
    } & VerifyOutcome>;
    /** Total USD spent on ambiguous-case LLM calls. */
    cost: number;
}
export declare class Verifier {
    private readonly llm;
    private readonly config;
    constructor(llm: DocIndexLLMClient, config: DocIndexConfig);
    /**
     * Verify every node's title against the text of its start page. Returns
     * aggregate accuracy. PDFs only — markdown/docx headings are authoritative.
     */
    verify(structure: DocNode[], output: ParserOutput): Promise<VerifyResult>;
    /** Verify one title against one page's text using fuse.js, LLM only if ambiguous. */
    private verifyOne;
}
//# sourceMappingURL=verify.d.ts.map