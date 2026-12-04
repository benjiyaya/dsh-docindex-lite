---
name: dsh-docindex-lite
description: Use the DSH knowledge base (dsh-docindex-lite) — a local, vectorless RAG store for text documents. Use whenever the user asks about material they have previously given you, or refers to their documents, notes or files; it returns passages with document → section sources.
---

# dsh-docindex-lite — DSH Knowledge Base (text only)

A local, vectorless RAG knowledge base for DeepSeek Harness. Drop in PDFs,
Markdown, notes and Word files; ask questions in plain language; get back
passages with real sources.

The knowledge base lives in **one SQLite file**: `<DSH_HOME>/docindex-lite/docindex_lite.sqlite`
(`DSH_HOME` defaults to `~/.dsh`). No MongoDB, no
vector DB, no embedding model, no second API key — retrieval runs on the model
DSH already routes to.

Files after ingestion stay where they were; re-ingesting the same path updates
that document in place.

## When to Use

- User asks about material they previously gave you (documents, notes, contracts, papers).
- User refers to "the handbook", "that PDF", "my notes"…
- You need to check whether something was already ingested before re-adding it.
- Any task where citing the source document/section matters.

Not for: images, screenshots, audio, video, or scanned PDFs with no text layer.
This build has no OCR and no vision path, and says so when asked to ingest one.

## The 6 Tools

| Tool | What it does |
|---|---|
| `docindex_ingest_document` | Add a `.pdf` / `.md` / `.markdown` / `.txt` / `.docx` file (path). |
| `docindex_search` | **The retrieval entry point.** Ask a natural-language question, get citable passages back. |
| `docindex_list_documents` | What is in the knowledge base, with `doc_id`s. |
| `docindex_get_document` | One document's section tree with summaries, or one section's full text. |
| `docindex_delete_document` | Remove a document and everything derived from it. |
| `docindex_status` | Where the database is and what it holds. |

**Ingestion is idempotent**: re-ingesting the same path updates that document in
place rather than duplicating it, so re-running is always safe.

## How It Works (why results are citable)

1. **Parse into a tree.** Headings become a hierarchy; each leaf keeps its real
   text; each node gets a one-line LLM summary.
2. **BM25 first.** Classic lexical ranking answers the easy majority of queries
   in milliseconds, with a confidence score.
3. **Reason when BM25 is unsure.** Below the confidence threshold the retriever
   *walks the tree*: reads section summaries, asks the model which branch is
   likely to hold the answer, descends, repeats.
4. **Assemble.** Winning sections are fetched in full and packed into a token
   budget, with breadcrumbs (`document › section › subsection`).

Every document is text from the first line of code — there is no modality
normalisation step, because there is only one modality.

## Workflow Best Practices

1. **Search before you claim.** If the user references prior material, call
   `docindex_search` first — never answer from memory or guess the content.
2. **Check before ingesting.** If unsure whether something is already there, call
   `docindex_list_documents` (or just re-ingest — it is idempotent).
3. **Prefer `docindex_search` over `docindex_get_document`** for questions; use
   `get_document` to inspect a doc's structure or read one section in full.
4. **Surface provenance in answers**: `doc_name › breadcrumbs`.
5. **Diagnose empty results with `docindex_status`** — it reports the database
   path, document count and indexed sections in one call.

## Cost Reality (so you can budget ingestion)

- Markdown / text / small PDFs: usually ~zero (short sections keep raw text).
- Large PDFs / DOCX: one small summary call per long section.
- One small call to describe each document the first time it is indexed.
- Search: BM25 only (free) when confident; otherwise a handful of small
  branch-scoring calls.

## Troubleshooting

- **`docindex_search` returns nothing** → run `docindex_status`. If `documents`
  is 0, nothing is ingested yet. If documents exist but search is empty, check
  `docindex_list_documents` for a `status` other than `indexed` (the error
  message is on the row).
- **Ingest is refused as a duplicate** → the error names the stored document and
  the similarity. This is a decision, not a failure: do NOT retry with `force`.
  Tell the user which document it matches and let them choose — usually the right
  answer is that the existing document should be re-indexed instead, or that the
  new file is a revision worth keeping. `force: true` is for a deliberate
  revision, and the result then reports the match.
- **"no extractable text: this looks like a scanned PDF"** → the file is images
  of pages and this build has no OCR. Run OCR over it first, or use the full
  `dsh-docindex` plugin, which has a vision/OCR path. Do not retry the ingest.
- **Unsupported extension** → only `.pdf`, `.md`, `.markdown`, `.txt`, `.docx`.
  Images, audio and video are not accepted by this build; point the user at
  `dsh-docindex` if they need those.

## Configuration (plugin defaults are usable as-is)

Key knobs (set via the plugin row in the profile's `cordis.patch.yml`, which
REPLACES the config rather than merging): `namespace` (isolate KBs in one file),
`summaryTokenThreshold` (500), `bm25FastTrackConfidence` (0.8), `defaultTopK`
(5), `maxRetrieveSteps` (6), `contextTokenBudget` (8000), `maxDocumentBytes`
(64 MB, also caps a `.docx`'s declared zip contents), `provider`/`model`
(pin ingestion to a cheaper model), `inputPricePer1K`/`outputPricePer1K` (USD
rollups), `minOutputTokens` (2048, for reasoning models).

## Relationship to Other Code

- This repository (`dsh-docindex-lite`) is the plugin source (TS/Node). The
  framework core is storage-agnostic and usable standalone through the package's
  `KbDatabase` and `DocIndex` exports (see `src/index.ts`).
- The full `dsh-docindex` plugin is the multimodal sibling: images, audio, video,
  OCR, FFmpeg, timestamps. It is a separate install, not a replacement — both
  register the same `docindex_*` tool names, so install one.
- The knowledge base file is deliberately separate from DSH's `storages/` KV
  root, from NCL memory (`<DSH_HOME>/ncl/ncl-memory.db`), and from the full
  plugin's `<DSH_HOME>/docindex/`. Copy the SQLite file to move the KB; delete it
  to start over.
