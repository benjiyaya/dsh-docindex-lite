/**
 * dsh-docindex-lite — a local, vectorless RAG knowledge base for DeepSeek
 * Harness, text documents only.
 *
 * Wraps the DocIndex framework as a DSH plugin: six tools that let an agent put
 * documents into a knowledge base and query it back out as citable passages.
 *
 * Three design choices define the plugin:
 *
 *   - **No vectors.** Retrieval is BM25 for the easy majority of queries, and an
 *     LLM-guided walk of each document's section tree when BM25 is not decisive.
 *     There is no embedding model to run, no index to rebuild, and no similarity
 *     threshold to tune — and results arrive with real structural provenance
 *     (document → section → passage) instead of an opaque chunk id.
 *
 *   - **No services.** The knowledge base is a single SQLite file managed with
 *     Node's built-in `node:sqlite`. Nothing to install, nothing to keep running.
 *
 *   - **No vision, by design.** This build ingests text only — PDF (with a text
 *     layer), Markdown, plain text, Word. There is no OCR, no ffmpeg, and no
 *     image or audio dependency, which is what makes it safe on a machine whose
 *     model (or hardware) cannot do vision at all.
 *
 * @module dsh-docindex-lite
 */
import type { Context } from "@deepseek-ai/cordis";
import { Config } from "./plugin/config.js";
export declare const name = "dsh-docindex-lite";
/**
 * `tools` is required; `llm` backs the model calls DocIndex makes.
 * `systemPrompt` is used to tell the agent the knowledge base exists, which is
 * the difference between tools that get used and tools that do not.
 */
export declare const inject: string[];
export { Config };
export type { Config as DocIndexPluginConfig } from "./plugin/config.js";
export declare function apply(ctx: Context, config: Config): void;
export { KbDatabase, DOCINDEX_SCHEMA_VERSION } from "./kb-database.js";
export type { KbOpenOptions, JournalMode } from "./kb-database.js";
export { TABLES, DOCINDEX_DB_FILENAME, DOCINDEX_DB_DIRNAME } from "./collections.js";
export { KnowledgeBaseRuntime, resolveDbPath, dshHome } from "./plugin/runtime.js";
export { DshLlmClient, withLlmScope } from "./plugin/dsh-llm-client.js";
export type { LlmScope } from "./plugin/dsh-llm-client.js";
export * from "./docindex/index.js";
//# sourceMappingURL=index.d.ts.map