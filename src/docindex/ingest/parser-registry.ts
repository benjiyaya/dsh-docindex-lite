/**
 * Parser interface + registry.
 *
 * A DocIndex parser takes a file path and produces structured pages + text
 * blocks (with font/position metadata when available). The tree builder then
 * consumes that output to build the DocIndex tree.
 *
 * Each parser targets one text format:
 *   - MarkdownParser  → .md/.markdown/.txt
 *   - PdfjsParser     → .pdf (digital PDFs; font/position-aware)
 *   - DocxParser      → .docx (via mammoth.js)
 *
 * Scanned PDFs (image-only, no text layer) are outside this build: there is no
 * OCR or vision fallback, so such a file parses to empty text and reports that
 * in its ingest result rather than pretending it was indexed.
 */

import { createLogger } from "../../logger.js";
import type { DocIndexDocType } from "../../types.js";

const log = createLogger("docindex-parser-registry");

/** A block of text with positional/font metadata (used to detect headings). */
export interface TextBlock {
  /** The text content of the block. */
  text: string;
  /** 1-indexed page (PDF) or line number (markdown). */
  page: number;
  /** Font height in points (PDF only). Undefined for markdown. */
  fontSize?: number;
  /** Whether the block is bold (PDF only). */
  bold?: boolean;
  /** Vertical position on the page (PDF y-coord, top origin). */
  y?: number;
  /** Source-derived heading level, if this block was identified as a heading. */
  headingLevel?: number;
}

/** A page's worth of plain text (used for content fetching + caching). */
export interface ParsedPage {
  page: number;
  content: string;
}

/** Output of a parser run. */
export interface ParserOutput {
  /** Document type that was parsed. */
  type: DocIndexDocType;
  /** Per-page plain text (for content fetching and caching). */
  pages: ParsedPage[];
  /** Structured text blocks with positional/font metadata. */
  blocks: TextBlock[];
  /** Total page count (PDF) or line count (markdown). */
  page_count?: number;
  /** Total line count (markdown/docx). */
  line_count?: number;
  /** Whether the document looks scanned (little or no extractable text). */
  is_scanned?: boolean;
}

/** A DocIndex parser. */
export interface ParserBase {
  /** Parser identifier (e.g. "markdown", "pdfjs", "docx"). */
  readonly name: string;
  /** File extensions this parser handles (lowercase, with dot). */
  readonly extensions: readonly string[];
  /**
   * Extract structured pages + blocks from a file.
   * Implementations should be resilient — never throw on a malformed file;
   * surface a best-effort output and log.
   */
  extract(filePath: string): Promise<ParserOutput>;
}

/**
 * Parser registry. Picks a parser by file extension.
 */
export class ParserRegistry {
  private readonly parsers = new Map<string, ParserBase>();
  private readonly markdown: MarkdownParserLike;

  constructor(options: {
    markdown: MarkdownParserLike;
    pdfjs?: ParserBase;
    docx?: ParserBase;
  }) {
    this.markdown = options.markdown;
    this.register(options.markdown);
    if (options.pdfjs) this.register(options.pdfjs);
    if (options.docx) this.register(options.docx);
  }

  register(parser: ParserBase): void {
    for (const ext of parser.extensions) {
      this.parsers.set(ext.toLowerCase(), parser);
    }
  }

  /** Pick a parser for the given file path. */
  pick(filePath: string): ParserBase {
    const ext = extOf(filePath);
    const parser = this.parsers.get(ext);
    if (!parser) {
      // Default to the markdown parser for unknown text formats.
      log.debug({ filePath, ext }, "No specific parser for extension; defaulting to markdown");
      return this.markdown;
    }
    return parser;
  }

  /** Convenience: parse a file by picking the right parser. */
  async extract(filePath: string): Promise<ParserOutput> {
    return this.pick(filePath).extract(filePath);
  }
}

/** Structural typing for the markdown parser (always present). */
export interface MarkdownParserLike extends ParserBase {}

/** Lowercase file extension with leading dot, or "" if none. */
function extOf(filePath: string): string {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return "";
  return lower.slice(dot);
}
