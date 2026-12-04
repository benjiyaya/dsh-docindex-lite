# dsh-docindex-lite

**A local, vectorless RAG knowledge base for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), made for open-source models that read text.**

Give your agent a memory it can cite. Point it at the PDFs, notes and Word files you
actually work from, ask in plain language, and get back passages that name the
document and the section they came from.

```
You:  index the handbook, then tell me the vacation policy

DSH:  → docindex_ingest_document  handbook.pdf   … 84 nodes indexed
      → docindex_search           "vacation policy"

      Employees accrue twenty-five days of paid vacation per calendar year.
      — handbook.pdf › Benefits › Vacation Policy
```

The whole knowledge base is one SQLite file, and it searches with the model your
session is already using.

<img width="1540" height="680" alt="Screenshot 2026-12-04 040000" src="https://github.com/user-attachments/assets/60d9fe43-b934-425f-b684-110da6845993" />


<img width="1251" height="829" alt="Screenshot 2026-12-04 035915" src="https://github.com/user-attachments/assets/3b99b507-b693-4b61-94d6-6b0cf3d54ac1" />


---

## Made for open-source text models

If you run an open-source model locally, or point DSH at a private endpoint, that
model probably reads text and nothing else. This is the edition of DocIndex built
around that: the parser, the document tree, the retrieval and the sidebar page, on
an install that never asks a text model to look at a picture.

Hand it a PDF with a text layer, a Markdown file, a `.txt` or a Word document, and
it comes back as a structure you can search and quote. Hand it a scanned page, and
the ingest result says there is no text to read, at the moment you try, so you
never find an empty document a week later.

Running a model that can see? The full `dsh-docindex` plugin adds images, audio and
video, with timestamps. That is a separate install for a separate setup. This one
is for the models that never needed it.

---

## Why "vectorless"?

Most RAG stacks chop documents into fixed-size chunks, embed them, and hope cosine
similarity finds the right one. Fuzzy matching is what you get. The chunk has no
idea what section it came from, retrieval quality is a similarity threshold you
tune by feel, and you need an embedding model and a vector store running somewhere.

DocIndex keeps the document's own shape:

1. Parse into a tree. Headings become a hierarchy, the same one a human sees in the
   table of contents. Each leaf keeps its real text; each node gets a one-line LLM
   summary.
2. BM25 first. Classic lexical ranking answers the easy majority of queries in
   milliseconds, with a confidence score.
3. Reason when BM25 is unsure. Below the confidence threshold the retriever walks
   the tree: it reads the section summaries at one level, asks the model which
   branch is likely to hold the answer, descends, and repeats.
4. Assemble. Winning sections are fetched in full and packed into a token budget,
   with breadcrumbs.

Results carry provenance (`document › section › subsection`). There is no index to
rebuild and no threshold to tune, and the work runs on the model you already have
configured.

Lexical matching is weaker than embeddings at pure synonym search. The tree walk
covers that gap, at the cost of a few LLM calls when BM25 is not confident.

The tokenizer is Unicode-aware. Accented Latin, Cyrillic and other alphabetic
scripts tokenise normally, accents included. Chinese, Japanese and Korean text has
no spaces between words, so it is indexed as character bigrams; a query in those
scripts matches lexically instead of falling through to the model walk.

---

## Requirements

| | |
|---|---|
| **Node.js** | ≥ 22.13 (the first release with `node:sqlite` unflagged) |
| **DSH** | a profile with `@deepseek-ai/dsh-base` ≥ `0.1.0-rc.5`; DSH 0.2.x itself needs Node ≥ 24.9 |
| **A model** | whatever DSH is already routed to. It only ever has to read and write text. |

There is nothing else to install. The knowledge base is one SQLite file, and the
parsers (`pdfjs-dist`, `mammoth`) come with the plugin.

---

## Install

```sh
dsh plugin --profile web add github:benjiyaya/dsh-docindex-lite
dsh plugin --profile web add /path/to/dsh-docindex-lite     # local checkout
```

Then restart DSH once. The plugin declares `dsh.bundle.patch`, so DSH adds it to
the profile's layer stack automatically. Verify with:

```sh
dsh --profile web --dump-config | grep -A1 dsh-docindex-lite
```

The build output (`lib/`) is committed, so installing from Git needs no build step.

> Installing this alongside `dsh-docindex` does not work: both register the same
> `docindex_*` tool names. Their files and page routes are separate, so pick one.

---

## The tools

| Tool | What it does |
|---|---|
| `docindex_ingest_document` | Add a `.pdf` / `.md` / `.markdown` / `.txt` / `.docx` file. |
| **`docindex_search`** | The retrieval entry point. Ask a natural-language question, get citable passages back. |
| `docindex_list_documents` | What is in the knowledge base, with `doc_id`s. |
| `docindex_get_document` | One document's section tree with summaries, or one section's full text. |
| `docindex_delete_document` | Remove a document and everything derived from it. |
| `docindex_status` | Where the database is and what it holds. |

