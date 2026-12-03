/**
 * Retrieval and management tools.
 *
 * `docindex_search` is the one the model reaches for: it returns finished,
 * citable passages rather than a list of hits to go fetch. The rest exist so an
 * agent can reason about the knowledge base itself — see what is in it, read a
 * specific document's outline, or remove something.
 *
 * @module plugin/tools/query
 */
import { type ToolDefinition } from "@deepseek-ai/dsh-tools";
import type { KnowledgeBaseRuntime } from "../runtime.js";
import { renderPassage } from "./shared.js";
export declare function searchTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
export declare function listDocumentsTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
export declare function getDocumentTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
export declare function deleteDocumentTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
export declare function statusTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
export { renderPassage };
//# sourceMappingURL=query.d.ts.map