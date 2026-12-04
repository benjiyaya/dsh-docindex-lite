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
import type { ParserBase, ParserOutput } from "../parser-registry.js";
export declare class DocxParser implements ParserBase {
    readonly name = "docx";
    readonly extensions: readonly [".docx"];
    constructor(options?: {
        /**
         * Largest `word/document.xml` this parser will let the zip library
         * inflate. A .docx is a zip, and a 120 KB file can declare 50 MB of text
         * inside it: deflate makes that trivial. The check reads the central
         * directory, so the refusal happens before anything is expanded.
         */
        maxEntryBytes?: number;
    });
    private readonly maxEntryBytes;
    extract(filePath: string): Promise<ParserOutput>;
}
/**
 * Read one entry's *declared* uncompressed size from a zip central directory,
 * without inflating anything.
 *
 * Returns undefined when the file is not a readable zip (mammoth will produce
 * its own error for those), so this can only ever tighten the guard.
 */
export declare function declaredZipEntrySize(buffer: Buffer, entryName: string): number | undefined;
//# sourceMappingURL=docx-parser.d.ts.map