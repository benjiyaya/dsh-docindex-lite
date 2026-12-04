/**
 * DocIndex bridge — the public ingest + retrieve entry points.
 *
 * Construct one DocIndex per (database, namespace) and reuse it: the BM25 index
 * is held in memory across calls and warmed at startup via {@link DocIndex.warmStart}.
 *
 * Ingest flow (ingestDocument):
 *   markStatus("indexing") → parse → duplicate check → build tree → summarize →
 *   verify → storeDocument → reindex BM25.
 *
 * Retrieve flow (retrieve):
 *   delegate to the ReasoningRetriever (BM25 fast-track + reasoning walk +
 *   context assembly).
 *
 * Two departures from the upstream framework:
 *
 *   1. **Storage is local SQLite**, not MongoDB + GridFS (see ../kb-database.ts).
 *   2. **The LLM client is injected** as a {@link DocIndexLLMClient}, so a host
 *      application can back summarization and branch scoring with a model it
 *      already has configured instead of a second API key.
 *
 * @module docindex/bridge
 */

import { basename } from "node:path";
import { stat } from "node:fs/promises";
import type { KbDatabase } from "../kb-database.js";
import type { DocIndexDocType, DocNode } from "../types.js";
import type { DocIndexConfig } from "./config/docindex-config.js";
import { loadDocIndexConfig } from "./config/docindex-config.js";
import type { DocIndexLLMClient } from "./config/llm-client.js";
import { DocIndexAdapter, inferType } from "./storage/docindex-adapter.js";
import { BM25Cache } from "./storage/bm25-cache.js";
import { BM25Index } from "./retrieve/bm25-index.js";
import {
  ReasoningRetriever,
  type RetrieveOptions,
} from "./retrieve/reasoning-retriever.js";
import type { RetrieveResult } from "./retrieve/context-assembler.js";
import type { ParserOutput } from "./ingest/parser-registry.js";
import { ParserRegistry } from "./ingest/parser-registry.js";
import { MarkdownParser } from "./ingest/parsers/markdown-parser.js";
import { PdfjsParser } from "./ingest/parsers/pdfjs-parser.js";
import { DocxParser } from "./ingest/parsers/docx-parser.js";
import { buildTree } from "./ingest/tree-builder.js";
import { Summarizer } from "./ingest/summarizer.js";
import { Verifier } from "./ingest/verify.js";
import { DuplicateDetector, DuplicateDocumentError } from "./duplicate.js";
import { TOKENIZER_VERSION } from "./retrieve/bm25-index.js";
import { createLogger } from "../logger.js";

const log = createLogger("docindex-bridge");

/** Meta key holding the tokenizer version the BM25 cache was built with. */
const BM25_TOKENIZER_KEY = "bm25_tokenizer_version";

/** Result of an ingest run. */
export interface IngestResult {
  doc_id: string;
  doc_name: string;
  type: DocIndexDocType;
  status: "indexed" | "error";
  /** Estimated USD cost of the full ingest (LLM summaries + verify). */
  ingest_cost: number;
  /** Number of nodes in the final tree. */
  node_count: number;
  /** Header verification accuracy (0–1). PDFs only. */
  verify_accuracy?: number;
  /**
   * Leaves whose summary call failed and fell back to truncated text.
   *
   * The document is still indexed (its body is searchable), but the reasoning
   * walk over summaries is weaker for those nodes, and the caller should know
   * rather than discovering it as vague answers.
   */
  summaries_failed?: number;
  /**
   * A stored document this one closely resembles, when it was indexed anyway.
   *
   * Present when similarity is at or above the warn threshold but below the
   * refuse threshold — the re-render case (a deck exported to PDF, a Word file
   * of a Markdown document) where the content is genuinely related but not
   * identical enough to block. Callers should surface it: it is how a knowledge
   * base stops accumulating near-copies under different names.
   */
  near_duplicate?: { doc_id: string; doc_name: string; similarity: number };
  error_message?: string;
}

