/**
 * DocIndex — public API.
 *
 * Everything below is the supported surface; internals (parsers, pipeline
 * stages, storage) are exported for testing and host integration but application
 * code should prefer {@link DocIndex}.
 *
 * Usage:
 *   import { KbDatabase, DocIndex, OpenAICompatibleLLMClient } from "dsh-docindex-lite";
 *
 *   const kb = await KbDatabase.open({ path: "./docindex_kb.sqlite" });
 *   const di = new DocIndex({
 *     kb,
 *     namespace: "default",
 *     llm: new OpenAICompatibleLLMClient({ apiKey, baseUrl, model }),
 *   });
 *   await di.warmStart();
 *   await di.ingestDocument("/path/to/file.pdf");
 *   const { passages } = await di.retrieve("what is the warranty period?");
 *
 * @module docindex
 */

export { DocIndex } from "./bridge.js";
export type { DocIndexOptions, IngestResult } from "./bridge.js";

export { DocIndexAdapter, inferType } from "./storage/docindex-adapter.js";
export type {
  DocIndexStoreMeta,
  DocIndexStoreResult,
  ResolvedNode,
} from "./storage/docindex-adapter.js";

export { BM25Cache } from "./storage/bm25-cache.js";
export type { BM25NodeRecord } from "./storage/bm25-cache.js";

export { ReasoningRetriever } from "./retrieve/reasoning-retriever.js";
export type { RetrieveOptions } from "./retrieve/reasoning-retriever.js";
export type {
  RetrieveResult,
  Passage,
  RankedNode,
} from "./retrieve/context-assembler.js";

export { BM25Index } from "./retrieve/bm25-index.js";

export { loadDocIndexConfig, docIndexConfigSchema } from "./config/docindex-config.js";
export type { DocIndexConfig } from "./config/docindex-config.js";

// The LLM seam: an interface plus the default OpenAI-compatible implementation.
// Hosts with their own model access implement `DocIndexLLMClient` instead.
export { OpenAICompatibleLLMClient } from "./config/llm-client.js";
export type {
  DocIndexLLMClient,
  CompletionOptions,
  CompletionResult,
} from "./config/llm-client.js";

// Parser surface — text formats only.
export { parseMarkdownContent } from "./ingest/parsers/markdown-parser.js";
export type { ParserOutput, ParserBase, TextBlock } from "./ingest/parser-registry.js";

// Re-export the types consumers will reference.
export type {
  DocNode,
  DocIndexDocType,
  DocIndexStatus,
  DocIndexDocDocument,
  DocIndexTreeDocument,
  DocIndexBM25Document,
} from "../types.js";
