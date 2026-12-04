# DocIndex Lite knowledge base

A **local, vectorless RAG knowledge base for text documents** in DeepSeek
Harness, plus a page in the left sidebar for looking at what it holds.

Ingest PDFs, Markdown, notes and Word files; ask questions over them from any
session; and open the page to see the file table, the storage each document
occupies, and the whole base as a 3D graph.

## What it does

**Six agent tools**

| Tool | Purpose |
| --- | --- |
| `docindex_ingest_document` | PDF, Markdown, text, DOCX → parsed into a heading hierarchy, each section summarised |
| `docindex_search` | A question in natural language → citable passages with document → section provenance |
| `docindex_list_documents` | What is in the base, with doc_ids |
| `docindex_get_document` | One document's outline, or one section's full text |
| `docindex_delete_document` | Remove a document, its tree, and its index rows |
| `docindex_status` | The database path, document count, and indexed sections |

**No vectors.** Retrieval runs BM25 for the easy majority of queries and an
LLM-guided walk of each document's section tree when BM25 is not decisive. There is
no embedding model to run, no index to rebuild, and no similarity threshold to
tune.

**No services.** The knowledge base is one SQLite file under
`<DSH_HOME>/docindex-lite/`, managed with Node's built-in `node:sqlite`. Copy it,
back it up, or delete it.

**No extra credentials.** Summarisation and branch scoring run on the model you
already selected, through DSH's own LLM service.

**No vision model, no OCR, no FFmpeg.** This build ingests text only. A scanned
PDF is refused with a message that says why rather than being indexed empty.

## The page

The sidebar entry opens the knowledge base in the main panel. It talks to the
plugin over DSH's authenticated `/api` carrier at `POST /api/docindex-lite`, so it
works wherever the GUI does and opens no additional port.

### Documents

One row per document, with the numbers that actually describe it:

- **Status** — indexed, indexing (with a live elapsed timer, including work an agent
  started from the other direction), or failed with the stored error.
- **Nodes** — sections in the tree the retriever reasons over, and how many of them
  are cached for BM25. Those are different counts and the table shows both.
- **Stored in KB** — the document's own footprint inside the database, split into
  tree, cached page text and BM25 rows, drawn as a stacked bar.
- **Source file** — what the file on disk weighs right now, and whether it is still
  there at all.

Drag files onto the table, pick them with the file button, or index a path on this
machine. An upload is staged beside the knowledge base
(`<DSH_HOME>/docindex-lite/uploads/`) and left there, so the row keeps a real
source path you can re-index from; delete the document in the page if you want
both gone. Clicking a row opens its record and outline.

### Knowledge graph

The same base drawn in 3D: documents as glowing spheres coloured by kind, their
sections as the branches hanging off them. Documents whose contents overlap are
linked by a dashed edge.

Drag to orbit, scroll to zoom, click a node to inspect it, double-click to fly to
its document. Depth, node budget, and which edge kinds to draw are all live
controls. The renderer is a hand-rolled perspective projection and force layout on
an ordinary 2D canvas — no three.js, no CDN script, no WebGL context to lose.

### Test retrieval

The query `docindex_search` makes, in front of the documents it draws on — the only
way to tell whether an ingest was any good.

## Installing

The plugin needs a DSH profile with a web carrier for the page; the agent tools work
anywhere.

```sh
dsh plugin --profile web add dsh-docindex-lite
```

Then restart, or enable **DocIndex knowledge base** in Settings → Plugins. Every
setting has a working default, so no configuration is required to start.

Install this **or** the full `dsh-docindex` plugin, not both: their files and
routes are separate, but both register the same `docindex_*` tool names.

### Options

Restate the whole block on the plugin's row in your profile's `cordis.patch.yml` —
a patch replaces a row's config, it does not merge:

```yaml
- id: dsh-docindex-lite
  name: 'dsh-docindex-lite'
  config:
    namespace: work
    defaultTopK: 8
    enableUi: true
    maxUploadBytes: 33554432
    graphMaxNodes: 900
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `dbPath` | `<DSH_HOME>/docindex-lite/docindex_lite.sqlite` | The knowledge-base file |
| `namespace` | `default` | Several independent bases in one file |
| `duplicateCheck` | `true` | Ask "is this already in here?" before indexing |
| `duplicateRefuseThreshold` | `0.85` | Similarity at or above which an ingest is refused |
| `duplicateWarnThreshold` | `0.7` | Similarity at or above which the match is reported |
| `enableUi` | `true` | Register the page's `/api/docindex-lite` route |
| `maxUploadBytes` | `33554432` | Largest file the page may upload; index bigger ones by path |
| `uploadDir` | beside the database | Where browser uploads are staged |
| `graphMaxNodes` | `900` | Upper bound on section nodes per graph response |
| `maxDocumentBytes` | `67108864` | Largest file the pipeline reads; also caps a `.docx`'s declared zip contents |
| `provider` / `model` | unset | Pin DocIndex's model calls instead of following the session |
| `minOutputTokens` | `2048` | Output-budget floor for reasoning models |

`enableUi: false` leaves the page with nothing to read and the tools untouched,
which is the right setting for a headless or CLI profile.

## Building from source

```sh
npm install
npm run build     # tsc for the Host half, esbuild for lib/client.js
npm test          # storage, docx, duplicates, plugin tools, page API, browser bundle
```

The client bundle imports only what the shell's module table provides, so React is
never bundled twice — and never imported by a plugin at all in the Host half.

## Privacy

Everything stays on this machine. Document text is sent to the model you have
configured only when DocIndex summarises a section, scores a branch, or describes a
document; retrieval that BM25 settles costs no model call at all. No image, audio
or video data is ever read.
