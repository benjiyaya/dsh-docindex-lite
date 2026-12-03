/**
 * Structured logging via pino.
 *
 * Production: JSON output (parseable by log aggregators).
 * Development: Pretty-printed output.
 * Log level configurable via LOG_LEVEL env var (default: "info").
 */
import pino from "pino";
const level = process.env.LOG_LEVEL ?? "info";
const isDev = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
export const logger = pino({
    level,
    transport: isDev
        ? {
            target: "pino-pretty",
            options: {
                colorize: true,
                translateTime: "SYS:HH:MM:ss",
                ignore: "pid,hostname",
            },
        }
        : undefined,
});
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