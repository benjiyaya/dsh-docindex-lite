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

import type { DocNode, DocIndexHeadingSource } from "../../types.js";
import { DocIndexAdapter } from "../storage/docindex-adapter.js";
import type { ParserOutput, TextBlock } from "./parser-registry.js";
import type { DocIndexConfig } from "../config/docindex-config.js";
import { createLogger } from "../../logger.js";

const log = createLogger("docindex-tree-builder");

/** Rough tokens-per-character ratio for budget checks (chars / 4). */
const CHARS_PER_TOKEN = 4;

/** Max recursive split depth (safety bound). */
const MAX_SPLIT_DEPTH = 4;

/** A flat heading extracted from parser blocks. */
interface FlatHeading {
  title: string;
  /** 1-indexed page (PDF) or line (markdown). */
  anchor: number;
  /** Heading depth (1 = top). */
  level: number;
}

/** Result of building a tree. */
export interface BuildTreeResult {
  structure: DocNode[];
}

/** Build a DocNode[] tree from parser output. */
export async function buildTree(
  output: ParserOutput,
  config: DocIndexConfig,
): Promise<BuildTreeResult> {
  const headings = detectHeadings(output, config);
  const isPdf = output.type === "pdf";

  let structure: DocNode[];
  let headingSource: DocIndexHeadingSource;

  if (headings.length > 0) {
    headingSource = isPdf ? "font" : "markdown_heading";
    structure = buildFromHeadings(headings, output, isPdf);
  } else {
    // No headings detected → flat grouping by token budget.
    headingSource = "font";
    structure = buildByGrouping(output, config, isPdf);
  }

  // Recursive split for oversized nodes.
  structure = splitOversizedRecursive(structure, output, config, 0);

  // Assign node_ids + parser_meta.
  attachIdsAndMeta(structure, headingSource);

  log.info(
    { type: output.type, headings: headings.length, nodes: countAllNodes(structure), headingSource },
    "Tree built",
  );

  return { structure };
}

// ── Heading detection ───────────────────────────────────────────────────────

/**
 * Detect headings from parser blocks. Markdown/docx blocks already carry
 * `headingLevel`. For PDFs, we detect headings by font size: blocks whose
 * font size is noticeably larger than the page median are headings, with a
 * level derived from the relative size.
 */
function detectHeadings(output: ParserOutput, _config: DocIndexConfig): FlatHeading[] {
  // Pre-flagged (markdown/docx)
  const flagged = output.blocks.filter((b) => b.headingLevel !== undefined);
  if (flagged.length > 0) {
    return flagged.map((b) => ({
      title: b.text.split("\n")[0]?.trim().slice(0, 200) || "(untitled)",
      anchor: b.page,
      level: b.headingLevel!,
    }));
  }

  // PDF font-size heuristic: only when we have fontSize on blocks.
  const withFont = output.blocks.filter((b) => b.fontSize && b.fontSize > 0);
  if (withFont.length === 0) return [];

  // Compute the median font size (body text baseline).
  const sizes = withFont.map((b) => b.fontSize!).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 12;

  const out: FlatHeading[] = [];
  for (const b of withFont) {
    const size = b.fontSize!;
    if (size <= median * 1.15) continue; // not noticeably larger → body text
    // Level: ratio >= 2.0 → 1, >= 1.5 → 2, else 3.
    const ratio = size / median;
    const level = ratio >= 2.0 ? 1 : ratio >= 1.5 ? 2 : 3;
    out.push({ title: b.text.slice(0, 200).trim(), anchor: b.page, level });
  }
  return out;
}

// ── Tree assembly ────────────────────────────────────────────────────────────

/**
 * Stack-based hierarchy assembly. Port of PageIndex build_tree_from_nodes.
 * Each heading becomes a node spanning from its anchor to the next heading's
 * anchor (or end of document).
 */
function buildFromHeadings(headings: FlatHeading[], output: ParserOutput, isPdf: boolean): DocNode[] {
  const lastAnchor = isPdf ? output.page_count ?? output.pages.length : output.line_count ?? output.pages[0]?.content.split("\n").length ?? 1;

  type StackFrame = { node: DocNode; level: number };
  const stack: StackFrame[] = [];
  const roots: DocNode[] = [];

  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    if (!h) continue;
    const next = headings[i + 1];
    const start = h.anchor;
    const end = next ? next.anchor - 1 : lastAnchor;

    const node: DocNode = {
      title: h.title,
      node_id: "", // assigned later
      start_index: start,
      end_index: Math.max(end, start),
      line_num: isPdf ? undefined : h.anchor,
    };

    // Pop frames whose level >= current (siblings or higher).
    while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= h.level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]?.node;
    if (parent) {
      parent.nodes ??= [];
      parent.nodes.push(node);
    } else {
      roots.push(node);
    }
    stack.push({ node, level: h.level });
  }

  // If no roots (all headings filtered), fall back to a single root spanning
  // the whole document so we never produce an empty tree.
  if (roots.length === 0) {
    return [
      {
        title: "Document",
        node_id: "",
        start_index: 1,
        end_index: Math.max(lastAnchor, 1),
      },
    ];
  }
  return roots;
}

/**
 * Flat grouping by token budget (no headings). Port of page_list_to_group_text
 * intent: chunk pages into groups under maxTokenNumEachNode, one node per group.
 */
