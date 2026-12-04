/**
 * The DocIndex page's Host-side API.
 *
 * One authenticated route on the shared `/api` carrier, answering a small set of
 * named operations with plain JSON. That transport is deliberate:
 *
 *   - The browser already speaks it, so the page works wherever the GUI does,
 *     including a Desktop shell that carries `/api` over IPC instead of HTTP.
 *   - Trust and authentication are applied by the carrier before the handler
 *     runs, so this file holds no policy of its own and opens no new port.
 *   - A Typert `@Remote` namespace needs build-time codegen plus a mount by the
 *     composition owner, which a third-party bundle cannot do for itself.
 *
 * Every operation is read-only except `ingest`, `upload`, and `delete`. Those
 * three do real work — they spend model tokens and touch the filesystem — so they
 * are gated on a resolvable model route and on the same extension rules the agent
 * tools apply.
 *
 * @module plugin/api
 */

import { extname } from "node:path";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { Context } from "@deepseek-ai/cordis";
import type { KnowledgeBaseRuntime } from "./runtime.js";
import type { ReadModel } from "./read-model.js";
import type { ResolvedConfig } from "./config.js";
import { withLlmScope } from "./dsh-llm-client.js";
import { DuplicateDocumentError } from "../docindex/duplicate.js";
import { createLogger } from "../logger.js";

const log = createLogger("docindex-api");

/** Extensions the document path accepts, mirroring `docindex_ingest_document`. */
const DOCUMENT_EXTENSIONS = [".pdf", ".md", ".markdown", ".txt", ".docx"] as const;
/** Everything the page may hand to the pipeline, for its file input. */
const ACCEPT = [...DOCUMENT_EXTENSIONS];

/** What the page may ask for. */
export type ApiOp =
  | "overview"
  | "documents"
  | "document"
  | "sections"
  | "graph"
  | "search"
  | "ingest"
  | "upload"
  | "delete"
  | "health";

type ApiErrorCode =
  | "duplicate"
  | "bad-request"
  | "not-found"
  | "too-large"
  | "unsupported"
  | "no-model"
  | "busy"
  | "internal";

/** An expected refusal: it becomes a coded `{ok:false}` result, not a 500. */
class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    /** Machine-readable context the page acts on, such as a duplicate's id. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The piece of `ctx.connection` this file uses, declared locally. */
interface ConnectionFetchRoute {
  readonly path: string;
  readonly methods: readonly string[];
  readonly requestBody: "buffered" | "streaming";
  readonly fetch: (request: Request) => Promise<Response>;
}
interface ConnectionFace {
  register(route: ConnectionFetchRoute): () => Promise<void>;
}
/** The piece of `agentDefaultModel` this file uses; absent in a bare profile. */
interface DefaultModelFace {
  currentSelection(): { provider?: string; model?: string } | undefined;
}

export interface ApiDeps {
  ctx: Context;
  runtime: KnowledgeBaseRuntime;
  config: ResolvedConfig;
  read: ReadModel;
}

/** The carrier endpoint both halves agree on. */
export const API_PATH = "docindex-lite";

/**
 * Mount the page's route on one plugin fiber, waiting briefly for the carrier.
 *
 * `connection` cannot go in this plugin's `inject`: a required-but-absent service
 * leaves a cordis fiber `PENDING` forever, and a headless or ACP profile has no
 * web carrier at all — so declaring the dependency would take the agent tools
 * down with it. The alternative is to wait for it without blocking anything,
 * which is what this does: try now, retry on a short bounded schedule, and give
 * up loudly. Boot resolves every fiber within milliseconds, so the cap only ever
 * bites on a profile that genuinely has no carrier.
 *
 * @returns a disposer that cancels any pending retry and unregisters the route.
 */
