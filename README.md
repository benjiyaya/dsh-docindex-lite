# dsh-docindex-lite

**A local, vectorless RAG knowledge base for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — text documents only.**

Give your DSH agent a memory it can actually cite. Drop in PDFs, Markdown,
notes and Word files; ask questions in plain language; get back passages that
name the document and the section they came from.

```
You:  index the handbook, then tell me the vacation policy

DSH:  → docindex_ingest_document  handbook.pdf   … 84 nodes indexed
      → docindex_search           "vacation policy"

      Employees accrue twenty-five days of paid vacation per calendar year.
      — handbook.pdf › Benefits › Vacation Policy
```

No vector database. No embedding model. No MongoDB. No second API key. No vision
model, and nothing to OCR.

---

## Why a text-only build?

The full `dsh-docindex` plugin also ingests images, audio and video. That path
needs a vision-capable model (and, for video, FFmpeg plus an optional speech
endpoint). Plenty of people run DSH
against a model that cannot see at all — a local text model on a laptop, a
private endpoint, a small quantised build — and for them those features are not
an option to skip, they are a wall at install time.

This build is the same knowledge base with that wall removed:

- **Text only, honestly.** PDF (with a text layer), `.md`, `.markdown`, `.txt`,
  `.docx`. A scanned PDF is refused with a message that says why, instead of
  being indexed as an empty document.
- **No OCR, no vision, no FFmpeg.** `tesseract.js`, the image pipeline and the
  media toolchain are not in the dependency list — not disabled, absent.
- **One ingest tool instead of three.** Format-picking is a decision nobody
  should have to get wrong.
- **Its own database and its own page.** `<DSH_HOME>/docindex-lite/` and
  `/api/docindex-lite`, so it cannot collide with the full plugin's files.

If you do want figures, screenshots, recordings and timestamps searchable, the
full plugin is the right tool — this one is deliberately not that.

---

## Why "vectorless"?

Most RAG stacks chop documents into fixed-size chunks, embed them, and hope
cosine similarity finds the right one. That buys fuzzy matching and costs you
structure: a chunk has no idea what section it came from, retrieval quality is a
similarity threshold you tune by feel, and you need an embedding model plus a
vector store running somewhere.

DocIndex keeps the document's own shape instead:

1. **Parse into a tree.** Headings become a hierarchy — the same one a human sees
   in the table of contents. Each leaf keeps its real text; each node gets a
   one-line LLM summary.
2. **BM25 first.** Classic lexical ranking answers the easy majority of queries
   in milliseconds, with a confidence score.
3. **Reason when BM25 is unsure.** Below the confidence threshold, the retriever
   *walks the tree*: it reads the section summaries at one level, asks the model
   which branch is likely to hold the answer, descends, and repeats.
4. **Assemble.** Winning sections are fetched in full and packed into a token
   budget, with breadcrumbs.

What you get from that: results carry provenance (`document › section ›
subsection`), there is no index to rebuild and no threshold to tune, and the
whole thing runs on the model you already have configured.

The trade-off is honest: pure lexical matching is weaker at pure synonym search
than embeddings are. The tree walk is what covers that gap — at the cost of a few
LLM calls when BM25 is not confident.

---

## Requirements

| | |
|---|---|
| **Node.js** | ≥ 22.5 (for the built-in `node:sqlite`) |
| **DSH** | a profile with `@deepseek-ai/dsh-base` ≥ `0.1.0-rc.5` |
| **A model** | whatever DSH is already routed to. It only ever has to read and write text. |

There is nothing else to install. The knowledge base is one SQLite file, and the
parsers (`pdfjs-dist`, `mammoth`) come with the plugin.

---

## Install

```sh
dsh plugin --profile web add github:<you>/dsh-docindex-lite
dsh plugin --profile web add /path/to/dsh-docindex-lite     # local checkout
```

Then **restart DSH once**. The plugin declares `dsh.bundle.patch`, so DSH adds it
to the profile's layer stack automatically; verify with:

```sh
dsh --profile web --dump-config | grep -A1 dsh-docindex-lite
```

The build output (`lib/`) is committed, so installing from Git needs no build
step.

> **Install this *or* `dsh-docindex`, not both.** Their files and page routes are
> separate, but both register the same `docindex_*` tool names.

---

## The tools

| Tool | What it does |
|---|---|
| `docindex_ingest_document` | Add a `.pdf` / `.md` / `.markdown` / `.txt` / `.docx` file. |
| **`docindex_search`** | **The retrieval entry point.** Ask a natural-language question, get citable passages back. |
| `docindex_list_documents` | What is in the knowledge base, with `doc_id`s. |
| `docindex_get_document` | One document's section tree with summaries, or one section's full text. |
| `docindex_delete_document` | Remove a document and everything derived from it. |
| `docindex_status` | Where the database is and what it holds. |

