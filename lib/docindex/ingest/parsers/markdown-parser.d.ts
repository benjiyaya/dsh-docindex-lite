/**
 * Markdown parser — a faithful TypeScript port of PageIndex's md_to_tree logic
 * (scripts/pageindex/page_index_md.py).
 *
 * Markdown is the simplest ingest path: headings are unambiguous (ATX `#`
 * syntax), so no LLM is needed for structure detection. This parser produces
 * pages (one synthetic "page" per line-range) and text blocks (one per heading
 * + body), and the tree builder assembles the hierarchy deterministically.
 *
 * Ports:
 *   - extract_nodes_from_markdown  (regex header scan, code-block aware)
 *   - extract_node_text_content    (slice lines between headers)
 *   - build_tree_from_nodes        (stack-based hierarchy assembly)
 *
 * The thinning step (tree_thinning_for_index) is handled later by the tree
 * builder's splitting logic; this parser produces raw structured nodes only.
 */
import type { ParserBase, ParserOutput } from "../parser-registry.js";
export declare class MarkdownParser implements ParserBase {
    readonly name = "markdown";
    readonly extensions: readonly [".md", ".markdown", ".txt"];
    extract(filePath: string): Promise<ParserOutput>;
}
/**
 * Turn a Markdown string into a ParserOutput.
 *
 * Split out from {@link MarkdownParser.extract} because the .txt and .docx paths
 * produce Markdown too (mammoth converts a Word file into it), so they share this
 * exact function rather than growing a parallel pipeline per format.
 *
 * @param content Markdown source.
 * @param type    Doc type to stamp on the output (`md`, `txt`, `docx`).
 */
export declare function parseMarkdownContent(content: string, type: ParserOutput["type"]): ParserOutput;
//# sourceMappingURL=markdown-parser.d.ts.map