export function mountDocIndexApi(deps: ApiDeps): () => void {
  let dispose: (() => Promise<void>) | undefined;
  let attempts = 0;
  let timer: NodeJS.Timeout | undefined;
  let settled = false;

  const tryRegister = () => {
    if (settled) return true;
    const carrier = (deps.ctx.get("connection") as
      | { fetch?: { register?: (route: ConnectionFetchRoute) => () => Promise<void> } }
      | undefined)?.fetch;
    if (typeof carrier?.register !== "function") return false;
    dispose = registerDocIndexApi(deps, carrier.register.bind(carrier));
    settled = true;
    return true;
  };

  if (tryRegister()) {
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      void dispose?.();
    };
  }

  const retry = () => {
    timer = undefined;
    if (settled) return;
    attempts += 1;
    if (tryRegister() || attempts >= MOUNT_ATTEMPTS) {
      if (!settled) {
        deps.runtime.apiMount = { state: "no-carrier" };
        log.warn(
          `no /api carrier after ${MOUNT_ATTEMPTS} attempts: the knowledge-base ` +
            `page will report that it has no API. The agent tools are unaffected.`,
        );
      }
      return;
    }
    timer = setTimeout(retry, MOUNT_RETRY_MS);
  };
  timer = setTimeout(retry, MOUNT_RETRY_MS);

  return () => {
    if (timer !== undefined) clearTimeout(timer);
    void dispose?.();
  };
}

const MOUNT_ATTEMPTS = 40;
const MOUNT_RETRY_MS = 50;

/** Register the page's route once, given a carrier's own `register`. */
function registerDocIndexApi(
  deps: ApiDeps,
  register: (route: ConnectionFetchRoute) => () => Promise<void>,
): (() => Promise<void>) | undefined {
  if (deps.config.enableUi !== true) {
    deps.runtime.apiMount = { state: "disabled" };
    log.info("enableUi is false: the DocIndex page has no API to call");
    return undefined;
  }

  // Fixed, and the browser half hard-codes it: a page that had to discover its
  // own endpoint would be a page that can silently talk to nothing.
  const path = `/api/${API_PATH}`;
  const dispose = register({
    path,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: async (request) => handle(request, deps),
  });
  deps.runtime.apiMount = { state: "registered", path };
  log.info({ path }, "DocIndex page API registered");
  return dispose;
}

/** Decode one call, run it, and frame the answer in the carrier's envelope. */
async function handle(request: Request, deps: ApiDeps): Promise<Response> {
  let rpcId = "direct";
  let op: string | undefined;
  let args: Record<string, unknown> = {};

  try {
    if (request.method !== "POST") {
      return reply(rpcId, fail("bad-request", "The DocIndex API is POST-only."));
    }
    const type = request.headers.get("content-type") ?? "";
    if (type.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
      return reply(rpcId, fail("bad-request", "Content type must be application/json."));
    }

    const body = (await request.json().catch(() => undefined)) as unknown;
    if (!isRecord(body)) {
      return reply(rpcId, fail("bad-request", "Request body must be a JSON object."));
    }

    if (typeof body["type"] === "string" && isRecord(body["payload"])) {
      // The carrier's envelope: {type,rpcId,method,payload:{method,payload}}.
      rpcId = typeof body["rpcId"] === "string" ? body["rpcId"] : rpcId;
      const inner = body["payload"] as Record<string, unknown>;
      op = typeof inner["method"] === "string" ? inner["method"] : undefined;
      args = isRecord(inner["payload"]) ? inner["payload"] : {};
    } else if (typeof body["op"] === "string") {
      // A direct call, for curl and for tests.
      op = body["op"];
      args = isRecord(body["args"]) ? body["args"] : body;
    }

    if (op === undefined) return reply(rpcId, fail("bad-request", "Missing operation."));
    const value = await dispatch(op as ApiOp, args, deps, request.signal);
    return reply(rpcId, { ok: true, value });
  } catch (error) {
    if (error instanceof ApiError) {
      return reply(rpcId, fail(error.code, error.message, error.details));
    }
    const message = error instanceof Error ? error.message : String(error);
    log.error({ op, err: message }, "DocIndex page API failed");
    return reply(rpcId, fail("internal", message));
  }
}

