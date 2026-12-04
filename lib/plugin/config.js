/**
 * Plugin configuration.
 *
 * Declared with schemastery so DSH validates the `config:` block on the plugin
 * row and fills defaults before {@link apply} sees it. Every field has a working
 * default: installing the plugin and restarting is enough to get a usable
 * knowledge base, with no keys, services, or paths to set up.
 *
 * @module plugin/config
 */
import z from "@deepseek-ai/schemastery";
export const Config = z.object({
    dbPath: z.string().default(""),
    namespace: z.string().default("default"),
    journalMode: z
        .union([
        z.const("wal"),
        z.const("delete"),
        z.const("truncate"),
        z.const("persist"),
    ])
        .default("wal"),
    summaryTokenThreshold: z.number().default(500),
    maxTokenNumEachNode: z.number().default(20000),
    maxDocumentBytes: z.number().default(64 * 1024 * 1024),
    bm25FastTrackConfidence: z.number().default(0.8),
    defaultTopK: z.number().default(5),
    maxRetrieveSteps: z.number().default(6),
    contextTokenBudget: z.number().default(8000),
    provider: z.string().default(""),
    model: z.string().default(""),
    inputPricePer1K: z.number().default(0),
    outputPricePer1K: z.number().default(0),
    minOutputTokens: z.number().default(2048),
    duplicateCheck: z.boolean().default(true),
    duplicateRefuseThreshold: z.number().default(0.85),
    duplicateWarnThreshold: z.number().default(0.7),
    enableUi: z.boolean().default(true),
    maxUploadBytes: z.number().default(32 * 1024 * 1024),
    uploadDir: z.string().default(""),
    graphMaxNodes: z.number().default(900),
});
//# sourceMappingURL=config.js.map