/**
 * Structured logging via pino.
 *
 * Production: JSON output (parseable by log aggregators).
 * Development: Pretty-printed output.
 * Log level configurable via LOG_LEVEL env var (default: "info").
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