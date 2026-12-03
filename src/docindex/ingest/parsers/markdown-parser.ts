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

import { readFile } from "node:fs/promises";
import type { ParserBase, ParserOutput, TextBlock } from "../parser-registry.js";
import { createLogger } from "../../../logger.js";

const log = createLogger("docindex-markdown-parser");

const HEADER_RE = /^(#{1,6})\s+(.+)$/;
const CODE_FENCE_RE = /^```/;

/** A flat heading node (pre-tree-build), mirroring the Python node_list entry. */
interface FlatNode {
  title: string;
  line_num: number; // 1-indexed
  level: number; // 1–6
  text: string;
}

export class MarkdownParser implements ParserBase {
  readonly name = "markdown";
  readonly extensions = [".md", ".markdown", ".txt"] as const;

  async extract(filePath: string): Promise<ParserOutput> {
    const content = await readFile(filePath, "utf-8");
    const output = parseMarkdownContent(
      content,
      filePath.toLowerCase().endsWith(".txt") ? "txt" : "md",
    );
    log.debug(
      { filePath, lineCount: output.line_count, headers: output.blocks.length },
      "Markdown parsed",
    );
    return output;
  }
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
export function parseMarkdownContent(
  content: string,
  type: ParserOutput["type"],
): ParserOutput {
  const lines = content.split("\n");
  const lineCount = lines.length;

  // Step 1: scan headers (code-block aware) — port of extract_nodes_from_markdown.
  const headerNodes = scanHeaders(lines);

  // Step 2: slice text between headers — port of extract_node_text_content.
  const flatNodes = sliceTextBetweenHeaders(headerNodes, lines);

  // Step 3: emit text blocks (one per heading region). The tree builder turns
  // these into a hierarchy using each block's headingLevel.
  const blocks: TextBlock[] = flatNodes.map((n) => ({
    text: n.text,
    page: n.line_num,
    headingLevel: n.level,
  }));

  return {
    type,
    // Markdown has no real pages; expose the full content as page 1 so the
    // adapter's getPages() can still return something for content fetches.
    pages: [{ page: 1, content }],
    blocks,
    line_count: lineCount,
  };
}

/**
 * Scan markdown lines for ATX headers, skipping inside fenced code blocks.
 * Direct port of extract_nodes_from_markdown. Returns 1-indexed header entries.
 */
function scanHeaders(lines: string[]): Array<{ title: string; line_num: number }> {
  const out: Array<{ title: string; line_num: number }> = [];
  let inCodeBlock = false;
  lines.forEach((line, i) => {
    const stripped = line.trim();
    if (CODE_FENCE_RE.test(stripped)) {
      inCodeBlock = !inCodeBlock;
      return;
    }
    if (!stripped || inCodeBlock) return;
    const m = HEADER_RE.exec(stripped);
    if (m && m[2]) {
      out.push({ title: m[2].trim(), line_num: i + 1 });
    }
  });
  return out;
}

/**
 * Slice each header's text region (from its line to the next header's line).
 * Port of extract_node_text_content + the level derivation in build_tree.
 */
function sliceTextBetweenHeaders(
  headers: Array<{ title: string; line_num: number }>,
  lines: string[],
): FlatNode[] {
  const nodes: FlatNode[] = [];
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (!h) continue;
    const headerLine = lines[h.line_num - 1] ?? "";
    const m = HEADER_RE.exec(headerLine);
    if (!m || !m[1]) continue;
    const level = m[1].length;
    const start = h.line_num - 1;
    const nextH = headers[i + 1];
    const end = nextH ? nextH.line_num - 1 : lines.length;
    const text = lines.slice(start, end).join("\n").trim();
    nodes.push({ title: h.title, line_num: h.line_num, level, text });
  }
  return nodes;
}
