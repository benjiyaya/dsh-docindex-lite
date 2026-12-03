/**
 * Retrieval and management tools.
 *
 * `docindex_search` is the one the model reaches for: it returns finished,
 * citable passages rather than a list of hits to go fetch. The rest exist so an
 * agent can reason about the knowledge base itself — see what is in it, read a
 * specific document's outline, or remove something.
 *
 * @module plugin/tools/query
 */
import { defineTool } from "@deepseek-ai/dsh-tools";
import { withLlmScope } from "../dsh-llm-client.js";
import { renderPassage, scopeFor } from "./shared.js";
export function searchTool(runtime) {
    return defineTool({
        name: "docindex_search",
        description: [
            "Search the DocIndex knowledge base and get back ready-to-use passages with their",
            "sources — this is the retrieval (RAG) entry point.",
            "Ask it a real question in natural language, not keywords: it runs BM25 first and,",
            "when that is not decisive, walks the document trees with the model to find the right",
            "section. Results come from every text document in the base, so a hit may come",
            "from a PDF section, a Word file, or a note.",
            "Returns nothing if the knowledge base is empty — ingest something first.",
        ].join(" "),
        parameters: {
            query: {
                type: "string",
                required: true,
                description: "The question to answer from the knowledge base, in natural language.",
            },
            top_k: {
                type: "integer",
                description: "Maximum passages to return. Defaults to the configured value (5).",
            },
            doc_ids: {
                type: "array",
                items: { type: "string" },
                description: "Restrict the search to these doc_ids (from docindex_list_documents). Omit to search everything.",
            },
            token_budget: {
                type: "integer",
                description: "Soft token budget for the combined passages. Defaults to the configured value (8000).",
            },
        },
        output: {
            schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    query: { type: "string", required: true },
                    passage_count: { type: "integer", required: true },
                    dropped: { type: "integer", required: true },
                    token_count: { type: "integer", required: true },
                    passages: {
                        type: "array",
                        required: true,
                        items: {
                            type: "object",
                            additionalProperties: false,
                            properties: {
                                doc_id: { type: "string", required: true },
                                doc_name: { type: "string", required: true },
                                node_id: { type: "string", required: true },
                                title: { type: "string", required: true },
                                breadcrumbs: {
                                    type: "array",
                                    required: true,
                                    items: { type: "string" },
                                },
                                text: { type: "string", required: true },
                                truncated: { type: "boolean", required: true },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => {
                const v = value;
                if (v.passage_count === 0) {
                    return [
                        {
                            type: "text",
                            text: `No passages found for "${v.query}". The knowledge base may be ` +
                                `empty — use docindex_list_documents to check, and the ` +
                                `docindex_ingest_document tool to add material.`,
                        },
                    ];
                }
                const header = `Found ${v.passage_count} passage(s) for "${v.query}"${v.dropped > 0 ? ` (${v.dropped} more dropped for budget)` : ""}:`;
                const body = v.passages
                    .map((p, i) => {
                    const lines = [];
                    const where = p.breadcrumbs.length > 0 ? p.breadcrumbs.join(" > ") : p.title;
                    lines.push(`### [${i + 1}] ${p.doc_name} — ${where}`);
                    lines.push(`_${p.doc_id} · ${p.node_id}_`);
                    lines.push("", p.text.trim() || "(no text)");
                    if (p.truncated)
                        lines.push("", "_(truncated to fit budget)_");
                    return lines.join("\n");
                })
                    .join("\n\n");
                return [{ type: "text", text: `${header}\n\n${body}` }];
            },
        },
        presentCall: (args) => ({
            card: "generic",
            title: "docindex: search",
            kind: "search",
            rawInput: String(args.query),
        }),
        async execute(args, exec) {
            const index = await runtime.index();
            const query = String(args.query);
            const docIds = Array.isArray(args.doc_ids)
                ? args.doc_ids
                : undefined;
            const result = await withLlmScope(scopeFor(runtime, exec), () => index.retrieve(query, {
                ...(typeof args.top_k === "number" ? { topK: args.top_k } : {}),
                ...(docIds && docIds.length > 0 ? { docIds } : {}),
                ...(typeof args.token_budget === "number"
                    ? { tokenBudget: args.token_budget }
                    : {}),
            }));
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
        },
    });
}
export function listDocumentsTool(runtime) {
    return defineTool({
        name: "docindex_list_documents",
        description: [
            "List what is in the DocIndex knowledge base: doc_id, name, type, size and a",
            "one-line description of each document. Use it to see whether something has been",
            "ingested, or to get doc_ids for scoping a docindex_search.",
        ].join(" "),
        parameters: {},
        output: {
            schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    count: { type: "integer", required: true },
                    database_path: { type: "string", required: true },
                    namespace: { type: "string", required: true },
                    documents: {
                        type: "array",
                        required: true,
                        items: {
                            type: "object",
                            additionalProperties: false,
                            properties: {
                                doc_id: { type: "string", required: true },
                                doc_name: { type: "string", required: true },
                                type: { type: "string", required: true },
                                status: { type: "string", required: true },
                                description: { type: "string", required: true },
                                source_path: { type: "string" },
                                page_count: { type: "integer" },
                                line_count: { type: "integer" },
                                error_message: { type: "string" },
                                indexed_at: { type: "string", required: true },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => {
                const v = value;
                if (v.count === 0) {
                    return [
                        {
                            type: "text",
                            text: `The knowledge base is empty (${v.database_path}, namespace ` +
                                `"${v.namespace}"). Add material with docindex_ingest_document.`,
                        },
                    ];
                }
                // Files like `refined_voice_script.txt` are routinely one-per-project, so
                // a list of identical names is unusable for picking a doc_id. Disambiguate
                // by containing folder, but only for the names that actually collide.
                const nameCounts = new Map();
                for (const d of v.documents) {
                    nameCounts.set(d.doc_name, (nameCounts.get(d.doc_name) ?? 0) + 1);
                }
                const rows = v.documents.map((d) => {
                    const extra = [];
                    if (d.page_count !== undefined)
                        extra.push(`${d.page_count}p`);
                    if (d.status !== "indexed")
                        extra.push(d.status.toUpperCase());
                    const suffix = extra.length > 0 ? ` (${extra.join(", ")})` : "";
                    const err = d.error_message ? ` — ${d.error_message}` : "";
                    const collides = (nameCounts.get(d.doc_name) ?? 0) > 1;
                    const scope = collides && d.source_path !== undefined
                        ? `\n  in ${parentFolder(d.source_path)}`
                        : "";
                    return `- **${d.doc_name}** [${d.type}]${suffix} · \`${d.doc_id}\`${scope}\n  ${d.description}${err}`;
                });
                return [
                    {
                        type: "text",
                        text: `${v.count} document(s) in the knowledge base:\n\n${rows.join("\n")}`,
                    },
                ];
            },
        },
        presentCall: () => ({
            card: "generic",
            title: "docindex: list documents",
            kind: "read",
        }),
        async execute() {
            const index = await runtime.index();
            const docs = await index.adapter.listDocuments();
            return {
                count: docs.length,
                database_path: runtime.databasePath,
                namespace: runtime.namespace,
                documents: docs.map((d) => ({
                    doc_id: d.doc_id,
                    doc_name: d.doc_name,
                    type: d.type,
                    status: d.status,
                    description: d.doc_description || d.doc_name,
                    ...(d.source_path !== undefined ? { source_path: d.source_path } : {}),
                    ...(d.page_count !== undefined ? { page_count: d.page_count } : {}),
                    ...(d.line_count !== undefined ? { line_count: d.line_count } : {}),
                    ...(d.error_message !== undefined
                        ? { error_message: d.error_message }
                        : {}),
                    indexed_at: d.updated_at.toISOString(),
                })),
            };
        },
    });
}
export function getDocumentTool(runtime) {
    return defineTool({
        name: "docindex_get_document",
        description: [
            "Show one document's structure: its section tree with summaries. Use it to",
            "understand what a document covers before searching inside it, or to pick a",
            "section to quote. Pass node_id to read one section's full text instead.",
        ].join(" "),
        parameters: {
            doc_id: {
                type: "string",
                required: true,
                description: "The doc_id from docindex_list_documents or an ingest result.",
            },
            node_id: {
                type: "string",
                description: "Return this single section's full text instead of the outline.",
            },
        },
        output: {
            schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    doc_id: { type: "string", required: true },
                    doc_name: { type: "string", required: true },
                    type: { type: "string", required: true },
                    description: { type: "string", required: true },
                    outline: { type: "string", required: true },
                    node_text: { type: "string" },
                    node_title: { type: "string" },
                },
            },
            render: (_args, value) => {
                const v = value;
                if (v.node_text !== undefined) {
                    return [
                        {
                            type: "text",
                            text: `## ${v.node_title ?? "Section"} — ${v.doc_name}\n\n${v.node_text}`,
                        },
                    ];
                }
                return [
                    {
                        type: "text",
                        text: `# ${v.doc_name} [${v.type}]\n\n${v.description}\n\n` +
                            `## Structure\n${v.outline}`,
                    },
                ];
            },
        },
        presentCall: (args) => ({
            card: "generic",
            title: "docindex: get document",
            kind: "read",
            rawInput: String(args.doc_id),
        }),
        async execute(args) {
            const index = await runtime.index();
            const docId = String(args.doc_id);
            const doc = await index.adapter.getDocument(docId);
            if (doc === null) {
                throw new Error(`no document with doc_id "${docId}" — use docindex_list_documents to see what exists`);
            }
            if (typeof args.node_id === "string" && args.node_id.length > 0) {
                const resolved = await index.adapter.getNode(docId, args.node_id);
                if (resolved === null) {
                    throw new Error(`no node "${args.node_id}" in document "${docId}"`);
                }
                return {
                    doc_id: docId,
                    doc_name: doc.doc_name,
                    type: doc.type,
                    description: doc.doc_description || doc.doc_name,
                    outline: "",
                    node_title: resolved.breadcrumbs.join(" > "),
                    node_text: resolved.node.text ?? resolved.node.summary ?? "(no text)",
                };
            }
            const structure = await index.adapter.getDocumentStructure(docId);
            return {
                doc_id: docId,
                doc_name: doc.doc_name,
                type: doc.type,
                description: doc.doc_description || doc.doc_name,
                outline: structure === null || structure.length === 0
                    ? "(not indexed)"
                    : renderOutline(structure, 0).join("\n"),
            };
        },
    });
}
export function deleteDocumentTool(runtime) {
    return defineTool({
        name: "docindex_delete_document",
        description: [
            "Permanently remove one document from the DocIndex knowledge base, including its",
            "tree and search index entries. This cannot be undone.",
            "Re-ingesting a file updates it in place, so deletion is only needed to drop",
            "material for good.",
        ].join(" "),
        parameters: {
            doc_id: {
                type: "string",
                required: true,
                description: "The doc_id to delete (from docindex_list_documents).",
            },
        },
        output: {
            schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    doc_id: { type: "string", required: true },
                    deleted: { type: "boolean", required: true },
                    doc_name: { type: "string" },
                },
            },
            render: (_args, value) => {
                const v = value;
                return [
                    {
                        type: "text",
                        text: v.deleted
                            ? `Deleted ${v.doc_name ?? v.doc_id} from the knowledge base.`
                            : `No document with doc_id "${v.doc_id}" — nothing deleted.`,
                    },
                ];
            },
        },
        presentCall: (args) => ({
            card: "generic",
            title: "docindex: delete document",
            kind: "execute",
            rawInput: String(args.doc_id),
        }),
        async execute(args) {
            const index = await runtime.index();
            const docId = String(args.doc_id);
            const doc = await index.adapter.getDocument(docId);
            const deleted = await index.deleteDocument(docId);
            return {
                doc_id: docId,
                deleted,
                ...(doc?.doc_name !== undefined ? { doc_name: doc.doc_name } : {}),
            };
        },
    });
}
export function statusTool(runtime) {
    return defineTool({
        name: "docindex_status",
        description: [
            "Report the DocIndex knowledge base's health: where the database file is, how many",
            "documents and indexed sections it holds, and whether the page API is mounted.",
            "Use it to diagnose why an ingest or search behaved unexpectedly.",
        ].join(" "),
        parameters: {},
        output: {
            schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                    database_path: { type: "string", required: true },
                    namespace: { type: "string", required: true },
                    documents: { type: "integer", required: true },
                    indexed_sections: { type: "integer", required: true },
                    page_api: { type: "string", required: true },
                    page_api_path: { type: "string" },
                },
            },
            render: (_args, value) => {
                const v = value;
                return [
                    {
                        type: "text",
                        text: [
                            `DocIndex knowledge base (text only)`,
                            `- Database: ${v.database_path}`,
                            `- Namespace: ${v.namespace}`,
                            `- Documents: ${v.documents}`,
                            `- Indexed sections: ${v.indexed_sections}`,
                            `- Knowledge-base page API: ${v.page_api}${v.page_api_path ? ` at ${v.page_api_path}` : ""}`,
                        ].join("\n"),
                    },
                ];
            },
        },
        presentCall: () => ({
            card: "generic",
            title: "docindex: status",
            kind: "read",
        }),
        async execute() {
            const kb = await runtime.database();
            const stats = kb.stats();
            return {
                database_path: runtime.databasePath,
                namespace: runtime.namespace,
                documents: stats.docs,
                indexed_sections: stats.nodes_cached,
                page_api: runtime.apiMount.state,
                ...(runtime.apiMount.path !== undefined
                    ? { page_api_path: runtime.apiMount.path }
                    : {}),
            };
        },
    });
}
/**
 * The containing folder of a source path, used to tell same-named documents
 * apart. Returns the last directory segment, which for project-per-folder
 * layouts is the meaningful label.
 */
function parentFolder(sourcePath) {
    const parts = sourcePath.replace(/[/\\]+$/, "").split(/[/\\]/);
    return parts.length >= 2 ? (parts[parts.length - 2] ?? sourcePath) : sourcePath;
}
/** Render a tree outline as indented Markdown bullets with summaries. */
function renderOutline(nodes, depth) {
    const out = [];
    const pad = "  ".repeat(depth);
    for (const node of nodes) {
        out.push(`${pad}- **${node.title}** \`${node.node_id}\``);
        const summary = node.summary?.trim();
        if (summary) {
            const oneLine = summary.replace(/\s+/g, " ");
            out.push(`${pad}  ${oneLine.length > 220 ? `${oneLine.slice(0, 220)}…` : oneLine}`);
        }
        if (node.nodes?.length)
            out.push(...renderOutline(node.nodes, depth + 1));
    }
    return out;
}
// `renderPassage` is exported from shared for reuse by hosts embedding the
// plugin; referencing it here keeps the import meaningful for that surface.
export { renderPassage };
//# sourceMappingURL=query.js.map