/** Construction options. */
export interface DocIndexOptions {
  /** The open knowledge-base database. */
  kb: KbDatabase;
  /** KB namespace, e.g. "default". Isolates independent knowledge bases. */
  namespace: string;
  agentId?: string;
  /** The model backend used for summaries and branch scoring. */
  llm: DocIndexLLMClient;
  config?: Partial<DocIndexConfig>;
  /**
   * Allow an ingest that duplicate detection would refuse.
   *
   * Not a config default: a caller passes it per call, because "yes, I know it
   * looks like the other one" is a decision about a document, not a policy for
   * the base.
   */
}

export class DocIndex {
  readonly adapter: DocIndexAdapter;
  readonly bm25: BM25Index;
  readonly config: DocIndexConfig;
  private readonly parserRegistry: ParserRegistry;
  private readonly summarizer: Summarizer;
  private readonly verifier: Verifier;
  private readonly retriever: ReasoningRetriever;
  private readonly llmClient: DocIndexLLMClient;
  /**
   * "Is this already in here?" — see `docindex/duplicate.ts`. Public because a
   * caller that wants to ask without ingesting (the page's pre-flight check)
   * should use the same arithmetic rather than invent its own.
   */
  readonly duplicates: DuplicateDetector;
  private readonly bm25Cache: BM25Cache;

  constructor(opts: DocIndexOptions) {
    this.config = loadDocIndexConfig(opts.config ?? {});
    this.llmClient = opts.llm;
    this.adapter = new DocIndexAdapter({
      kb: opts.kb,
      namespace: opts.namespace,
      ...(opts.agentId !== undefined ? { agentId: opts.agentId } : {}),
    });
    this.bm25Cache = new BM25Cache(opts.kb, opts.namespace);
    this.bm25 = new BM25Index(this.bm25Cache);
    this.parserRegistry = new ParserRegistry({
      markdown: new MarkdownParser(),
      pdfjs: new PdfjsParser(),
      docx: new DocxParser({ maxEntryBytes: this.config.maxDocumentBytes }),
    });
    this.summarizer = new Summarizer(this.llmClient, this.config);
    this.verifier = new Verifier(this.llmClient, this.config);
    this.retriever = new ReasoningRetriever(
      this.adapter,
      this.bm25,
      this.llmClient,
      this.config,
    );
    this.duplicates = new DuplicateDetector(this.bm25, this.adapter, {
      refuseThreshold: this.config.duplicateRefuseThreshold,
      warnThreshold: this.config.duplicateWarnThreshold,
    });
  }

  /**
   * Warm the BM25 index from cache. Call once at startup.
   *
   * The cache stores tokens, so it is only usable while the tokenizer that wrote
   * it is the tokenizer reading it. When the stamp does not match (a tokenizer
   * change, or a cache written by an older build), the rows are dropped and
   * rebuilt from the stored trees: derived data, so nothing is lost.
   */
  async warmStart(): Promise<void> {
    // A row still marked `indexing` belongs to a process that died mid-ingest:
    // nothing is writing it, and the page would show it as live work forever.
    await this.adapter.reconcileInterrupted(
      "ingest was interrupted before it finished; re-ingest to recover",
    );

    // Derived data: a document with a stored tree is searchable regardless of
    // its status. Pruning by status used to drop an error-marked row's BM25 rows
    // on restart even though its tree was still there.
    const live = await this.adapter.listDocumentsWithTrees();
    const liveDocIds = new Set(live.map((d) => d.doc_id));

    const stamp = await this.adapter.getMeta(BM25_TOKENIZER_KEY);
    if (stamp === String(TOKENIZER_VERSION)) {
      // Prune stale BM25 entries whose docs no longer have a tree. Without this,
      // deleted or re-indexed docs leave orphan records that produce "node not
      // resolved" drops at retrieval time.
      await this.bm25.warmStart(liveDocIds);
      return;
    }

    this.bm25.clear();
    await this.adapter.wipeBm25();
    let rebuilt = 0;
    for (const doc of live) {
      const structure = await this.adapter.getDocumentStructureFull(doc.doc_id);
      if (structure !== null && structure.length > 0) {
        await this.bm25.addDocument(doc.doc_id, structure);
        rebuilt += 1;
      }
    }
    await this.adapter.setMeta(BM25_TOKENIZER_KEY, String(TOKENIZER_VERSION));
    log.info(
      { docs: rebuilt, tokenizer: TOKENIZER_VERSION },
      "Rebuilt BM25 cache for the current tokenizer",
    );
  }

