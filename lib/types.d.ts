/**
 * DocIndex type definitions.
 *
 * Storage-agnostic: rows are plain objects the SQLite layer serialises. Dates
 * are real `Date` values in memory and ISO-8601 text on disk.
 */
/** Base fields present on all stored records. */
export interface BaseDocument {
    created_at: Date;
    updated_at: Date;
}
/** How a DocIndex node's heading was detected. */
export type DocIndexHeadingSource = "font" | "llm_toc" | "markdown_heading";
/**
 * Origin/source of an ingested document.
 *
 * Text only: PDF, Markdown, plain text, and Word. There is no image or media
 * type, because this build does not carry the vision pipeline that would give
 * one meaning.
 */
export type DocIndexDocType = "pdf" | "md" | "docx" | "txt";
/** Ingest status of a DocIndex document. */
export type DocIndexStatus = "indexing" | "indexed" | "error";
/** A node in a DocIndex tree structure. */
export interface DocNode {
    title: string;
    /** Namespaced `di_<ulid>` — never collides with legacy node_ids. */
    node_id: string;
    /** Page (PDF) or line (markdown) range start, inclusive. */
    start_index: number;
    /** Page (PDF) or line (markdown) range end, inclusive. */
    end_index: number;
    /** LLM-generated summary (omitted for short nodes that keep raw text). */
    summary?: string;
    /** Raw node text. Populated during ingest via materializeLeafText. */
    text?: string;
    /** Markdown source line number (markdown/docx only). */
    line_num?: number;
    /** Child nodes. */
    nodes?: DocNode[];
    /**
     * Set on nodes the pipeline synthesised rather than the parser: the preamble
     * before the first heading, and a section's own text between its heading and
     * its first sub-heading. Dropped at ingest when they turn out to hold nothing
     * but the heading line.
     */
    synthetic?: boolean;
    /** Provenance: how the heading/structure was derived. */
    parser_meta?: {
        heading_detected_by: DocIndexHeadingSource;
        /** 0–1 confidence in the heading detection (1 for deterministic font/markdown). */
        confidence?: number;
    };
    /** Cached tokenization for fast BM25 re-indexing. */
    bm25_tokens?: string[];
}
/** DocIndex document metadata (`docindex_docs`). */
export interface DocIndexDocDocument extends BaseDocument {
    doc_id: string;
    /**
     * KB namespace. Lets one database file hold several independent knowledge
     * bases (e.g. "work" and "personal") without them seeing each other.
     */
    namespace: string;
    agent_id: string;
    doc_name: string;
    doc_description: string;
    type: DocIndexDocType;
    page_count?: number;
    line_count?: number;
    source_path?: string;
    source_url?: string;
    tags: string[];
    status: DocIndexStatus;
    error_message?: string;
    /** Which parser handled this doc (e.g. "pdfjs", "markdown", "docx"). */
    parser_used?: string;
    /** Estimated LLM cost incurred during ingest (USD). */
    ingest_cost?: number;
}
/** DocIndex tree structure (`docindex_trees` — one row per document). */
export interface DocIndexTreeDocument extends BaseDocument {
    doc_id: string;
    /** KB namespace this row belongs to. */
    namespace: string;
    structure: DocNode[];
    /** Cached source text, one entry per PDF page (one entry per file otherwise). */
    pages?: Array<{
        page: number;
        content: string;
    }>;
}
/** DocIndex BM25 warm-cache record (`docindex_bm25`). */
export interface DocIndexBM25Document extends BaseDocument {
    doc_id: string;
    node_id: string;
    /** KB namespace this row belongs to. */
    namespace: string;
    /** Tokenized title + summary used for BM25 scoring. */
    tokens: string[];
    /** Title at cache time (for display). */
    title: string;
}
//# sourceMappingURL=types.d.ts.map