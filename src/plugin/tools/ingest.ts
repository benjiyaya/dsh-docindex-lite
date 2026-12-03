/**
 * Ingestion tool: text documents only.
 *
 * One tool, not a family: this build carries a single ingest path, and a tool
 * per format would only add ways to pick the wrong one. The description says
 * plainly what is accepted and what an ingest costs.
 *
 * @module plugin/tools/ingest
 */

import { extname } from "node:path";
import { defineTool, type ToolDefinition, type ToolRunContext } from "@deepseek-ai/dsh-tools";
import type { KnowledgeBaseRuntime } from "../runtime.js";
import { requireFile, resolveUserPath, runIngest } from "./shared.js";

/** Text formats the document tool accepts. */
const DOCUMENT_EXTENSIONS = [".pdf", ".md", ".markdown", ".txt", ".docx"] as const;

/** The canonical value every ingest tool returns. */
const INGEST_OUTPUT = {
  type: "object" as const,
  additionalProperties: false as const,
  properties: {
    doc_id: { type: "string" as const, required: true as const },
    doc_name: { type: "string" as const, required: true as const },
    type: { type: "string" as const, required: true as const },
    status: {
      type: "string" as const,
      required: true as const,
      enum: ["indexed", "error"] as const,
    },
    node_count: { type: "integer" as const, required: true as const },
    input_tokens: { type: "integer" as const, required: true as const },
    output_tokens: { type: "integer" as const, required: true as const },
    ingest_cost: { type: "number" as const, required: true as const },
    verify_accuracy: { type: "number" as const },
    error_message: { type: "string" as const },
    /** Set when the ingest was allowed despite closely matching another doc. */
    near_duplicate_id: { type: "string" as const },
    near_duplicate_name: { type: "string" as const },
    near_duplicate_similarity: { type: "number" as const },
  },
};

/** The shape {@link INGEST_OUTPUT} describes. */
interface IngestValue {
  doc_id: string;
  doc_name: string;
  type: string;
  status: "indexed" | "error";
  node_count: number;
  input_tokens: number;
  output_tokens: number;
  ingest_cost: number;
  verify_accuracy?: number;
  error_message?: string;
  near_duplicate_id?: string;
  near_duplicate_name?: string;
  near_duplicate_similarity?: number;
}

/** Render an ingest outcome for the model. */
function renderIngest(value: IngestValue): string {
  if (value.status === "error") {
    return `Ingest FAILED for ${value.doc_name}: ${
      value.error_message ?? "unknown error"
    }`;
  }
  const bits = [
    `Indexed ${value.doc_name} (${value.type})`,
    `doc_id: ${value.doc_id}`,
    `${value.node_count} nodes`,
  ];
  if (value.verify_accuracy !== undefined) {
    bits.push(`structure verified ${(value.verify_accuracy * 100).toFixed(0)}%`);
  }
  const lines: string[] = [];
  if (value.near_duplicate_name !== undefined) {
    lines.push(
      `Note: this is ${(value.near_duplicate_similarity ?? 0).toFixed(2)} the same content ` +
        `as "${value.near_duplicate_name}" (\`${value.near_duplicate_id}\`), which is ` +
        `already in the knowledge base. Both are indexed now, so a search returns ` +
        `passages from each.`,
      "",
    );
  }
  const tokens = value.input_tokens + value.output_tokens;
  if (tokens > 0) {
    bits.push(
      `${tokens} tokens (${value.input_tokens} in / ${value.output_tokens} out)`,
    );
  }
  if (value.ingest_cost > 0) bits.push(`~$${value.ingest_cost.toFixed(4)}`);
  lines.push(`${bits.join(" · ")}\n\nIt is now searchable with docindex_search.`);
  return lines.join("\n");
}

/** Shared execute body: validate the path, then ingest. */
async function ingest(
  runtime: KnowledgeBaseRuntime,
  exec: ToolRunContext,
  rawPath: string,
  force = false,
): Promise<IngestValue> {
  const path = resolveUserPath(rawPath, exec);
  await requireFile(path);

  const ext = extname(path).toLowerCase();
  if (!DOCUMENT_EXTENSIONS.includes(ext as (typeof DOCUMENT_EXTENSIONS)[number])) {
    throw new Error(
      `docindex_ingest_document does not handle "${ext || "(no extension)"}" files. ` +
        `Supported here: ${DOCUMENT_EXTENSIONS.join(", ")}.`,
    );
  }

  const { result, inputTokens, outputTokens } = await runIngest(
    runtime,
    exec,
    path,
    { force },
  );
  return {
    doc_id: result.doc_id,
    doc_name: result.doc_name,
    type: result.type,
    status: result.status,
    node_count: result.node_count,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    ingest_cost: result.ingest_cost,
    ...(result.verify_accuracy !== undefined
      ? { verify_accuracy: result.verify_accuracy }
      : {}),
    ...(result.error_message !== undefined
      ? { error_message: result.error_message }
      : {}),
    ...(result.near_duplicate !== undefined
      ? {
          near_duplicate_id: result.near_duplicate.doc_id,
          near_duplicate_name: result.near_duplicate.doc_name,
          near_duplicate_similarity: result.near_duplicate.similarity,
        }
      : {}),
  };
}

export function ingestDocumentTool(runtime: KnowledgeBaseRuntime): ToolDefinition {
  return defineTool({
    name: "docindex_ingest_document",
    description: [
      "Add a text document to the DocIndex knowledge base so it can be searched later.",
      `Accepts ${DOCUMENT_EXTENSIONS.join(", ")}.`,
      "The file is parsed into a heading hierarchy, each section is summarised, and the",
      "result is indexed for retrieval. Re-ingesting the same path updates that document",
      "in place instead of creating a duplicate. Use docindex_search to query afterwards.",
      "Text only: PDFs must have a text layer (no scanned pages), and images, audio and",
      "video are not accepted by this build.",
    ].join(" "),
    parameters: {
      path: {
        type: "string",
        required: true,
        description:
          "Path to the document. Relative paths resolve against the session working directory.",
      },
      force: {
        type: "boolean",
        description:
          "Index this file even though duplicate detection says it closely matches a document already in the base. Use it only when the difference is the point — a revision, or a re-render with figures.",
      },
    },
    output: {
      schema: INGEST_OUTPUT,
      render: (_args, value) => [
        { type: "text", text: renderIngest(value as IngestValue) },
      ],
    },
    presentCall: (args) => ({
      card: "generic",
      title: "docindex: ingest document",
      kind: "execute",
      rawInput: String(args.path),
    }),
    async execute(args, exec) {
      return ingest(runtime, exec, String(args.path), args.force === true);
    },
  });
}
