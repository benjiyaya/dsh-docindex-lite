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
import type { Context } from "@deepseek-ai/cordis";
import type { KnowledgeBaseRuntime } from "./runtime.js";
import type { ReadModel } from "./read-model.js";
import type { ResolvedConfig } from "./config.js";
/** What the page may ask for. */
export type ApiOp = "overview" | "documents" | "document" | "sections" | "graph" | "search" | "ingest" | "upload" | "delete" | "health";
export interface ApiDeps {
    ctx: Context;
    runtime: KnowledgeBaseRuntime;
    config: ResolvedConfig;
    read: ReadModel;
}
/** The carrier endpoint both halves agree on. */
export declare const API_PATH = "docindex-lite";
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
export declare function mountDocIndexApi(deps: ApiDeps): () => void;
//# sourceMappingURL=api.d.ts.map