async function dispatch(
  op: ApiOp,
  args: Record<string, unknown>,
  deps: ApiDeps,
  signal?: AbortSignal,
): Promise<unknown> {
  switch (op) {
    case "health":
      return health(deps);

    case "overview":
      return overview(deps);

    case "documents":
      if (!(await isPresent(deps))) return { documents: [] };
      return {
        documents: await deps.read.documents(documentFilter(args), deps.runtime.activity.active()),
      };

    case "document": {
      const docId = requireString(args.doc_id, "doc_id");
      const doc = await deps.read.row(docId);
      if (doc === undefined) throw new ApiError("not-found", `No document "${docId}".`);
      return { doc };
    }

    case "sections": {
      const docId = requireString(args.doc_id, "doc_id");
      const depth = numberArg(args.depth, 99, 1, 12);
      return { sections: await deps.read.sections(docId, depth) };
    }

    case "graph": {
      if (!(await isPresent(deps))) return emptyGraph(deps);
      return await deps.read.graph({
        depth: numberArg(args.depth, 2, 1, 6),
        maxNodes: numberArg(args.max_nodes, 400, 10, deps.config.graphMaxNodes),
        ...(typeof args.doc_id === "string" && args.doc_id.length > 0
          ? { docId: args.doc_id }
          : {}),
        includeSimilarity: args.similarity !== false && args.similarity !== "false",
      });
    }

    case "search":
      return search(requireString(args.query, "query"), args, deps, signal);

    case "ingest":
      return ingest(args, deps, signal);

    case "upload":
      return upload(args, deps, signal);

    case "delete":
      return remove(args, deps);

    default:
      throw new ApiError("bad-request", `Unknown DocIndex operation "${String(op)}".`);
  }
}

// ── Reads ──────────────────────────────────────────────────────────────────

async function overview(deps: ApiDeps): Promise<unknown> {
  const route = routeState(deps);
  if (!(await isPresent(deps))) {
    return {
      exists: false,
      documents: [],
      stats: emptyStats(deps),
      activity: deps.runtime.activity.recent(12),
      ...route,
    };
  }
  const { stats, documents } = await deps.read.overview(deps.runtime.activity.active());
  return {
    exists: true,
    documents,
    stats,
    activity: deps.runtime.activity.recent(12),
    ...route,
  };
}

async function health(deps: ApiDeps): Promise<unknown> {
  return {
    ok: true,
    api_version: 1,
    namespace: deps.runtime.namespace,
    database_path: deps.runtime.databasePath,
    database_exists: await isPresent(deps),
    api_path: `/api/${API_PATH}`,
    api_mount: deps.runtime.apiMount,
    max_upload_bytes: deps.config.maxUploadBytes,
    accepts: [...ACCEPT],
    ...routeState(deps),
  };
}

function emptyStats(deps: ApiDeps): Record<string, unknown> {
  return {
    database_path: deps.runtime.databasePath,
    database_bytes: 0,
    namespace: deps.runtime.namespace,
    documents: 0,
    indexed: 0,
    indexing: 0,
    errors: 0,
    nodes: 0,
    stored_bytes: 0,
    source_bytes: 0,
    total_cost: 0,
    by_type: [],
  };
}

function emptyGraph(deps: ApiDeps): unknown {
  return {
    nodes: [],
    edges: [],
    meta: {
      namespace: deps.runtime.namespace,
      document_count: 0,
      section_count: 0,
      section_total: 0,
      depth: 2,
      truncated: false,
      similarity_pairs: 0,
      generated_at: new Date().toISOString(),
    },
  };
}

/**
 * The model route a page-initiated call uses.
 *
 * Order matters: an explicit plugin config wins, because that is the user
 * pinning ingestion to a model they chose; otherwise the session-less caller
 * takes the profile's default selection, which is what "the model I am using"
 * means when no agent is asking.
 */
function resolveRoute(deps: ApiDeps): { provider: string; model: string } | undefined {
  if (deps.config.provider.length > 0 && deps.config.model.length > 0) {
    return { provider: deps.config.provider, model: deps.config.model };
  }
  const defaults = deps.ctx.get("agentDefaultModel") as DefaultModelFace | undefined;
  const selection = defaults?.currentSelection?.();
  if (
    selection !== undefined &&
    typeof selection.provider === "string" &&
    selection.provider.length > 0 &&
    typeof selection.model === "string" &&
    selection.model.length > 0
  ) {
    return { provider: selection.provider, model: selection.model };
  }
  return deps.runtime.resolveRouteSafe();
}

function routeState(deps: ApiDeps): Record<string, unknown> {
  const route = resolveRoute(deps);
  return route === undefined
    ? {
        route_error:
          "No model route resolved for page actions, so ingestion and reasoning " +
          "search are unavailable from here. Set provider and model in the " +
          "dsh-docindex-lite config, or pick a default model in Settings.",
      }
    : { route };
}