function buildByGrouping(output: ParserOutput, config: DocIndexConfig, isPdf: boolean): DocNode[] {
  if (!isPdf) {
    // Markdown with no headers → one root holding the whole doc.
    return [
      {
        title: "Document",
        node_id: "",
        start_index: 1,
        end_index: Math.max(output.line_count ?? 1, 1),
      },
    ];
  }

  const maxTokens = config.maxTokenNumEachNode;
  const maxChars = maxTokens * CHARS_PER_TOKEN;
  const nodes: DocNode[] = [];
  let groupStart = 1;
  let charCount = 0;

  for (const page of output.pages) {
    charCount += page.content.length;
    const isLast = page.page === (output.page_count ?? output.pages.length);
    const overBudget = charCount >= maxChars;
    if (overBudget || isLast) {
      nodes.push({
        title: `Pages ${groupStart}–${page.page}`,
        node_id: "",
        start_index: groupStart,
        end_index: page.page,
      });
      groupStart = page.page + 1;
      charCount = 0;
    }
  }
  return nodes;
}

// ── Recursive split ──────────────────────────────────────────────────────────

/**
 * Split nodes that exceed BOTH maxPageNumEachNode and maxTokenNumEachNode.
 * Port of process_large_node_recursively's size guard. Splitting re-detects
 * headings within the node's blocks; if none found, the node is left intact
 * (we don't fabricate structure).
 */
function splitOversizedRecursive(
  nodes: DocNode[],
  output: ParserOutput,
  config: DocIndexConfig,
  depth: number,
): DocNode[] {
  if (depth >= MAX_SPLIT_DEPTH) return nodes;
  const result: DocNode[] = [];
  for (const node of nodes) {
    const span = node.end_index - node.start_index + 1;
    const tokens = estimateNodeTokens(node, output);
    if (span > config.maxPageNumEachNode && tokens >= config.maxTokenNumEachNode) {
      const children = splitNodeByHeadings(node, output);
      if (children.length > 1) {
        node.nodes = splitOversizedRecursive(children, output, config, depth + 1);
      }
    } else if (node.nodes?.length) {
      node.nodes = splitOversizedRecursive(node.nodes, output, config, depth + 1);
    }
    result.push(node);
  }
  return result;
}

/** Re-detect headings within a single oversized node's page range. */
function splitNodeByHeadings(node: DocNode, output: ParserOutput): DocNode[] {
  const isPdf = output.type === "pdf";
  // Blocks belonging to this node.
  const inRange = output.blocks.filter((b) => b.page >= node.start_index && b.page <= node.end_index);
  const headings: FlatHeading[] = [];

  // Reuse the same font heuristic, scoped to this node's median.
  const withFont = inRange.filter((b) => b.fontSize && b.fontSize > 0);
  const sizes = withFont.map((b) => b.fontSize!).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 12;
  for (const b of withFont) {
    const size = b.fontSize!;
    if (size <= median * 1.15) continue;
    const ratio = size / median;
    const level = ratio >= 2.0 ? 1 : ratio >= 1.5 ? 2 : 3;
    headings.push({ title: b.text.slice(0, 200).trim(), anchor: b.page, level });
  }

  if (headings.length === 0) return [];
  void isPdf;
  return buildFromHeadings(headings, { ...output, page_count: node.end_index }, true).map((c) => ({
    ...c,
    // Offset children back into the node's coordinate space is already correct
    // because anchors are absolute page numbers.
  }));
}

/** Estimate a node's token count from the pages it spans. */
function estimateNodeTokens(node: DocNode, output: ParserOutput): number {
  const isPdf = output.type === "pdf";
  if (!isPdf) {
    return Math.ceil((node.text?.length ?? 0) / CHARS_PER_TOKEN);
  }
  let chars = 0;
  for (const p of output.pages) {
    if (p.page >= node.start_index && p.page <= node.end_index) {
      chars += p.content.length;
    }
  }
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

// ── Post-assembly decoration ────────────────────────────────────────────────

/**
 * Assign node_ids (namespaced di_<ulid>) + parser_meta recursively.
 */
function attachIdsAndMeta(nodes: DocNode[], source: DocIndexHeadingSource): void {
  for (const node of nodes) {
    if (!node.node_id) node.node_id = DocIndexAdapter.newNodeId();
    node.parser_meta = {
      heading_detected_by: source,
      confidence: source === "llm_toc" ? 0.7 : 1.0,
    };
    if (node.nodes?.length) attachIdsAndMeta(node.nodes, source);
  }
}

/** Count all nodes (recursive). */
function countAllNodes(nodes: DocNode[]): number {
  let n = 0;
  for (const node of nodes) {
    n += 1;
    if (node.nodes?.length) n += countAllNodes(node.nodes);
  }
  return n;
}

/** Tokens-per-character constant (exported for the summarizer). */
export const TOKEN_RATIO = CHARS_PER_TOKEN;

/** Flatten a tree to a node list (used by the summarizer). */
export function flattenNodes(nodes: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  for (const node of nodes) {
    out.push(node);
    if (node.nodes?.length) out.push(...flattenNodes(node.nodes));
  }
  return out;
}

// Re-export TextBlock for the summarizer.
export type { TextBlock };
