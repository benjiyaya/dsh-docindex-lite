/**
 * Structured logging via pino, on stderr.
 *
 * stderr, not stdout: the host's stdio carriers — `dsh headless --json` and the
 * ACP server — use stdout as a protocol channel, so a JSON line written there
 * corrupts the stream. Log level configurable via LOG_LEVEL (default "info").
 *
 * No pretty transport: `pino-pretty` is not a dependency, and configuring it
 * made importing this module throw under NODE_ENV=development|test — which took
 * the whole plugin down before `apply` ran, because this is the first module
 * `index.js` reaches.
 */
import pino from "pino";
export declare const logger: pino.Logger<never, boolean>;
/**
 * Create a child logger with a bound component name.
 *
 * @example
 * const log = createLogger("docindex-bridge");
 * log.info({ docId: "di_doc_..." }, "Ingest complete");
 */
export declare function createLogger(component: string): pino.Logger;
//# sourceMappingURL=logger.d.ts.map