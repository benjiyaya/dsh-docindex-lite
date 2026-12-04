/**
 * Shared tool helpers: path resolution, ingest execution, and result rendering.
 *
 * @module plugin/tools/shared
 */

import { isAbsolute, resolve } from "node:path";
import { stat } from "node:fs/promises";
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
export function resolveUserPath(path: string, exec: ToolRunContext): string {
  if (isAbsolute(path)) return path;
  const cwd = exec.agent?.session.header.cwd;
  return cwd !== undefined ? resolve(cwd, path) : resolve(path);
}

/** Assert a path exists and is a regular file, with a message worth reading. */
export async function requireFile(path: string): Promise<number> {
  const info = await stat(path).catch(() => undefined);
  if (info === undefined) {
    throw new Error(`no such file: ${path}`);
  }
  if (!info.isFile()) {
    throw new Error(`not a file: ${path}`);
  }
  return info.size;
}

/** The model route + cancellation for the current tool call. */
export function scopeFor(
  runtime: KnowledgeBaseRuntime,
  exec: ToolRunContext,
): Parameters<typeof withLlmScope>[0] {
  const routed = exec.agent?.session.requestHeader()?.config;
  const route = runtime.resolveRoute({
    provider: routed?.provider ?? exec.agent?.options.provider,
    model: routed?.model ?? exec.agent?.options.model,
  });
  const sessionId = exec.agent?.session.id;
  return {
    provider: route.provider,
    model: route.model,
    ...(sessionId !== undefined ? { sessionId } : {}),
    signal: exec.signal,
  };
}

/**
 * Run one ingest with the calling agent's model route bound, and report the
 * tokens it consumed.
 */
export async function runIngest(
  runtime: KnowledgeBaseRuntime,
  exec: ToolRunContext,
  filePath: string,
  options: { force?: boolean } = {},
): Promise<{ result: IngestResult; inputTokens: number; outputTokens: number }> {
  const index = await runtime.index();
  runtime.llm.resetUsage();
  // Bookkeeping for the knowledge-base page: an ingest an agent started is the
  // same work as one the page started, and the table should say so honestly.
  const attempt = runtime.activity.start({ path: filePath, via: "agent" });
  try {
    const result = await withLlmScope(scopeFor(runtime, exec), () =>
      index.ingestDocument(filePath, { ...options, signal: exec.signal }),
    );
    if (result.status === "error") {
      runtime.activity.fail(attempt.id, result.error_message ?? "ingest failed");
    } else {
      runtime.activity.succeed(attempt.id, {
        doc_id: result.doc_id,
        node_count: result.node_count,
      });
    }
    const usage = runtime.llm.usage();
    return {
      result,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    };
  } catch (error) {
    // A refused duplicate is recorded as a failed attempt — the page should show
    // that an ingest was asked for and did not happen — but the message that
    // reaches the caller is the refusal, not a generic error.
    runtime.activity.fail(attempt.id, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/** Human-readable byte size. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** One passage as the model sees it, with a citable source line. */
export function renderPassage(passage: Passage, rank: number): string {
  const lines: string[] = [];
  const where =
    passage.breadcrumbs.length > 0
      ? passage.breadcrumbs.join(" > ")
      : passage.title;
  lines.push(`### [${rank}] ${passage.doc_name ?? passage.doc_id} — ${where}`);

  const locator = passageLocator(passage);
  if (locator) lines.push(`_${locator}_`);
  lines.push("");
  lines.push(passage.text.trim() || "(no text)");

  if (passage.truncated) lines.push("", "_(passage truncated to fit budget)_");
  return lines.join("\n");
}

/**
 * A citation locator for a passage: the node id, which is the address the
 * knowledge base stores and `docindex_get_document` accepts. This is what makes
 * a hit actionable.
 */
export function passageLocator(passage: Passage): string {
  return `node ${passage.node_id}`;
}