Ingestion is idempotent: re-ingesting the same path updates that document in place
instead of creating a duplicate, so re-running is always safe.

---

## The knowledge-base page

Install the bundle and the plugin adds a Knowledge base entry to the left sidebar.
It opens DocIndex in the main panel and reads the same SQLite file the tools write,
so there is nothing to sync and no second source of truth.

### Documents

One row per document: ingest status, kind, parser, cost, the section count, and two
different sizes. *Source file* is what the file on disk weighs right now, and
whether it is still there. *Stored in KB* is what the knowledge base keeps for that
document, split into tree JSON, cached page text and BM25 rows, drawn as a stacked
bar. A document that is still being indexed shows a live elapsed timer, whether the
agent started it or you did from this page.

Drag files onto the table, pick them with the button, or index a path on this
machine. An upload is staged beside the knowledge base
(`<DSH_HOME>/docindex-lite/uploads/`) and kept, so the row still has a real source
file to re-index from. Clicking a row opens its record and its full outline.

### Knowledge graph

Documents are spheres coloured by kind, their sections hang off them as branches,
and documents whose contents overlap are joined by a dashed edge. The similarity
edges come from the BM25 term cache with tf-idf cosine, with no embeddings, no extra
model calls and nothing stored. Drag to orbit, scroll to zoom, click to inspect,
double-click to fly to a document. Depth, node budget and edge kinds are live
controls.

The renderer is a perspective projection and force layout on a 2D canvas, written
for this page. A plugin bundle can only import what the shell's module table
provides, so three.js would mean vendoring a few hundred kilobytes or fetching a
script off a CDN past the page's content security policy. For a few hundred nodes,
that buys nothing.

### Test retrieval

The query `docindex_search` makes, shown next to the documents it draws on. An
ingest that reports "indexed" only proves the pipeline ran. This is how you check it
was any good.

### How the page talks to the Host

One route on DSH's own authenticated `/api` carrier: `POST /api/docindex-lite`,
taking `{method, payload}` operations and answering JSON. The page never opens a
port, never needs its own credentials, and works on any carrier the shell supports.
Setting `enableUi: false` removes the route and leaves the tools alone, which is the
right shape for a headless profile.

The browser half is a single bundled file, `lib/client.js`, built by
`scripts/build-client.mjs` from `src/client/`. It registers a `sidebar.panellist`
entry and the matching keyed `main` panel under the id `docindex-lite`.

---

## Duplicate detection

DocIndex asks one question before it spends anything: is this document already in
the base?

Every section keeps its tokenized title and body in the BM25 cache, so a document's
term profile is a cheap indexed read, with no embeddings and no model call. The
freshly parsed text is compared against those profiles by tf-idf cosine, and the
outcome depends on where it lands:

| Similarity | What happens |
| --- | --- |
| ≥ `duplicateRefuseThreshold` (0.85) | the ingest is **refused**, nothing is written, no model is called; pass `force: true` to index anyway |
| warn … refuse | indexed, and the result reports the match; the page badges the row |
| < `duplicateWarnThreshold` (0.70) | indexed silently |

Measured on real documents, comparing freshly parsed text against a stored profile:

```
 99.4%  identical text under another name        → refused
 89.1%  same text plus one new section           → refused
 90.3%  a .docx vs the .md it was generated from  → refused   ← the case that motivated this
 79.5%  a heavy paraphrase                        → indexed, flagged
 60.2%  two screenshots of the same app           → indexed, silent
 49.6%  a deck rendered to PDF vs its Markdown    → indexed, silent
 18.6%  unrelated papers                          → indexed, silent
```

The bands sit where those measurements put them. Everything a person would call "the
same document" scores above 0.85, and the highest unrelated pair seen is 0.60. A
refusal also cleans up after itself: the metadata row an ingest opens is removed, or
restored to its previous status when you were re-ingesting an existing path, so
saying no never leaves a document stuck in `indexing`.

Re-ingesting the same path is never a duplicate of itself, because that row is
excluded from the comparison. That is what keeps "update this document in place"
working.

---

## How it stores things

One SQLite file, by default at `<DSH_HOME>/docindex-lite/docindex_lite.sqlite`. The
knowledge base gets its own directory, the same way DSH stores NCL memory in
`<DSH_HOME>/ncl/ncl-memory.db`, and deliberately not `storages/`, which is the KV
storage service's managed root. Copy the file to move your knowledge base; delete it
to start over.

