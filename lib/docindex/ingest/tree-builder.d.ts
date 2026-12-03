/**
 * Tree builder — assembles a DocNode[] hierarchy from parser output.
 *
 * Two paths, mirroring the design's "deterministic font heuristics primary,
 * LLM TOC fallback" decision:
 *
 *   1. HEADING-BEARING BLOCKS (primary). The parser already flagged blocks with
 *      `headingLevel` (markdown/docx) or with a large/bold font (PDF — detected
 *      here). We build the tree with a stack-based assembly, exactly like
 *      PageIndex's build_tree_from_nodes. This path uses NO LLM.
 *
 *   2. NO-HEADING FALLBACK (PDFs with no detectable headings). When the parser
 *      produced no heading blocks, we group pages by token budget and emit one
 *      flat node per group (port of page_list_to_group_text + process_no_toc's
 *      simplest behavior, minus the LLM). The LLM TOC enhancement is a future
 *      extension point — v1 ships with deterministic grouping, which is enough
 *      for retrieval because nodes still carry per-page text.
 *
 * Recursive splitting (port of process_large_node_recursively): any node whose
 * page span AND token count both exceed their limits is sub-divided by
 * re-running the heading detection on just its blocks. Splitting is bounded
 * (max depth) to prevent runaway recursion.
 */
import type { DocNode } from "../../types.js";
import type { ParserOutput, TextBlock } from "./parser-registry.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
/** Result of building a tree. */
export interface BuildTreeResult {
    structure: DocNode[];
}
/** Build a DocNode[] tree from parser output. */
export declare function buildTree(output: ParserOutput, config: DocIndexConfig): Promise<BuildTreeResult>;
/** Tokens-per-character constant (exported for the summarizer). */
export declare const TOKEN_RATIO = 4;
/** Flatten a tree to a node list (used by the summarizer). */
export declare function flattenNodes(nodes: DocNode[]): DocNode[];
export type { TextBlock };
//# sourceMappingURL=tree-builder.d.ts.map