Ingestion is idempotent: re-ingesting the same path **updates that document in
place** rather than creating a duplicate, so re-running is always safe.

---

## The knowledge-base page

Install the bundle and the plugin adds one entry to the left sidebar — **Knowledge
base** — that opens DocIndex in the main panel. It reads the same SQLite file the
tools write, so there is nothing to sync and no second source of truth.

**Documents.** One row per document: ingest status, kind, parser, cost, the section
count, and two different sizes. *Source file* is what the file on disk weighs right
now — including whether it still exists. *Stored in KB* is what the knowledge base
keeps for that document, split into tree JSON, cached page text and BM25 rows,
drawn as a stacked bar. A document that is still being indexed shows a live
elapsed timer, whether the agent started it or you did from this page.

Drag files onto the table, pick them with the button, or index a path on this
machine. An upload is staged beside the knowledge base
(`<DSH_HOME>/docindex-lite/uploads/`) and kept, so the row still has a real source
file to re-index from. Clicking a row opens its record and its full outline.

**Knowledge graph.** Documents are spheres coloured by kind, their sections hang
off them as branches, and documents whose contents overlap are joined by a dashed
edge. The similarity edges are computed from the BM25 term cache with tf-idf
cosine — no embeddings, no extra model calls, nothing stored. Drag to orbit,
scroll to zoom, click to inspect, double-click to fly to a document; depth, node
budget, and edge kinds are live controls.

The renderer is a perspective projection and force layout on a 2D canvas, written
for this page. A plugin bundle can only import what the shell's module table
provides, so three.js would mean vendoring a few hundred kilobytes or fetching a
script off a CDN past the page's content security policy — and neither buys
anything for a few hundred nodes.

**Test retrieval.** The query `docindex_search` makes, shown next to the documents
it draws on. An ingest that reports "indexed" only proves the pipeline ran; this
is how you check it was any good.

### How the page talks to the Host

One route on DSH's own authenticated `/api` carrier: `POST /api/docindex-lite`,
taking `{method, payload}` operations and answering JSON. The page never opens a
port, never needs its own credentials, and works on any carrier the shell
supports. Setting `enableUi: false` removes the route and leaves the tools alone,
which is the right shape for a headless profile.

The browser half is a single bundled file, `lib/client.js`, built by
`scripts/build-client.mjs` from `src/client/`. It registers a `sidebar.panellist`
entry and the matching keyed `main` panel under the id `docindex-lite`.

---

## Duplicate detection

Before anything is spent, DocIndex asks one question the pipeline used to skip:
**is this already in here?**

Every section in the base keeps its tokenized title and body in the BM25 cache,
so a document's term profile is a cheap indexed read — no embeddings, no model
call. The freshly parsed text is compared against those profiles by tf-idf
cosine, and the outcome depends on where it lands:

| Similarity | What happens |
| --- | --- |
| ≥ `duplicateRefuseThreshold` (0.85) | the ingest is **refused**, nothing is written, no model is called; pass `force: true` to index anyway |
| warn … refuse | indexed, and the result reports the match; the page badges the row |
| < `duplicateWarnThreshold` (0.70) | indexed silently |

Measured, on real documents, comparing freshly parsed text against a stored
profile:

```
 99.4%  identical text under another name        → refused
 89.1%  same text plus one new section           → refused
 90.3%  a .docx vs the .md it was generated from  → refused   ← the case that motivated this
 79.5%  a heavy paraphrase                        → indexed, flagged
 60.2%  two screenshots of the same app           → indexed, silent
 49.6%  a deck rendered to PDF vs its Markdown    → indexed, silent
 18.6%  unrelated papers                          → indexed, silent
```

The bands sit where the measurements put them: everything a person would call
"the same document" is above 0.85, and the highest genuinely unrelated pair seen
is 0.60. A refusal also **undoes its own bookkeeping** — the metadata row an
ingest opens is removed (or, for a re-ingest of an existing path, restored to its
previous status), so saying no never leaves a document stranded in `indexing`.

Re-ingesting the same path is never a duplicate of itself: that row is excluded
from the comparison, which is what keeps "update this document in place" working.

---

## How it stores things

One SQLite file, by default at `<DSH_HOME>/docindex-lite/docindex_lite.sqlite`.
The knowledge base gets its own directory, the same way DSH stores NCL memory in
`<DSH_HOME>/ncl/ncl-memory.db` — deliberately *not* `storages/`, which is the KV
storage service's managed root. Copy the file to move your knowledge base; delete
it to start over.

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