```
<DSH_HOME>/
├── docindex-lite/
│   └── docindex_lite.sqlite   ← this plugin
├── docindex/                  ← the full dsh-docindex plugin, if installed
├── ncl/
│   └── ncl-memory.db          ← DSH long-term memory
├── sessions/                  ← session logs
└── storages/                  ← DSH KV storage service
```

| Table | Holds |
|---|---|
| `docindex_docs` | Document metadata (name, type, status, cost) |
| `docindex_trees` | Tree structure + cached source text, as JSON |
| `docindex_bm25` | BM25 warm cache, so restarts don't re-tokenize the corpus |

It uses Node's built-in `node:sqlite`, so there is no native module to build and the
plugin installs cleanly on any platform. DSH itself uses the same module for session
persistence and memory.

One file can hold several independent knowledge bases. Set `namespace: work` and
that base cannot see documents ingested under `personal`.

---

## Configuration

Everything has a working default, so the plugin is usable with no config at all. To
change something, restate the block on the plugin row in your profile's
`cordis.patch.yml`. A DSH patch replaces a row's config rather than merging it, so
include every field you care about:

```yaml
- id: dsh-docindex-lite
  name: 'dsh-docindex-lite'
  config:
    namespace: work
    defaultTopK: 8
    duplicateCheck: true
```

<details>
<summary><strong>All options</strong></summary>

**Storage**

| Option | Default | Meaning |
|---|---|---|
| `dbPath` | `<DSH_HOME>/docindex-lite/docindex_lite.sqlite` | KB file. Relative paths resolve against DSH home. `:memory:` for a throwaway KB. |
| `namespace` | `default` | Isolates independent knowledge bases inside one file. |
| `journalMode` | `wal` | Use `delete`/`truncate`/`persist` on network filesystems where WAL's shared memory does not work. |

**Ingest**

| Option | Default | Meaning |
|---|---|---|
| `summaryTokenThreshold` | `500` | Sections shorter than this keep their raw text instead of paying for an LLM summary. |
| `maxTokenNumEachNode` | `20000` | Split a section above this size. |
| `maxDocumentBytes` | `67108864` | Largest file the pipeline will read (64 MB). Also bounds what a `.docx` may declare inside its zip, and the base64 payload a page upload may send. |

**Retrieval**

| Option | Default | Meaning |
|---|---|---|
| `bm25FastTrackConfidence` | `0.8` | At or above this, trust BM25 and skip the reasoning walk. Lower it to reason more often (better recall, more LLM calls). |
| `defaultTopK` | `5` | Passages returned. |
| `maxRetrieveSteps` | `6` | Ceiling on reasoning-walk steps. |
| `contextTokenBudget` | `8000` | Soft budget for the assembled bundle. |

**Model routing**

| Option | Default | Meaning |
|---|---|---|
| `provider` / `model` | *the calling agent's route* | Pin ingestion to a specific (e.g. cheaper) model instead of following the session. |
| `inputPricePer1K` / `outputPricePer1K` | `0` | Set both to get USD rollups on ingest results. Token counts are always reported. |
| `minOutputTokens` | `2048` | Floor on DocIndex's own output budgets, for reasoning models that spend tokens before answering. Set `0` only on a non-reasoning model. |

**Knowledge-base page**

| Option | Default | Meaning |
|---|---|---|
| `enableUi` | `true` | Register the page's `/api/docindex-lite` route. |
| `maxUploadBytes` | `33554432` | Largest file the page may upload; index bigger ones by path. |
| `uploadDir` | beside the database | Where browser uploads are staged. |
| `graphMaxNodes` | `900` | Upper bound on section nodes per graph response. |

</details>

---

## What ingestion costs

Ingestion is where the money goes, and search is usually free.

- Markdown, plain text and small PDFs often cost nothing. Sections under
  `summaryTokenThreshold` keep their raw text and never reach the model.
- Large PDFs and DOCX files cost one small summary call per long section.
- Search costs nothing when BM25 is confident, and otherwise a handful of small
  branch-scoring calls.

DocIndex also makes one small call to describe a document the first time it is
indexed. Every ingest reports the tokens it used, and DSH meters usage centrally.

---

---

## Architecture

```
                          ┌─────────────── DSH plugin layer ───────────────┐
  6 tools ────────────────│  runtime.ts   lazy SQLite + shared DocIndex    │
                          │  dsh-llm-client.ts   DocIndexLLMClient over    │
                          │                      ctx.llm                   │
                          └───────────────────────┬────────────────────────┘
                                                  │
  INGEST                                          │            RETRIEVE
  ──────                                          ▼            ────────
  ParserRegistry                                               BM25Index
    ├─ MarkdownParser  ─┐                                        │ fast-track
    ├─ PdfjsParser      ├─→ ParserOutput ─→ TreeBuilder ─→       │ + keyword
    └─ DocxParser      ─┘   (pages,          (headings →         ▼ fallback
                             blocks)          hierarchy)     ReasoningRetriever
                                                  │            │ LLM branch
                                                  ▼            │ scoring
                                              Summarizer       ▼
                                              (LLM, leaves)  ContextAssembler
                                                  │          (token-budgeted
                                                  ▼           passages)
                                        ┌──────────────────────────────┐
                                        │  docindex_lite.sqlite        │
                                        │  docs · trees · bm25         │
                                        └──────────────────────────────┘
```

