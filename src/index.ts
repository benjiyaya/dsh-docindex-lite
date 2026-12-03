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
import { Config, type ResolvedConfig } from "./plugin/config.js";
import { KnowledgeBaseRuntime } from "./plugin/runtime.js";
import { ReadModel } from "./plugin/read-model.js";
import { mountDocIndexApi } from "./plugin/api.js";
import { ingestDocumentTool } from "./plugin/tools/ingest.js";
import {
  deleteDocumentTool,
  getDocumentTool,
  listDocumentsTool,
  searchTool,
  statusTool,
} from "./plugin/tools/query.js";

export const name = "dsh-docindex-lite";

/**
 * `tools` is required; `llm` backs the model calls DocIndex makes.
 * `systemPrompt` is used to tell the agent the knowledge base exists, which is
 * the difference between tools that get used and tools that do not.
 */
export const inject = ["tools", "llm", "systemPrompt"];

export { Config };
export type { Config as DocIndexPluginConfig } from "./plugin/config.js";

/**
 * The slice of the host's `systemPrompt` service this plugin uses.
 *
 * Declared locally rather than taken from a package: the service belongs to the
 * host's agent layer, which is not one of this plugin's dependencies. Reaching it
 * through this narrow interface keeps a clean checkout compiling and lets a host
 * without the service load the tools anyway — the prompt section is a nicety, the
 * tools are the product.
 */
interface SystemPromptSection {
  name: string;
  order?: number;
  text: string;
}
interface SystemPromptFace {
  section(entry: SystemPromptSection): void;
}

export function apply(ctx: Context, config: Config): void {
  // schemastery has already applied every default.
  const resolved = config as ResolvedConfig;
  const runtime = new KnowledgeBaseRuntime(ctx, resolved);

  // Close the database when the plugin's fiber is disposed (reload, profile
  // teardown). An effect body returns the disposer cordis will run.
  ctx.effect(() => () => {
    runtime.close();
  }, "dsh-docindex-lite:close-knowledge-base");

  // The knowledge-base page reads through one /api route. Registration is
  // skipped rather than fatal when the profile has no web carrier (a CLI or
  // headless launch): the tools below are the product either way.
  if (resolved.enableUi) {
    const read = new ReadModel(() => runtime.database().then((kb) => kb.db), {
      databasePath: runtime.databasePath,
      namespace: resolved.namespace,
      maxGraphDepth: 6,
      maxGraphNodes: resolved.graphMaxNodes,
      maxSimilarityEdges: 160,
      minSimilarity: 0.08,
      nearDuplicateThreshold: resolved.duplicateWarnThreshold,
    });
    ctx.effect(
      () => mountDocIndexApi({ ctx, runtime, config: resolved, read }),
      "dsh-docindex-lite:page-api",
    );
  }

  const systemPrompt = (ctx as Context & { systemPrompt?: SystemPromptFace }).systemPrompt;
  systemPrompt?.section({
    name: "dsh-docindex-lite",
    order: 130,
    text: [
      "You have a persistent local knowledge base (DocIndex) that survives across sessions.",
      "Use `docindex_search` whenever the user asks about material they have previously",
      "given you, or refers to their documents, notes, or files — it returns passages with",
      "sources. Check `docindex_list_documents` when you are unsure whether something has",
      "been ingested. Add new material with `docindex_ingest_document` (pdf/md/txt/docx).",
      "Ingesting is durable and re-ingesting the same path updates that document in place,",
      "so it is safe to re-run. It is text only: images, audio and video are not accepted.",
    ].join(" "),
  });

  for (const tool of [
    ingestDocumentTool(runtime),
    searchTool(runtime),
    listDocumentsTool(runtime),
    getDocumentTool(runtime),
    deleteDocumentTool(runtime),
    statusTool(runtime),
  ]) {
    ctx.tools.register(tool);
  }
}

// ── Library surface ────────────────────────────────────────────────────────
// The framework is usable outside DSH too (see README): open a database, build a
// DocIndex with any OpenAI-compatible endpoint, ingest, retrieve.

export { KbDatabase, DOCINDEX_SCHEMA_VERSION } from "./kb-database.js";
export type { KbOpenOptions, JournalMode } from "./kb-database.js";
export { TABLES, DOCINDEX_DB_FILENAME, DOCINDEX_DB_DIRNAME } from "./collections.js";
export { KnowledgeBaseRuntime, resolveDbPath, dshHome } from "./plugin/runtime.js";
export { DshLlmClient, withLlmScope } from "./plugin/dsh-llm-client.js";
export type { LlmScope } from "./plugin/dsh-llm-client.js";
export * from "./docindex/index.js";