It uses Node's built-in `node:sqlite` — no native module, so the plugin installs
cleanly on any platform. This is also what DSH itself uses for session
persistence and memory.

**Namespaces.** One file can hold several independent knowledge bases. Set
`namespace: work` and that KB cannot see documents ingested under `personal`.

---

## Configuration

Everything has a working default; the plugin is usable with no config at all. To
change something, restate the block on the plugin row in your profile's
`cordis.patch.yml` — a DSH patch **replaces** a row's config rather than merging
it, so include every field you care about:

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

## Cost, honestly

Ingestion is where the money goes; search is usually free.

- **Markdown / text / small PDFs** — often ~zero. Sections under
  `summaryTokenThreshold` keep their raw text and never reach the model.
- **Large PDFs / DOCX** — one small summary call per long section.
- **Search** — BM25 only (free) when confident; otherwise a handful of small
  branch-scoring calls.

DocIndex also makes one small call to describe a document the first time it is
indexed. Every ingest reports the tokens it actually consumed, and DSH meters
usage centrally, so nothing is hidden.

---

## Using the framework without DSH

The DocIndex core is independent of the plugin layer and works as a plain library
against any OpenAI-compatible endpoint:

```ts
import {
  KbDatabase,
  DocIndex,
  OpenAICompatibleLLMClient,
} from "dsh-docindex-lite";

const kb = await KbDatabase.open({ path: "./kb.sqlite" });

const di = new DocIndex({
  kb,
  namespace: "default",
  llm: new OpenAICompatibleLLMClient({
    apiKey: process.env.API_KEY!,
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
  }),
});

await di.warmStart();                       // rehydrate BM25 from the file
await di.ingestDocument("./handbook.pdf");
await di.ingestDocument("./notes.md");

const { passages } = await di.retrieve("what is the warranty period?");
for (const p of passages) {
  console.log(p.doc_name, "›", p.breadcrumbs.join(" › "));
  console.log(p.text);
}

kb.close();
```

`DocIndexLLMClient` is an interface — implement it to point DocIndex at any model
backend. That is exactly how the DSH plugin backs it with `ctx.llm`.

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

Two properties worth calling out:

- **Lazy loading is structural.** `getDocumentStructure()` returns titles,
  node ids and summaries with all body text stripped — that is what the retriever
  reasons over. Full text is fetched only for the nodes that actually win.
- **Nothing modality-specific exists.** No parser here knows about pixels,
  keyframes or ffmpeg; every document is text from the first line of code.

---

## Development

```sh
npm install
npm run build          # tsc → lib/ for the Host half, esbuild → lib/client.js
npm run typecheck
npm test               # storage, docx, duplicates, tools, page API, client bundle
```

The test suite runs fully offline against a real SQLite file with a stub model.

`package.json` pins the DSH runtime packages as **devDependencies** so a clean
checkout can build and test without a DSH profile. They are dev-only — a plugin
installed into a profile resolves `@deepseek-ai/*` from the Host, which is what
`.npmrc` (and `legacy-peer-deps`) is there to guarantee.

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

**`docindex_search` returns nothing.** Run `docindex_status`. If `documents` is
0, nothing has been ingested yet. If documents exist but searches come back
empty, check `docindex_list_documents` for a `status` other than `indexed` — the
error message is recorded on the row.

**"no extractable text: this looks like a scanned PDF".** That file is images of
pages, not text, and this build has no OCR by design. Run OCR over it first, or
use the full `dsh-docindex` plugin.

**Ingest is refused as a duplicate.** The error names the stored document and the
similarity. That is a decision, not a failure: tell the user which document it
matches. `force: true` is for a deliberate revision.

**"No model route resolved".** Page actions need a model: set `provider` and
`model` in the plugin config, or pick a default model in Settings. The agent
tools take the route from the session that calls them.

**"schema version N, which this build cannot read".** The KB file was written by
a different build of this plugin. Point `dbPath` at a new file, or delete the old
one and re-ingest.

---

## Credits

Built on the **DocIndex** framework — an all-TypeScript document indexing and
retrieval design (BM25 fast-track plus an autonomous reasoning walk over document
trees), itself a ground-up rewrite of PageIndex's ideas.

This repository adapts it for DeepSeek Harness with local SQLite storage in place
of MongoDB + GridFS, an injectable LLM seam so it runs on the host's configured
model, and a text-only ingest path. It is derived from the `dsh-docindex` plugin,
whose image, audio and video pipeline lives there rather than here. Both are MIT.

## License

MIT — see [LICENSE](./LICENSE).
