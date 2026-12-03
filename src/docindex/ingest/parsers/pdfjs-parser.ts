/**
 * PDF parser (pdfjs-dist) — font/position-aware text extraction.
 *
 * This is the default PDF path for DocIndex. pdfjs's `getTextContent` returns
 * text items with font `height`, `transform`, and `fontName`, which lets us
 * detect headings deterministically (by relative font size + bold font name)
 * WITHOUT an LLM TOC-detection call — the biggest cost win over PageIndex.
 *
 * Text only: embedded image XObjects are not extracted. A scanned PDF (pages
 * with no text layer) therefore yields empty pages, and the parser flags
 * `is_scanned` so the ingest result can say what happened instead of reporting
 * an index of nothing.
 *
 * Note: pdfjs in Node needs a canvas factory only for rendering, which we never
 * do. pdfjs-dist 6 still builds a DOMMatrix at module scope, though, so
 * `./dom-matrix.js` installs a minimal shim when no native canvas supplies one
 * (see that module).
 */

import { readFile } from "node:fs/promises";
// Side effect: defines `DOMMatrix` before pdfjs's module scope needs it. Must be
// listed before the pdfjs import — ESM evaluates imports in source order.
import "./dom-matrix.js";
// Runtime: getDocument from the legacy Node build.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
// Types: the proxy types are re-exported from the package types entry.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ParserBase, ParserOutput, TextBlock } from "../parser-registry.js";
import { createLogger } from "../../../logger.js";

/**
 * Minimal shape of a pdfjs text item. pdfjs's full TextItem type isn't exported
 * from the package types entry, so we declare just the fields we consume.
 * Marked-content items (no `str`) are filtered out by the `"str" in item` check.
 */
interface PdfjsTextItem {
  str: string;
  height?: number;
  transform?: number[];
  fontName?: string;
  hasEOL?: boolean;
}

const log = createLogger("docindex-pdfjs-parser");

/** Pages with fewer visible characters than this count toward "scanned". */
const SCANNED_TEXT_THRESHOLD = 20;

export class PdfjsParser implements ParserBase {
  readonly name = "pdfjs";
  readonly extensions = [".pdf"] as const;

  async extract(filePath: string): Promise<ParserOutput> {
    const data = await readFile(filePath);
    // `data` is a Buffer; pdfjs accepts Uint8Array.
    const loadingTask = getDocument({
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    });
    const doc: PDFDocumentProxy = await loadingTask.promise;

    try {
      const pageCount = doc.numPages;
      const pages: ParserOutput["pages"] = [];
      const blocks: TextBlock[] = [];
      let scannedPages = 0;

      for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
        const page = await doc.getPage(pageNum);
        const content = await page.getTextContent();

        // Group text items into lines, capturing font size (max height in line)
        // and bold (fontName contains bold/Black/Heavy).
        const { pageText, pageBlocks } = collectPageText(content.items, pageNum);
        pages.push({ page: pageNum, content: pageText });
        blocks.push(...pageBlocks);

        // Heuristic scanned-page detection: very little extractable text.
        if (pageText.trim().length < SCANNED_TEXT_THRESHOLD) {
          scannedPages++;
        }
      }

      const isScanned = pageCount > 0 && scannedPages / pageCount > 0.5;
      log.info(
        { filePath, pageCount, blocks: blocks.length, isScanned },
        "PDF parsed",
      );

      return {
        type: "pdf",
        pages,
        blocks,
        page_count: pageCount,
        is_scanned: isScanned,
      };
    } finally {
      await loadingTask.destroy();
    }
  }
}

/**
 * Group pdfjs text items into plain page text and structured blocks. Font size
 * is the item's `height` (device space); bold is inferred from the font name.
 */
function collectPageText(
  items: Array<Record<string, unknown>>,
  pageNum: number,
): { pageText: string; pageBlocks: TextBlock[] } {
  const lines: string[] = [];
  const blocks: TextBlock[] = [];
  let currentLine = "";
  let lineFontSize = 0;
  let lineBold = false;
  let lineY: number | undefined;

  const flushLine = () => {
    if (currentLine.trim()) {
      lines.push(currentLine);
      // Only emit a block for non-empty lines.
      blocks.push({
        text: currentLine.trim(),
        page: pageNum,
        fontSize: lineFontSize || undefined,
        bold: lineBold || undefined,
        y: lineY,
      });
    }
    currentLine = "";
    lineFontSize = 0;
    lineBold = false;
  };

  for (const item of items) {
    // Skip marked-content markers (no visible text).
    if (!("str" in item)) continue;
    const ti = item as unknown as PdfjsTextItem;
    if (!ti.str) {
      if (ti.hasEOL) flushLine();
      continue;
    }
    currentLine += ti.str;
    // Track the largest font height in the line (heading detection signal).
    const h = typeof ti.height === "number" ? ti.height : 0;
    if (h > lineFontSize) lineFontSize = h;
    // y from transform[5] (top-origin after viewport transform).
    if (lineY === undefined && Array.isArray(ti.transform)) lineY = ti.transform[5];
    const fontName = (ti.fontName ?? "").toLowerCase();
    if (/bold|black|heavy|semibold/.test(fontName)) lineBold = true;
    if (ti.hasEOL) flushLine();
  }
  flushLine();

  return { pageText: lines.join("\n"), pageBlocks: blocks };
}