/**
 * Search from the page: the same retrieve call `docindex_search` makes, so a
 * BM25-decisive query costs no tokens and an ambiguous one walks the trees.
 */
async function search(
  query: string,
  args: Record<string, unknown>,
  deps: ApiDeps,
  signal?: AbortSignal,
): Promise<unknown> {
  const route = requireRoute(deps);
  const index = await deps.runtime.index();
  const result = await withLlmScope(
    { provider: route.provider, model: route.model, ...(signal !== undefined ? { signal } : {}) },
    () =>
      index.retrieve(query, {
        topK: numberArg(args.top_k, 5, 1, 20),
        ...(Array.isArray(args.doc_ids) ? { docIds: args.doc_ids as string[] } : {}),
      }),
  );
  return {
    query,
    passage_count: result.passages.length,
    dropped: result.dropped,
    token_count: result.token_count,
    passages: result.passages.map((p) => ({
      doc_id: p.doc_id,
      doc_name: p.doc_name ?? p.doc_id,
      node_id: p.node_id,
      title: p.title,
      breadcrumbs: p.breadcrumbs,
      text: p.text,
      truncated: p.truncated,
    })),
  };
}

// ── Writes ─────────────────────────────────────────────────────────────────

async function ingest(
  args: Record<string, unknown>,
  deps: ApiDeps,
  signal?: AbortSignal,
): Promise<unknown> {
  const path = await ensureReadable(String(args.path));
  assertAllowed(path);
  if (deps.runtime.activity.running(path) !== undefined) {
    throw new ApiError("busy", `An ingest of "${baseName(path)}" is already running.`);
  }
  return runIngest(path, deps, "path", args.force === true, signal);
}

/**
 * Ingest a file the page picked in the browser.
 *
 * Bytes arrive base64 inside the JSON envelope — a third larger than the file, on
 * a carrier whose buffered body limit is 300 MB by default, which is the cheaper
 * trade against needing a second transport for one operation. A user with a very
 * large file is better served by `ingest` with a path, which reads from disk and
 * costs nothing on the wire; the page says so.
 *
 * The bytes are then staged under the knowledge base's own directory, because
 * every parser downstream is path-based — a PDF needs random access to the whole
 * file — so staging lets an upload reuse the whole pipeline instead of a parallel
 * implementation of it. The staged name keeps the original stem and gains a short
 * suffix, so two uploads of one file are two documents rather than one silently
 * replacing the other.
 */
async function upload(
  args: Record<string, unknown>,
  deps: ApiDeps,
  signal?: AbortSignal,
): Promise<unknown> {
  const name = sanitizeName(String(args.name ?? "upload.bin"));
  assertAllowed(name);
  const encoded = typeof args.data === "string" ? args.data : "";
  if (encoded.length === 0) throw new ApiError("bad-request", `"${name}" arrived with no bytes.`);

  // Check the *encoded* length before decoding: base64 is 4/3 of the payload, so
  // decoding first meant a 200 MB body was materialised as a Buffer only to be
  // rejected afterwards.
  const declared = Math.floor((encoded.length * 3) / 4);
  if (declared > deps.config.maxUploadBytes) {
    throw new ApiError(
      "too-large",
      `"${name}" is about ${(declared / 1024 / 1024).toFixed(1)} MB, over the ` +
        `${(deps.config.maxUploadBytes / 1024 / 1024).toFixed(0)} MB limit ` +
        `(maxUploadBytes in the plugin config). Ingest it by path instead, or raise the limit.`,
    );
  }

  const bytes = Buffer.from(encoded, "base64");
  if (bytes.byteLength === 0) throw new ApiError("bad-request", `"${name}" decoded to nothing.`);
  if (bytes.byteLength > deps.config.maxUploadBytes) {
    throw new ApiError(
      "too-large",
      `"${name}" is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB, over the ` +
        `${(deps.config.maxUploadBytes / 1024 / 1024).toFixed(0)} MB limit ` +
        `(maxUploadBytes in the plugin config). Ingest it by path instead, or raise the limit.`,
    );
  }

  const dir = deps.config.uploadDir.length > 0 ? deps.config.uploadDir : uploadDir(deps);
  // Owner-only: these are the user's documents sitting in a directory that had
  // been created world-readable.
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const target = joinPath(dir, uniqueName(name));
  await writeFile(target, bytes, { mode: 0o600 });
  deps.read.forgetSource(target);
  try {
    return await runIngest(target, deps, "upload", args.force === true, signal);
  } catch (error) {
    // The staged copy exists to hold a source path for a document that was
    // created. If the ingest did not happen, it is litter.
    await unlink(target).catch(() => undefined);
    throw error;
  }
}

