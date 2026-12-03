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
import "./dom-matrix.js";
import type { ParserBase, ParserOutput } from "../parser-registry.js";
export declare class PdfjsParser implements ParserBase {
    readonly name = "pdfjs";
    readonly extensions: readonly [".pdf"];
    extract(filePath: string): Promise<ParserOutput>;
}
//# sourceMappingURL=pdfjs-parser.d.ts.map