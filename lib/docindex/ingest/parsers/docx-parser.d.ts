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
    extract(filePath: string): Promise<ParserOutput>;
}
//# sourceMappingURL=docx-parser.d.ts.map