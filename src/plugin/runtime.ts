/**
 * Knowledge-base runtime: one lazily-opened database and DocIndex instance,
 * shared by every tool in the plugin.
 *
 * Opening is deferred until the first tool call rather than done at plugin load
 * for two reasons: a user who never touches the KB never pays for a database
 * file, and a failure (unwritable path, incompatible schema) surfaces as a
 * legible tool error instead of breaking profile boot.
 *
 * The instance is shared because it must be: DocIndex holds the BM25 index in
 * memory, so a fresh instance per call would re-read and re-tokenize the whole
 * corpus every time. Concurrent first calls are collapsed onto a single
 * in-flight open promise.
 *
 * @module plugin/runtime
 */

import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import { DOCINDEX_DB_DIRNAME, DOCINDEX_DB_FILENAME } from "../collections.js";
import { KbDatabase } from "../kb-database.js";
import { DocIndex } from "../docindex/bridge.js";
import type { DocIndexConfig } from "../docindex/config/docindex-config.js";
import { IngestLedger } from "./ledger.js";
import { DshLlmClient } from "./dsh-llm-client.js";
import type { ResolvedConfig } from "./config.js";
import { createLogger } from "../logger.js";

const log = createLogger("docindex-runtime");

export class KnowledgeBaseRuntime {
  private opening: Promise<{ kb: KbDatabase; index: DocIndex }> | undefined;
  private opened: { kb: KbDatabase; index: DocIndex } | undefined;
  readonly llm: DshLlmClient;
  /**
   * Who is ingesting right now, and what the last few attempts did. Tool calls
   * and the knowledge-base page both record here, which is what lets the page
   * show an honest elapsed timer for work an agent started.
   */
  readonly activity = new IngestLedger();
  /**
   * Outcome of mounting the page's `/api` route, set once by `mountDocIndexApi`.
   *
   * Reported by `docindex_status` and the page's own `health` call, because the
   * alternative is a page that says "no API" while the host log — which is where
   * this would normally be visible — goes to a terminal nobody can read from a
   * session. One field turns that into a question you can ask.
   */
  apiMount: { state: "registered" | "disabled" | "no-carrier" | "pending"; path?: string } = {
    state: "pending",
  };

  constructor(
    private readonly ctx: Context,
    private readonly config: ResolvedConfig,
  ) {
    this.llm = new DshLlmClient({
      ctx,
      ...(config.provider.length > 0 && config.model.length > 0
        ? { fallbackRoute: { provider: config.provider, model: config.model } }
        : {}),
      ...(config.inputPricePer1K > 0 || config.outputPricePer1K > 0
        ? {
            prices: {
              input: config.inputPricePer1K,
              output: config.outputPricePer1K,
            },
          }
        : {}),
      minOutputTokens: config.minOutputTokens,
    });
  }

  /** Absolute path of the knowledge-base file this runtime will use. */
  get databasePath(): string {
    return resolveDbPath(this.config.dbPath);
  }

  /** The KB namespace in use. */
  get namespace(): string {
    return this.config.namespace;
  }

  /** Whether the database has been opened in this process. */
  get isOpen(): boolean {
    return this.opened !== undefined;
  }

  /**
   * Get the shared DocIndex, opening the database and warming BM25 on first use.
   * Concurrent callers share one open.
   */
  async index(): Promise<DocIndex> {
    if (this.opened) return this.opened.index;
    this.opening ??= this.open();
    try {
      const ready = await this.opening;
      return ready.index;
    } catch (error) {
      // Let a later call retry rather than caching the failure forever.
      this.opening = undefined;
      throw error;
    }
  }

  /** The open database handle (opening it if needed). */
  async database(): Promise<KbDatabase> {
    if (this.opened) return this.opened.kb;
    if (this.opening === undefined) this.opening = this.open();
    try {
      const ready = await this.opening;
      return ready.kb;
    } catch (error) {
      this.opening = undefined;
      throw error;
    }
  }

  /** Close the database. Called on plugin disposal. */
  close(): void {
    this.opened?.kb.close();
    this.opened = undefined;
    this.opening = undefined;
  }

  /** Resolve the model route for a tool call, preferring an explicit override. */
  resolveRoute(routed: {
    provider?: string | undefined;
    model?: string | undefined;
  }): { provider: string; model: string } {
    const provider =
      this.config.provider.length > 0 ? this.config.provider : routed.provider;
    const model = this.config.model.length > 0 ? this.config.model : routed.model;
    if (provider === undefined || model === undefined) {
      throw new Error(
        "no model is routed for this session, and the plugin has no " +
          "provider/model configured — set them in the dsh-docindex-lite config",
      );
    }
    return { provider, model };
  }

  /** Resolve the configured route, or `undefined` — for callers that must ask politely. */
  resolveRouteSafe(): { provider: string; model: string } | undefined {
    try {
      return this.resolveRoute({});
    } catch {
      return undefined;
    }
  }

  private async open(): Promise<{ kb: KbDatabase; index: DocIndex }> {
    const path = this.databasePath;
    log.info({ path, namespace: this.config.namespace }, "Opening knowledge base");

    const kb = await KbDatabase.open({
      path,
      journalMode: this.config.journalMode,
    });

    const index = new DocIndex({
      kb,
      namespace: this.config.namespace,
      llm: this.llm,
      config: this.frameworkConfig(),
    });
    await index.warmStart();

    const ready = { kb, index };
    this.opened = ready;
    return ready;
  }

  /** Project the plugin config onto the framework's tuning knobs. */
  private frameworkConfig(): Partial<DocIndexConfig> {
    return {
      summaryTokenThreshold: this.config.summaryTokenThreshold,
      maxTokenNumEachNode: this.config.maxTokenNumEachNode,
      maxDocumentBytes: this.config.maxDocumentBytes,
      duplicateCheck: this.config.duplicateCheck,
      duplicateRefuseThreshold: this.config.duplicateRefuseThreshold,
      duplicateWarnThreshold: this.config.duplicateWarnThreshold,
      bm25FastTrackConfidence: this.config.bm25FastTrackConfidence,
      defaultTopK: this.config.defaultTopK,
      maxRetrieveSteps: this.config.maxRetrieveSteps,
      contextTokenBudget: this.config.contextTokenBudget,
    };
  }
}

/**
 * Resolve the configured database path.
 *
 * An empty setting means "the standard place": `<DSH_HOME>/docindex/`. The
 * knowledge base gets its own directory rather than sharing one, following the
 * convention DSH uses for NCL memory (`<DSH_HOME>/ncl/ncl-memory.db`). In
 * particular it deliberately avoids `<DSH_HOME>/storages/`, which is the managed
 * root of the KV storage service — a foreign database file there would sit inside
 * another service's territory.
 *
 * A relative path is taken as relative to DSH home rather than the process
 * working directory, which changes per session.
 */
export function resolveDbPath(configured: string): string {
  const home = dshHome();
  if (configured.length === 0) {
    return join(home, DOCINDEX_DB_DIRNAME, DOCINDEX_DB_FILENAME);
  }
  if (configured === ":memory:") return configured;
  return isAbsolute(configured) ? configured : resolve(home, configured);
}

/** The DSH home directory (`$DSH_HOME`, else `~/.dsh`). */
export function dshHome(): string {
  const fromEnv = process.env["DSH_HOME"];
  return fromEnv !== undefined && fromEnv.length > 0
    ? fromEnv
    : join(homedir(), ".dsh");
}
