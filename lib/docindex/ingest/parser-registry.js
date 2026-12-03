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
const log = createLogger("docindex-parser-registry");
/**
 * Parser registry. Picks a parser by file extension.
 */
export class ParserRegistry {
    parsers = new Map();
    markdown;
    constructor(options) {
        this.markdown = options.markdown;
        this.register(options.markdown);
        if (options.pdfjs)
            this.register(options.pdfjs);
        if (options.docx)
            this.register(options.docx);
    }
    register(parser) {
        for (const ext of parser.extensions) {
            this.parsers.set(ext.toLowerCase(), parser);
        }
    }
    /** Pick a parser for the given file path. */
    pick(filePath) {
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
    async extract(filePath) {
        return this.pick(filePath).extract(filePath);
    }
}
/** Lowercase file extension with leading dot, or "" if none. */
function extOf(filePath) {
    const lower = filePath.toLowerCase();
    const dot = lower.lastIndexOf(".");
    if (dot < 0)
        return "";
    return lower.slice(dot);
}
//# sourceMappingURL=parser-registry.js.map