  // ── Ingest ────────────────────────────────────────────────────────────────

  /**
   * Ingest a file: parse → duplicate check → tree → summarize → store.
   *
   * Marks the document `indexing` at the start and `indexed`/`error` at the end,
   * and re-indexes BM25 on success. Never throws for a bad document — failures
   * come back as `status: "error"` with a message.
   *
   * The one thing it does throw for is a duplicate, and that is deliberate: a
   * near-copy is not a failure of the file, it is a decision the caller has to
   * make, and swallowing it into `status: "error"` would bury it among parse
   * errors. `force: true` makes the caller's decision explicit.
   */
  async ingestDocument(
    filePath: string,
    options: { force?: boolean; signal?: AbortSignal } = {},
  ): Promise<IngestResult> {
    const docName = basename(filePath);
    // Whether a row for this path existed beforehand decides what a refusal has
    // to undo, so it is captured before markStatus can create one.
    const prior = await this.adapter.findBySourcePath(filePath);
    const docId = await this.adapter.markStatus(filePath, "indexing");
    log.info({ docId, docName, filePath }, "Ingest starting");

    try {
      options.signal?.throwIfAborted();

      // Size gate before anything reads the file into memory.
      const info = await stat(filePath).catch(() => undefined);
      if (info !== undefined && info.size > this.config.maxDocumentBytes) {
        const mb = (info.size / 1024 / 1024).toFixed(1);
        const cap = (this.config.maxDocumentBytes / 1024 / 1024).toFixed(0);
        throw new Error(
          `"${docName}" is ${mb} MB, over the ${cap} MB limit ` +
            `(maxDocumentBytes in the plugin config).`,
        );
      }

      // 1. Parse.
      const parserOutput = await this.parserRegistry.extract(filePath);
      options.signal?.throwIfAborted();
      if (joinText(parserOutput.pages).trim().length === 0) {
        // An image-only PDF has no text layer, and this build deliberately
        // carries no OCR or vision fallback. Say so instead of indexing nothing.
        throw new Error(
          parserOutput.is_scanned === true
            ? "no extractable text: this looks like a scanned PDF, and this build " +
              "indexes text only (no OCR). Run OCR over it first, or use the full " +
              "dsh-docindex plugin for scanned pages."
            : "no extractable text in this file",
        );
      }

      // 1b. Duplicate check, on the parsed text and before anything is spent.
      //
      // Position matters: the summariser costs a call per long section, so a
      // refusal that happens after it has bought you an expensive copy of a
      // document you already had. `docId` is excluded because re-ingesting a path
      // updates that same row — comparing it against itself would refuse every
      // re-index.
      let nearDuplicate: IngestResult["near_duplicate"] | undefined;
      if (this.config.duplicateCheck) {
        const matches = await this.duplicates.inspect(joinText(parserOutput.pages), docId);
        const top = matches[0];
        if (top !== undefined) {
          // `force` overrides the decision, never the knowledge: a caller who
          // said "index it anyway" still deserves to be told what it matched,
          // which is the difference between a deliberate revision and the same
          // accident happening again next month.
          if (
            top.similarity >= this.duplicates.refuseThreshold &&
            options.force !== true
          ) {
            throw new DuplicateDocumentError(top, filePath);
          }
          nearDuplicate = top;
          log.info(
            {
              docId,
              similarTo: top.doc_id,
              similarity: top.similarity,
              forced: options.force === true,
            },
            "Indexed alongside a near-duplicate",
          );
        }
      }

      // 2. Build tree.
      const { structure } = await buildTree(parserOutput, this.config);

      // 2b. Keep the text that sits outside every leaf: the preamble before the
      //     first heading, and a heading's own paragraph before its first
      //     sub-heading. Without these, a README intro is stored nowhere.
      addOwnSegmentNodes(structure, parserOutput.type);

      // 3. Text resolver (PDF nodes carry no `text` until pages are stitched).
      const resolveText = makeTextResolver(parserOutput);

      // 4. Summarize leaf nodes.
      const summaryResult = await this.summarizer.summarize(
        structure,
        resolveText,
      );
      options.signal?.throwIfAborted();

      // 4b. Materialize raw text onto leaf nodes so retrieval returns actual
      //     content. The tree builder sets only title/range; without this,
      //     stored nodes are textless and retrieval returns empty passages.
      materializeLeafText(structure, resolveText);

      // 4c. Drop synthetic nodes that turned out to hold only a heading line.
      pruneEmptySynthetic(structure);

      // 5. Verify (PDF only — markdown/docx headings are authoritative).
      const verifyResult =
        parserOutput.type === "pdf"
          ? await this.verifier.verify(structure, parserOutput)
          : null;

      // 6. Generate a doc description if missing.
      const existing = await this.adapter.getDocument(docId);
      const docDescription =
        existing?.doc_description ||
        (await this.generateDocDescription(docName, structure));

      // 7. Store.
      const ingestCost =
        Math.round(
          (summaryResult.cost + (verifyResult?.cost ?? 0)) * 1e6,
        ) / 1e6;

      options.signal?.throwIfAborted();
      await this.adapter.storeDocument(
        docId,
        {
          doc_name: docName,
          doc_description: docDescription,
          type: parserOutput.type,
          ...(parserOutput.page_count !== undefined
            ? { page_count: parserOutput.page_count }
            : {}),
          ...(parserOutput.line_count !== undefined
            ? { line_count: parserOutput.line_count }
            : {}),
          source_path: filePath,
          tags: existing?.tags ?? [],
          parser_used: this.parserRegistry.pick(filePath).name,
          ingest_cost: ingestCost,
        },
        structure,
        parserOutput.pages,
      );

      // 8. Reindex BM25.
      await this.bm25.addDocument(docId, structure);

      const nodeCount = countNodes(structure);
      log.info(
        { docId, docName, nodes: nodeCount, cost: ingestCost },
        "Ingest complete",
      );

      return {
        doc_id: docId,
        doc_name: docName,
        type: parserOutput.type,
        status: "indexed",
        ingest_cost: ingestCost,
        node_count: nodeCount,
        ...(verifyResult?.accuracy !== undefined
          ? { verify_accuracy: verifyResult.accuracy }
          : {}),
        ...(summaryResult.failed > 0
          ? { summaries_failed: summaryResult.failed }
          : {}),
        ...(nearDuplicate !== undefined ? { near_duplicate: nearDuplicate } : {}),
      };
    } catch (err) {
      // A duplicate is the caller's decision, not a failed document, so it is
      // rethrown rather than recorded — and the row this ingest opened is put
      // back the way it was. A brand-new path gets removed; a re-ingest of an
      // existing document keeps its row and its previous status, because
      // refusing to re-index must not destroy what is already indexed.
      if (err instanceof DuplicateDocumentError) {
        if (prior === null) {
          await this.adapter.deleteDocument(docId);
        } else {
          await this.adapter.markStatus(filePath, prior.status, { docId });
        }
        log.info(
          { docId, similarTo: err.match.doc_id, similarity: err.match.similarity },
          "Ingest refused as a duplicate",
        );
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      log.error({ docId, err: msg }, "Ingest failed");

      // A failed *re-ingest* must not destroy a document that is already
      // searchable: put the previous status back and record the error beside it.
      // Before this, the row flipped to `error` while the old tree stayed, so the
      // document was searchable until the next restart and then silently
      // vanished (warm start only kept `indexed` rows).
      if (prior !== null) {
        await this.adapter.markStatus(filePath, prior.status, {
          docId,
          errorMessage: msg,
        });
      } else {
        await this.adapter.markStatus(filePath, "error", {
          docId,
          errorMessage: msg,
        });
      }
      return {
        doc_id: docId,
        doc_name: docName,
        type: inferType(filePath),
        status: "error",
        ingest_cost: 0,
        node_count: 0,
        error_message: msg,
      };
    }
  }

  /** Retrieve a context bundle for a query. */
  retrieve(query: string, opts?: RetrieveOptions): Promise<RetrieveResult> {
    return this.retriever.retrieve(query, opts);
  }

  /** Delete a document and every trace of it (tree, BM25 rows). */
  async deleteDocument(docId: string): Promise<boolean> {
    const removed = await this.adapter.deleteDocument(docId);
    this.bm25.removeDocument(docId);
    await this.bm25Cache.dropForDoc(docId);
    return removed;
  }

  // ── Internal ──────────────────────────────────────────────────────────────

  /** Generate a one-sentence document description. */
  private async generateDocDescription(
    docName: string,
    structure: Array<{ title: string; summary?: string }>,
  ): Promise<string> {
    try {
      const compact = JSON.stringify(
        structure.map((n) => ({ title: n.title, summary: n.summary })),
      ).slice(0, 2000);
      const { content } = await this.llmClient.complete({
        prompt:
          `You are an expert in generating descriptions for a document.\n` +
          `You are given a structure of a document. Your task is to generate a one-sentence ` +
          `description for the document, which makes it easy to distinguish the document from other documents.\n\n` +
          `Document name: ${docName}\n` +
          `Document Structure: ${compact}\n\n` +
          `Directly return the description, do not include any other text.`,
        temperature: 0,
        maxTokens: 100,
      });
      return content || docName;
    } catch {
      return docName;
    }
  }
}

/** A node shape the text resolver can work with. */
interface TextResolvable {
  start_index: number;
  end_index: number;
  text?: string;
  summary?: string;
  line_num?: number;
}

/**
 * Build the function that recovers a node's source text.
 *
 * PDFs stitch the pages in the node's range; every line-anchored type
 * (markdown, docx) slices the source by line number.
 */
function makeTextResolver(
  output: ParserOutput,
): (node: TextResolvable) => string {
  const pageMap = new Map(
    (output.pages ?? []).map((p) => [p.page, p.content] as const),
  );
  const sourceLines =
    output.type === "pdf" ? [] : (output.pages[0]?.content ?? "").split("\n");

  return (node) => {
    if (node.text) return node.text;

    if (output.type === "pdf") {
      const parts: string[] = [];
      for (let p = node.start_index; p <= node.end_index; p++) {
        const c = pageMap.get(p);
        if (c) parts.push(c);
      }
      return parts.join("\n\n");
    }

    if (sourceLines.length > 0) {
      const start = Math.max(0, (node.line_num ?? node.start_index) - 1);
      const end = Math.min(sourceLines.length, node.end_index);
      if (end > start) return sourceLines.slice(start, end).join("\n").trim();
    }
    return node.summary ?? "";
  };
}

/** Count all nodes in a tree (recursive). */
function countNodes(nodes: DocNode[]): number {
  let n = 0;
  for (const node of nodes) {
    n += 1;
    if (node.nodes?.length) n += countNodes(node.nodes);
  }
  return n;
}

/**
 * Flatten parsed pages into one text blob, for profiling before a tree exists.
 *
 * The duplicate check deliberately reads page text rather than the tree: the
 * tree has not been built yet at that point, and the question — does this
 * document's vocabulary already live in the base — is answered by the words,
 * not by the heading structure.
 */
function joinText(pages: Array<{ page: number; content: string }> | undefined): string {
  if (pages === undefined || pages.length === 0) return "";
  return pages.map((entry) => entry.content).join("\n");
}

/**
 * Walk the tree and assign `text` to every leaf node (nodes without children).
 * Branch nodes stay textless — they are structural, and their content is
 * reachable through their leaves.
 */
function materializeLeafText(
  nodes: DocNode[],
  resolveText: (node: TextResolvable) => string,
): void {
  for (const node of nodes) {
    if (!node.nodes || node.nodes.length === 0) {
      if (!node.text) {
        const text = resolveText(node);
        if (text) node.text = text;
      }
    } else {
      materializeLeafText(node.nodes, resolveText);
    }
  }
}

/** Page (PDF) or line anchor of a node. */
function anchorOf(node: DocNode, isPdf: boolean): number {
  return isPdf ? node.start_index : (node.line_num ?? node.start_index);
}

/**
 * Add nodes for text the heading tree cannot represent.
 *
 * A heading's own paragraph (the text between `## Section` and its first
 * `### Sub-section`) belongs to the section, not to any sub-section, and the
 * preamble before the first heading belongs to nothing at all. Both used to be
 * in the source, inside the node's line range, and stored nowhere: the stored
 * tree had no node whose text covered them, so they were unsearchable.
 *
 * Each becomes a synthetic leaf with its own range, which the text resolver then
 * fills exactly like any other leaf.
 */
function addOwnSegmentNodes(nodes: DocNode[], type: DocIndexDocType): void {
  const isPdf = type === "pdf";
  const first = nodes[0];
  if (first !== undefined) {
    const firstAnchor = anchorOf(first, isPdf);
    if (firstAnchor > 1) {
      nodes.unshift(
        syntheticLeaf("Preamble", 1, firstAnchor - 1, isPdf, type),
      );
    }
  }

  const visit = (node: DocNode): void => {
    const children = node.nodes;
    if (children === undefined || children.length === 0) return;
    const ownStart = anchorOf(node, isPdf);
    const firstChildAnchor = anchorOf(children[0]!, isPdf);
    const ownEnd = firstChildAnchor - 1;
    // Line-anchored: the heading line alone is not a paragraph, so require at
    // least one more line. A page is a page, so PDFs take any non-empty range.
    const wideEnough = isPdf ? ownEnd >= ownStart : ownEnd > ownStart;
    if (wideEnough) {
      children.unshift(
        syntheticLeaf(`${node.title} (introduction)`, ownStart, ownEnd, isPdf, type),
      );
    }
    for (const child of children) visit(child);
  };

  for (const node of nodes) visit(node);
}

/** A parser-less node covering a line range (markdown/docx/txt) or page range. */
function syntheticLeaf(
  title: string,
  start: number,
  end: number,
  isPdf: boolean,
  type: DocIndexDocType,
): DocNode {
  return {
    title,
    node_id: DocIndexAdapter.newNodeId(),
    start_index: start,
    end_index: end,
    ...(isPdf ? {} : { line_num: start }),
    synthetic: true,
    parser_meta: {
      heading_detected_by: type === "pdf" ? "font" : "markdown_heading",
      confidence: 1,
    },
  };
}

/**
 * Drop synthetic leaves that hold nothing but their heading.
 *
 * `# Project` immediately followed by `## Install` produces an "introduction"
 * range containing one heading line. Keeping it would add a passage that quotes
 * its own title back at the reader.
 */
function pruneEmptySynthetic(nodes: DocNode[]): void {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!;
    if (node.nodes !== undefined && node.nodes.length > 0) {
      pruneEmptySynthetic(node.nodes);
      continue;
    }
    if (node.synthetic !== true) continue;
    const body = (node.text ?? "")
      .split("\n")
      .filter((line) => !/^\s*#{1,6}\s/.test(line))
      .join(" ")
      .trim();
    if (body.length === 0) nodes.splice(i, 1);
  }
}