Two things follow from that shape.

`getDocumentStructure()` returns titles, node ids and summaries with the body text
stripped, and that is what the retriever reasons over. Full text is fetched only for
the nodes that win. Nothing media-specific exists in this half either: every parser
here produces text.

---

## Development

```sh
npm install
npm run build          # tsc → lib/ for the Host half, esbuild → lib/client.js
npm run typecheck
npm test               # storage, docx, duplicates, tools, page API, client bundle
```

The test suite runs fully offline against a real SQLite file with a stub model.

`package.json` pins the DSH runtime packages as devDependencies, which is what lets a
clean checkout build and test without a DSH profile. They stay dev-only: a plugin
installed into a profile resolves `@deepseek-ai/*` from the Host. What enforces that
is the profile's generated `pnpm-workspace.yaml` (`autoInstallPeers: false`), not the
`.npmrc` in this directory — npm reads that only when this checkout is the install
root, and it is not published.

**Layout**

```
src/
├── index.ts                  DSH plugin entry (name / inject / apply / Config)
├── kb-database.ts            SQLite open, schema, pragmas, version stamp
├── collections.ts            table names and the KB file location
├── types.ts                  domain types (DocNode, document rows…)
├── plugin/                   the DSH layer
│   ├── config.ts             schemastery config schema
│   ├── runtime.ts            lazy KB + shared DocIndex
│   ├── dsh-llm-client.ts     DocIndexLLMClient over ctx.llm
│   └── tools/                the 6 tools
└── docindex/                 the framework (storage-agnostic above SQLite)
    ├── bridge.ts             DocIndex.ingestDocument() / retrieve()
    ├── config/               tuning schema + LLM interface
    ├── ingest/
    │   ├── parsers/          markdown, pdfjs, docx
    │   ├── tree-builder.ts   heading → hierarchy + splitting
    │   ├── summarizer.ts     LLM summaries for leaves
    │   └── verify.ts         structure check for PDFs
    ├── retrieve/             bm25, reasoning walk, branch scorer, assembler
    └── storage/              SQLite adapter, BM25 cache
```

---

## Troubleshooting

**`docindex_search` returns nothing.** Run `docindex_status`. If `documents` is 0,
nothing has been ingested yet. If documents exist but searches come back empty,
check `docindex_list_documents` for a `status` other than `indexed`; the error
message is recorded on the row.

**"no extractable text: this looks like a scanned PDF".** That file is images of
pages rather than text, and this build has no OCR. Run OCR over it first, or use the
full `dsh-docindex` plugin.

**Ingest is refused as a duplicate.** The error names the stored document and the
similarity. That is a decision, not a failure: tell the user which document it
matches. `force: true` is for a deliberate revision.

**"over the 64 MB limit (maxDocumentBytes)".** The file is larger than the pipeline
will read into memory. Raise `maxDocumentBytes` if you trust it, or split it. A
`.docx` can hit the same limit without being large on disk, because a zip may
declare far more text than it weighs; that case is refused before anything is
inflated.

**A re-ingest failed, but search still finds the old version.** That is deliberate.
A failed re-ingest keeps the previous indexed document and records the error on its
row, so a bad file cannot quietly remove a good one. Fix the source and re-ingest,
or delete the document to drop the old version too.

**"No model route resolved".** Page actions need a model. Set `provider` and `model`
in the plugin config, or pick a default model in Settings. The agent tools take the
route from the session that calls them.

**"schema version N, which this build cannot read".** The KB file was written by a
different build of this plugin. Point `dbPath` at a new file, or delete the old one
and re-ingest.

---

## Credits

Built on the **DocIndex** framework, an all-TypeScript document indexing and
retrieval design (BM25 fast-track plus an autonomous reasoning walk over document
trees), itself a ground-up rewrite of PageIndex's ideas.

This repository adapts it for DeepSeek Harness with local SQLite storage in place of
MongoDB + GridFS, an injectable LLM seam so it runs on the host's configured model,
and a text-only ingest path. It is derived from the `dsh-docindex` plugin, whose
image, audio and video pipeline lives there rather than here. Both are MIT.

## License

MIT. See [LICENSE](./LICENSE).
