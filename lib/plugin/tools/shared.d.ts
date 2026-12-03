/**
 * Shared tool helpers: path resolution, ingest execution, and result rendering.
 *
 * @module plugin/tools/shared
 */
import type { ToolRunContext } from "@deepseek-ai/dsh-tools";
import type { IngestResult } from "../../docindex/bridge.js";
import type { Passage } from "../../docindex/retrieve/context-assembler.js";
import type { KnowledgeBaseRuntime } from "../runtime.js";
import { withLlmScope } from "../dsh-llm-client.js";
/**
 * Resolve a user-supplied path against the session's working directory.
 *
 * `exec.agent.session.header.cwd` is the session's cwd — never `process.cwd()`,
 * which belongs to the host process and is not what the user means by a relative
 * path.
 */
export declare function resolveUserPath(path: string, exec: ToolRunContext): string;
/** Assert a path exists and is a regular file, with a message worth reading. */
export declare function requireFile(path: string): Promise<number>;
/** The model route + cancellation for the current tool call. */
export declare function scopeFor(runtime: KnowledgeBaseRuntime, exec: ToolRunContext): Parameters<typeof withLlmScope>[0];
/**
 * Run one ingest with the calling agent's model route bound, and report the
 * tokens it consumed.
 */
export declare function runIngest(runtime: KnowledgeBaseRuntime, exec: ToolRunContext, filePath: string, options?: {
    force?: boolean;
}): Promise<{
    result: IngestResult;
    inputTokens: number;
    outputTokens: number;
}>;
/** Human-readable byte size. */
export declare function formatBytes(bytes: number): string;
/** One passage as the model sees it, with a citable source line. */
export declare function renderPassage(passage: Passage, rank: number): string;
/**
 * A citation locator for a passage: the node id, which is the address the
 * knowledge base stores and `docindex_get_document` accepts. This is what makes
 * a hit actionable.
 */
export declare function passageLocator(passage: Passage): string;
//# sourceMappingURL=shared.d.ts.map