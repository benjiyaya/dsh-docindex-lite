/**
 * Ingestion tool: text documents only.
 *
 * One tool, not a family: this build carries a single ingest path, and a tool
 * per format would only add ways to pick the wrong one. The description says
 * plainly what is accepted and what an ingest costs.
 *
 * @module plugin/tools/ingest
 */
import { type ToolDefinition } from "@deepseek-ai/dsh-tools";
import type { KnowledgeBaseRuntime } from "../runtime.js";
export declare function ingestDocumentTool(runtime: KnowledgeBaseRuntime): ToolDefinition;
//# sourceMappingURL=ingest.d.ts.map