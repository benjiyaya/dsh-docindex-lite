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
const level = process.env.LOG_LEVEL ?? "info";
export const logger = pino({ level }, pino.destination({ dest: 2, sync: true }));
/**
 * Create a child logger with a bound component name.
 *
 * @example
 * const log = createLogger("docindex-bridge");
 * log.info({ docId: "di_doc_..." }, "Ingest complete");
 */
export function createLogger(component) {
    return logger.child({ component });
}
//# sourceMappingURL=logger.js.map