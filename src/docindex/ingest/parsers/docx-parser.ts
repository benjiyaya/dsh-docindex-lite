/**
 * DOCX parser — converts .docx to Markdown (via mammoth.js), then runs the same
 * header-scan / text-slice logic as the markdown parser.
 *
 * This mirrors PageIndex's _docx_to_md_path (scripts/pageindex_index.py:88),
 * which used python-docx to emit ATX headers from Word heading styles. mammoth's
 * `extractRawText` does not preserve heading levels, so we use `convertToHtml`
 * and map <h1>..<h6> back to ATX `#..######`, preserving the heading hierarchy
 * the tree builder needs.
 */

import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import type { ParserBase, ParserOutput, TextBlock } from "../parser-registry.js";
import { createLogger } from "../../../logger.js";

const log = createLogger("docindex-docx-parser");

const HEADER_RE = /^(#{1,6})\s+(.+)$/;
const CODE_FENCE_RE = /^```/;

export class DocxParser implements ParserBase {
  readonly name = "docx";
  readonly extensions = [".docx"] as const;

  constructor(
    options: {
      /**
       * Largest `word/document.xml` this parser will let the zip library
       * inflate. A .docx is a zip, and a 120 KB file can declare 50 MB of text
       * inside it: deflate makes that trivial. The check reads the central
       * directory, so the refusal happens before anything is expanded.
       */
      maxEntryBytes?: number;
    } = {},
  ) {
    this.maxEntryBytes = options.maxEntryBytes ?? 64 * 1024 * 1024;
  }

  private readonly maxEntryBytes: number;

  async extract(filePath: string): Promise<ParserOutput> {
    const buffer = await readFile(filePath);

    const declared = declaredZipEntrySize(buffer, "word/document.xml");
    if (declared !== undefined && declared > this.maxEntryBytes) {
      const mb = (declared / 1024 / 1024).toFixed(1);
      const cap = (this.maxEntryBytes / 1024 / 1024).toFixed(0);
      throw new Error(
        `this .docx expands word/document.xml to ${mb} MB, over the ${cap} MB ` +
          `limit (maxDocumentBytes). Refusing before inflating it.`,
      );
    }

    // Convert .docx → HTML, then map heading tags back to ATX markdown so the
    // existing header scanner can build the tree.
    //
    // `buffer`, not `arrayBuffer`. mammoth's Node build opens a zip from exactly
    // three option names — `path`, `buffer`, `file` (lib/unzip.js) — and rejects
    // anything else with "Could not find file in options". There is no
    // `arrayBuffer` option here, so the previous form failed *every* .docx ingest
    // regardless of the file. `buffer` is the branch its `path` handler feeds the
    // same way, so a Node Buffer is what it expects.
    //
    // Reading the file ourselves is still deliberate: it keeps a missing or
    // unreadable path reporting the path, rather than surfacing inside mammoth.
    const { value: html } = await mammoth.convertToHtml({ buffer });
    const markdown = htmlToMarkdown(html);
    const lines = markdown.split("\n");

    const headers = scanHeaders(lines);
    const flatNodes = sliceTextBetweenHeaders(headers, lines);

    const blocks: TextBlock[] = flatNodes.map((n) => ({
      text: n.text,
      page: n.line_num,
      headingLevel: n.level,
    }));

    log.debug({ filePath, lineCount: lines.length, headers: flatNodes.length }, "DOCX parsed");

    return {
      type: "docx",
      pages: [{ page: 1, content: markdown }],
      blocks,
      line_count: lines.length,
    };
  }
}

/**
 * Read one entry's *declared* uncompressed size from a zip central directory,
 * without inflating anything.
 *
 * Returns undefined when the file is not a readable zip (mammoth will produce
 * its own error for those), so this can only ever tighten the guard.
 */
export function declaredZipEntrySize(buffer: Buffer, entryName: string): number | undefined {
  const EOCD = 0x06054b50;
  const CENTRAL = 0x02014b50;

  // The end-of-central-directory record sits at the end, after an optional
  // comment of up to 64 KB.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0 && i >= buffer.length - 22 - 65535; i--) {
    if (buffer.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return undefined;

  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  let p = cdOffset;

  for (let i = 0; i < count; i++) {
    if (p + 46 > buffer.length) return undefined;
    if (buffer.readUInt32LE(p) !== CENTRAL) return undefined;
    const uncompressed = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    if (p + 46 + nameLen > buffer.length) return undefined;
    const name = buffer.toString("utf8", p + 46, p + 46 + nameLen);
    if (name === entryName) return uncompressed;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return undefined;
}

/**
 * Convert mammoth's HTML output to ATX-markdown-flavored text. Block elements
 * become lines; <h1>..<h6> become `#..######`. We keep this deliberately simple
 * — DocIndex retrieves raw text; rich formatting is out of scope.
 */
function htmlToMarkdown(html: string): string {
  // Insert newlines around block boundaries, then strip tags.
  let text = html
    .replace(/<h([1-6])[^>]*>/gi, (_m, lvl) => `\n\n${"#".repeat(Number(lvl))} `)
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, ""); // strip remaining tags

  // Decode the few HTML entities mammoth emits.
  text = text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");

  // Collapse runs of blank lines.
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

function scanHeaders(lines: string[]): Array<{ title: string; line_num: number }> {
  const out: Array<{ title: string; line_num: number }> = [];
  let inCode = false;
  lines.forEach((line, i) => {
    const stripped = line.trim();
    if (CODE_FENCE_RE.test(stripped)) {
      inCode = !inCode;
      return;
    }
    if (!stripped || inCode) return;
    const m = HEADER_RE.exec(stripped);
    if (m && m[2]) out.push({ title: m[2].trim(), line_num: i + 1 });
  });
  return out;
}

function sliceTextBetweenHeaders(
  headers: Array<{ title: string; line_num: number }>,
  lines: string[],
): Array<{ title: string; line_num: number; level: number; text: string }> {
  const nodes: Array<{ title: string; line_num: number; level: number; text: string }> = [];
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
    nodes.push({ title: h.title, line_num: h.line_num, level, text: lines.slice(start, end).join("\n").trim() });
  }
  return nodes;
}