/** Shared ingest body for both entry points, with ledger bookkeeping. */
async function runIngest(
  path: string,
  deps: ApiDeps,
  origin: "path" | "upload",
  force = false,
  signal?: AbortSignal,
): Promise<unknown> {
  const route = requireRoute(deps);
  const attempt = deps.runtime.activity.start({ path, via: "page" });
  try {
    const index = await deps.runtime.index();
    const result = await withLlmScope({ provider: route.provider, model: route.model }, () =>
      index.ingestDocument(path, { force, ...(signal !== undefined ? { signal } : {}) }),
    );
    deps.read.invalidate(result.doc_id);
    if (result.status === "error") {
      deps.runtime.activity.fail(attempt.id, result.error_message ?? "ingest failed");
    } else {
      deps.runtime.activity.succeed(attempt.id, {
        doc_id: result.doc_id,
        node_count: result.node_count,
      });
    }
    const doc = await deps.read.row(result.doc_id);
    return {
      doc_id: result.doc_id,
      doc_name: result.doc_name,
      type: result.type,
      status: result.status,
      origin,
      path,
      node_count: result.node_count,
      ingest_cost: result.ingest_cost,
      ...(result.near_duplicate !== undefined ? { near_duplicate: result.near_duplicate } : {}),
      ...(result.verify_accuracy !== undefined
        ? { verify_accuracy: result.verify_accuracy }
        : {}),
      ...(result.error_message !== undefined ? { error_message: result.error_message } : {}),
      ...(doc !== undefined ? { doc } : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.runtime.activity.fail(attempt.id, message);
    deps.read.invalidate();
    // A refusal carries the match in `details`, because the page's only useful
    // response is a button that says "index it anyway" — and that button needs
    // the id of the document it was measured against. Folding this into
    // "internal" would leave the user with a sentence and no way forward.
    if (error instanceof DuplicateDocumentError) {
      throw new ApiError("duplicate", message, {
        doc_id: error.match.doc_id,
        doc_name: error.match.doc_name,
        similarity: error.match.similarity,
      });
    }
    throw new ApiError("internal", message);
  }
}

async function remove(args: Record<string, unknown>, deps: ApiDeps): Promise<unknown> {
  const docId = requireString(args.doc_id, "doc_id");
  const index = await deps.runtime.index();
  const doc = await index.adapter.getDocument(docId);
  if (doc === null) throw new ApiError("not-found", `No document "${docId}".`);
  const deleted = await index.deleteDocument(docId);
  deps.read.invalidate(docId);
  if (doc.source_path !== undefined) {
    deps.read.forgetSource(doc.source_path);
    // A copy this page staged is ours to clean up. A file the user indexed by
    // path is theirs: deleting the document must never delete their original.
    await removeStagedCopy(doc.source_path, deps);
  }
  return { doc_id: docId, deleted, doc_name: doc.doc_name };
}

/** Delete a file only if it sits inside the uploads directory this page owns. */
async function removeStagedCopy(sourcePath: string, deps: ApiDeps): Promise<void> {
  const dir = deps.config.uploadDir.length > 0 ? deps.config.uploadDir : uploadDir(deps);
  if (!isInside(dir, sourcePath)) return;
  await unlink(sourcePath).catch(() => undefined);
  deps.read.forgetSource(sourcePath);
}

// ── Guards ─────────────────────────────────────────────────────────────────

function requireRoute(deps: ApiDeps): { provider: string; model: string } {
  const route = resolveRoute(deps);
  if (route === undefined) {
    throw new ApiError(
      "no-model",
      "This action needs a model route. Set provider and model in the " +
        "dsh-docindex-lite plugin config, or choose a default model in Settings.",
    );
  }
  return route;
}

/**
 * Check a path the page named.
 *
 * Existence and file-ness are checked; location is not. That is the same rule the
 * agent tools apply, and it is the point of the plugin — a knowledge base you
 * cannot point at your own documents is not worth opening. The exposure to weigh
 * is therefore the carrier's, not this handler's: `/api` answers only to peers the
 * web server has already admitted, so whoever can reach this route can already
 * run tools that read these files.
 */
async function ensureReadable(raw: unknown): Promise<string> {
  const path = typeof raw === "string" ? raw.trim() : "";
  if (path.length === 0) throw new ApiError("bad-request", '"path" is required.');
  if (path.includes("\0")) throw new ApiError("bad-request", "Malformed path.");
  const info = await stat(path).catch(() => undefined);
  if (info === undefined) throw new ApiError("not-found", `No such file: ${path}`);
  if (!info.isFile()) throw new ApiError("bad-request", `Not a file: ${path}`);
  return path;
}

/** Reject an extension no parser here would accept, with the real list. */
function assertAllowed(path: string): void {
  const ext = extname(path).toLowerCase();
  if ((ACCEPT as readonly string[]).includes(ext)) return;
  throw new ApiError(
    "unsupported",
    `"${ext || "(no extension)"}" has no DocIndex parser. The page accepts ` +
      `${ACCEPT.join(", ")}.`,
  );
}

function documentFilter(args: Record<string, unknown>): {
  status?: string;
  query?: string;
  type?: string;
} {
  return {
    ...(typeof args.status === "string" ? { status: args.status } : {}),
    ...(typeof args.query === "string" ? { query: args.query } : {}),
    ...(typeof args.type === "string" ? { type: args.type } : {}),
  };
}

/** The uploads directory, beside the database file. */
function uploadDir(deps: ApiDeps): string {
  const dbPath = deps.runtime.databasePath;
  const cut = Math.max(dbPath.lastIndexOf("/"), dbPath.lastIndexOf("\\"));
  return cut > 0 ? joinPath(dbPath.slice(0, cut), "uploads") : "uploads";
}

function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[/\\]+$/u, "")}/${name}`;
}

/**
 * Whether `child` is one of `dir`'s files.
 *
 * Compared on resolved, forward-slash paths, case-folded where the filesystem is
 * (Windows, macOS): a staged file lives under the directory this page created,
 * and nothing outside it may be unlinked by a page action.
 */
function isInside(dir: string, child: string): boolean {
  const fold = process.platform === "win32" || process.platform === "darwin";
  const normal = (p: string): string => {
    const slashed = p.replace(/\\/gu, "/").replace(/\/+$/u, "");
    return fold ? slashed.toLowerCase() : slashed;
  };
  const base = normal(dir);
  const target = normal(child);
  return target.startsWith(`${base}/`);
}

function uniqueName(name: string): string {
  const ext = extname(name);
  const stem = ext.length > 0 ? name.slice(0, -ext.length) : name;
  const stamp = randomUUID().replace(/-/gu, "").slice(0, 8).toUpperCase();
  return `${stem}-${stamp}${ext}`;
}

/** Strip separators and control characters from a browser-supplied filename. */
function sanitizeName(name: string): string {
  const base = name.replace(/\\/gu, "/").split("/").pop() ?? "upload";
  const clean = base.replace(/[^\p{L}\p{N}._\- ()]/gu, "_").trim();
  return clean.length === 0 ? "upload" : clean.slice(0, 160);
}

function baseName(path: string): string {
  return path.replace(/\\/gu, "/").split("/").pop() ?? path;
}

/** True once the database file exists, without opening it just to look. */
async function isPresent(deps: ApiDeps): Promise<boolean> {
  if (deps.runtime.isOpen) return true;
  const path = deps.runtime.databasePath;
  if (path === ":memory:") return false;
  return (await stat(path).catch(() => undefined))?.isFile() === true;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError("bad-request", `"${field}" is required.`);
  }
  return value;
}

function numberArg(value: unknown, fallback: number, low: number, high: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(high, Math.max(low, Math.round(parsed)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: ApiErrorCode, message: string, details: Record<string, unknown> = {}): {
  ok: false;
  error: { code: string; message: string; details: Record<string, unknown> };
} {
  return { ok: false, error: { code: `docindex/${code}`, message, details } };
}

function reply(rpcId: string, result: unknown): Response {
  return new Response(JSON.stringify({ type: "server-response", rpcId, result }), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
