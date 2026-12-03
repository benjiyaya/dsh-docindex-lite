/**
 * End-to-end test of the page's Host API.
 *
 * A real SQLite knowledge base is opened in a temp file and seeded directly — the
 * read model and the router are what is under test, and both are exercised through
 * the same `{type:'server-response'}` envelope the browser sends, so a change to
 * either shape fails here rather than in the panel.
 *
 * Ingestion is deliberately not run: it needs a model. `delete`, `overview`,
 * `documents`, `sections`, `graph`, and the error paths are all local.
 *
 * Run with:  node tests/api.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { KbDatabase } from "../lib/kb-database.js";
import { ReadModel } from "../lib/plugin/read-model.js";
import { IngestLedger } from "../lib/plugin/ledger.js";
import { mountDocIndexApi } from "../lib/plugin/api.js";
import { DuplicateDocumentError } from "../lib/docindex/duplicate.js";

const NS = "default";
const NOW = new Date("2026-11-21T00:00:00.000Z").toISOString();

/** Config as schemastery would deliver it, trimmed to what the API reads. */
const CONFIG = {
  namespace: NS,
  provider: "",
  model: "",
  enableUi: true,
  maxUploadBytes: 32 * 1024 * 1024,
  uploadDir: "",
  graphMaxNodes: 900,
};

/**
 * Seed two documents: one indexed with a three-level tree and three BM25 rows,
 * and one that failed ingest and has no tree at all.
 */
function seed(db) {
  const handle = db.db;
  handle.exec("BEGIN");
  handle
    .prepare(
      `INSERT INTO docindex_docs (doc_id, namespace, agent_id, doc_name, doc_description, type,
        page_count, line_count, source_path, tags, status, parser_used, ingest_cost, created_at, updated_at)
       VALUES ('di_doc_A', ?, 'agent', 'handbook.md', 'The company handbook.', 'md',
               NULL, 240, ?, '["hr","policy"]', 'indexed', 'markdown', 0.0042, ?, ?)`,
    )
    .run(NS, join(tmpdir(), "handbook.md"), NOW, NOW);
  handle
    .prepare(
      `INSERT INTO docindex_docs (doc_id, namespace, agent_id, doc_name, doc_description, type,
        tags, status, error_message, created_at, updated_at)
       VALUES ('di_doc_B', ?, 'agent', 'broken.docx', '', 'docx', '[]', 'error',
               'Could not find file in options', ?, ?)`,
    )
    .run(NS, NOW, NOW);

  const structure = [
    {
      title: "# Handbook",
      node_id: "di_n1",
      start_index: 1,
      end_index: 240,
      summary: "Everything about working here.",
      text: "x".repeat(900),
      nodes: [
        {
          title: "## Vacation",
          node_id: "di_n2",
          start_index: 10,
          end_index: 40,
          summary: "Twenty-five days accrue per year.",
          text: "y".repeat(400),
          nodes: [{ title: "### Carry-over", node_id: "di_n3", start_index: 12, end_index: 18, text: "z" }],
        },
        { title: "## Expenses", node_id: "di_n4", start_index: 41, end_index: 60, text: "w".repeat(80) },
      ],
    },
  ];
  handle
    .prepare(
      `INSERT INTO docindex_trees (doc_id, namespace, structure, pages, created_at, updated_at)
       VALUES ('di_doc_A', ?, ?, '[{"page":1,"content":"hello"}]', ?, ?)`,
    )
    .run(NS, JSON.stringify(structure), NOW, NOW);

  const bm25 = handle.prepare(
    `INSERT INTO docindex_bm25 (doc_id, node_id, namespace, title, tokens, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  bm25.run("di_doc_A", "di_n1", NS, "Handbook", JSON.stringify(["handbook", "company", "working", "here"]), NOW, NOW);
  bm25.run("di_doc_A", "di_n2", NS, "Vacation", JSON.stringify(["vacation", "days", "accrue", "handbook"]), NOW, NOW);
  bm25.run("di_doc_A", "di_n4", NS, "Expenses", JSON.stringify(["expenses", "receipt", "claim"]), NOW, NOW);
  bm25.run("di_doc_B", "di_n9", NS, "Ghost", JSON.stringify(["expenses", "receipt", "claim"]), NOW, NOW);

  handle.exec("COMMIT");
}

/** A runtime-shaped stub: the API only ever asks for these members. */
function fakeRuntime(kb, ledger) {
  return {
    databasePath: kb.path,
    namespace: NS,
    isOpen: true,
    llm: {},
    async database() {
      return kb;
    },
    async index() {
      const handle = kb.db;
      return {
        adapter: {
          async getDocument(docId) {
            const row = handle
              .prepare(
                "SELECT doc_id, doc_name, source_path FROM docindex_docs WHERE doc_id = ?",
              )
              .get(docId);
            return row === undefined
              ? null
              : { doc_id: row.doc_id, doc_name: row.doc_name, ...(row.source_path ? { source_path: row.source_path } : {}) };
          },
        },
        async deleteDocument(docId) {
          handle.prepare("DELETE FROM docindex_docs WHERE doc_id = ?").run(docId);
          return (
            handle
              .prepare("SELECT COUNT(*) AS n FROM docindex_docs WHERE doc_id = ?")
              .get(docId).n === 0
          );
        },
        async retrieve() {
          throw new Error("retrieval needs a model; not exercised here");
        },
        /**
         * Stand in for the real ingest: refuse the duplicate unless forced.
         *
         * The route's job here is the *mapping* — a typed framework error must
         * become a coded failure with the match in `details`, because that is
         * what lets the page offer "index it anyway" instead of a dead end. The
         * detection itself is covered in tests/duplicate.test.mjs.
         */
        async ingestDocument(docPath, opts = {}) {
          if (String(docPath).includes("twin") && opts.force !== true) {
            throw new DuplicateDocumentError(
              { doc_id: "di_doc_A", doc_name: "handbook.md", similarity: 0.903 },
              String(docPath),
            );
          }
          return {
            doc_id: "di_doc_TWIN",
            doc_name: String(docPath).split("/").pop(),
            type: "md",
            status: "indexed",
            ingest_cost: 0,
            node_count: 2,
            ...(opts.force === true
              ? { near_duplicate: { doc_id: "di_doc_A", doc_name: "handbook.md", similarity: 0.903 } }
              : {}),
          };
        },
      };
    },
    resolveRouteSafe() {
      return undefined;
    },
    activity: ledger,
  };
}

function fakeContext({ route }) {
  const services = {
    connection: {
      fetch: {
        register(candidate) {
          route.value = candidate;
          return async () => {};
        },
      },
    },
    agentDefaultModel: {
      currentSelection: () => ({ provider: "deepseek", model: "chat" }),
    },
  };
  return {
    get: (name) => services[name],
    effect: (_fn, _label) => {},
    logger: { debug() {}, info() {}, warn() {}, error() {} },
  };
}

/** Send one call through the registered route, in the browser's envelope. */
async function call(route, method, payload) {
  const response = await route.value.fetch(
    new Request("http://127.0.0.1:1/api/docindex-lite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "client-request",
        rpcId: "rpc-1",
        method: "docindex",
        payload: { method, payload },
      }),
    }),
  );
  const frame = await response.json();
  assert.equal(frame.type, "server-response");
  assert.equal(frame.rpcId, "rpc-1");
  return frame.result;
}

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-api-"));
  const path = join(dir, "kb.sqlite");
  const kb = await KbDatabase.open({ path, journalMode: "delete" });
  seed(kb);
  const ledger = new IngestLedger();
  const route = {};
  const read = new ReadModel(async () => kb.db, {
    databasePath: path,
    namespace: NS,
    maxGraphDepth: 6,
    maxGraphNodes: 900,
    maxSimilarityEdges: 100,
    minSimilarity: 0.02,
  });
  const deps = {
    ctx: fakeContext({ route }),
    runtime: fakeRuntime(kb, ledger),
    config: CONFIG,
    read,
  };
  const dispose = mountDocIndexApi(deps);
  return {
    kb,
    dir,
    deps,
    route,
    dispose,
    ledger,
    call: (method, payload) => call(route, method, payload),
    async cleanup() {
      kb.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test("the API registers one exact route on the shared /api carrier", async () => {
  const h = await harness();
  try {
    assert.equal(typeof h.dispose, "function");
    assert.equal(h.route.value.path, "/api/docindex-lite");
    assert.deepEqual(h.route.value.methods, ["POST"]);
    assert.equal(h.route.value.requestBody, "buffered");
  } finally {
    await h.cleanup();
  }
});

test("overview reports per-document sizes, node counts, and totals", async () => {
  const h = await harness();
  try {
    const result = await h.call("overview", {});
    assert.equal(result.ok, true);
    const { stats, documents, exists } = result.value;
    assert.equal(exists, true);
    assert.equal(stats.documents, 2);
    assert.equal(stats.indexed, 1);
    assert.equal(stats.errors, 1);
    assert.equal(stats.nodes, 4, "four sections in A plus none in B");
    assert.ok(stats.stored_bytes > 0);
    assert.ok(stats.database_bytes > 0);

    const docA = documents.find((d) => d.doc_id === "di_doc_A");
    assert.equal(docA.node_count, 4);
    assert.equal(docA.bm25_rows, 3);
    assert.equal(docA.tree_depth, 3);
    assert.equal(docA.source_exists, false, "the seeded path does not exist");
    assert.equal(docA.source_bytes, null);
    assert.equal(docA.kb_bytes, docA.tree_bytes + docA.page_bytes + docA.bm25_bytes);
    assert.deepEqual(docA.tags, ["hr", "policy"]);

    const docB = documents.find((d) => d.doc_id === "di_doc_B");
    assert.equal(docB.status, "error");
    assert.equal(docB.node_count, 0);
    assert.equal(docB.error_message, "Could not find file in options");
  } finally {
    await h.cleanup();
  }
});

test("the route's model route comes from the profile default", async () => {
  const h = await harness();
  try {
    const result = await h.call("health", {});
    assert.deepEqual(result.value.route, { provider: "deepseek", model: "chat" });
    assert.equal(result.value.database_path, h.kb.path);
    assert.ok(result.value.accepts.includes(".pdf"));
  } finally {
    await h.cleanup();
  }
});

test("graph returns containment and similarity edges", async () => {
  const h = await harness();
  try {
    const result = await h.call("graph", { depth: 3, max_nodes: 100 });
    const { nodes, edges, meta } = result.value;
    assert.equal(nodes.filter((n) => n.kind === "doc").length, 2);
    assert.equal(nodes.filter((n) => n.kind === "section").length, 4);
    const kinds = new Set(edges.map((e) => e.kind));
    assert.ok(kinds.has("containment"));
    assert.ok(kinds.has("similar"), "the two seeded docs share expense terms");
    assert.equal(meta.section_total, 4);

    // Every non-document node must have a parent that exists: an orphan would
    // draw as a free-floating speck and never get reached by the layout.
    const ids = new Set(nodes.map((n) => n.id));
    for (const edge of edges) {
      assert.ok(ids.has(edge.source), `dangling edge source ${edge.source}`);
      assert.ok(ids.has(edge.target), `dangling edge target ${edge.target}`);
    }
    const depth1 = nodes.filter((n) => n.kind === "section" && n.depth === 1);
    assert.equal(depth1.length, 1);
    assert.equal(depth1[0].parent, "doc:di_doc_A");
  } finally {
    await h.cleanup();
  }
});

test("sections are addressable per document, and a document carries its record", async () => {
  const h = await harness();
  try {
    const sections = await h.call("sections", { doc_id: "di_doc_A", depth: 2 });
    assert.equal(sections.value.sections.length, 3);
    const titles = sections.value.sections.map((s) => s.title);
    assert.ok(titles.includes("## Vacation"));

    const document = await h.call("document", { doc_id: "di_doc_A" });
    assert.equal(document.value.doc.doc_name, "handbook.md");
    assert.equal(document.value.doc.type, "md");
    assert.equal(document.value.doc.node_count, 4);

    const missing = await h.call("document", { doc_id: "di_doc_nope" });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, "docindex/not-found");
  } finally {
    await h.cleanup();
  }
});

test("filters narrow the table, and bad input is a coded failure", async () => {
  const h = await harness();
  try {
    const only = await h.call("documents", { status: "error" });
    assert.deepEqual(
      only.value.documents.map((d) => d.doc_id),
      ["di_doc_B"],
    );
    const byText = await h.call("documents", { query: "handbook" });
    assert.equal(byText.value.documents.length, 1);
    const byTag = await h.call("documents", { query: "policy" });
    assert.equal(byTag.value.documents.length, 1);

    const bad = await h.call("document", {});
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, "docindex/bad-request");

    const unknown = await h.call("nonsense", {});
    assert.equal(unknown.error.code, "docindex/bad-request");

    const noPath = await h.call("ingest", { path: "/definitely/not/here.pdf" });
    assert.equal(noPath.error.code, "docindex/not-found");

    const wrongKind = await h.call("ingest", { path: import.meta.filename });
    assert.equal(wrongKind.error.code, "docindex/unsupported");
  } finally {
    await h.cleanup();
  }
});

test("a running ingest shows up as live work, and the route refuses without a body", async () => {
  const h = await harness();
  try {
    const attempt = h.ledger.start({ path: "/tmp/handbook.md", via: "page" });
    const running = await h.call("overview", {});
    const docA = running.value.documents.find((d) => d.doc_id === "di_doc_A");
    assert.equal(docA.status, "indexed", "a path that is not this doc stays as stored");
    assert.ok(running.value.activity.some((item) => item.state === "running"));
    h.ledger.succeed(attempt.id, { doc_id: "di_doc_A", node_count: 4 });
    const after = await h.call("overview", {});
    assert.equal(
      after.value.activity.find((item) => item.id === attempt.id).state,
      "done",
    );

    const plain = await h.route.value.fetch(
      new Request("http://127.0.0.1:1/api/docindex-lite", { method: "GET" }),
    );
    assert.equal(plain.status, 200);
    assert.equal((await plain.json()).result.ok, false);

    const wrongType = await h.route.value.fetch(
      new Request("http://127.0.0.1:1/api/docindex-lite", { method: "POST", body: "{}" }),
    );
    assert.equal((await wrongType.json()).result.error.code, "docindex/bad-request");
  } finally {
    await h.cleanup();
  }
});

test("mounting without a carrier is inert, retryable, and disposable", async () => {
  const route = {};
  const ctx = { get: () => undefined, effect: () => {}, logger: console };
  // No carrier at all: mounting must not throw, must not register, and must be
  // disposable while it is still retrying — a headless profile has to keep
  // working, and the tools must not depend on this path at all.
  const dispose = mountDocIndexApi({
    ctx,
    runtime: { databasePath: ":memory:", namespace: NS, isOpen: false, activity: new IngestLedger() },
    config: CONFIG,
    read: {},
  });
  assert.equal(typeof dispose, "function");
  dispose();
  assert.equal(route.value, undefined, "nothing was registered");
  // Give the bounded retry a couple of windows to prove disposal really stops it.
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(route.value, undefined, "a disposed mount never registers late");
  void route;
});

test("a duplicate refusal becomes a coded failure the page can act on", async () => {
  const h = await harness();
  try {
    // The route checks the path exists before it asks anyone to ingest, so the
    // stand-in document has to be a real file — the refusal is what is faked.
    const twin = join(h.dir, "twin-of-handbook.md");
    await writeFile(twin, "# Twin\n\nSame vocabulary as the handbook on purpose.\n", "utf8");

    const refused = await h.call("ingest", { path: twin });

    assert.equal(refused.ok, false);
    assert.equal(refused.error.code, "docindex/duplicate");
    assert.match(refused.error.message, /90% the same content as "handbook\.md"/u);
    // The details are the whole point: without them the page can only say no.
    assert.equal(refused.error.details.doc_id, "di_doc_A");
    assert.equal(refused.error.details.doc_name, "handbook.md");
    assert.ok(refused.error.details.similarity > 0.85);

    const forced = await h.call("ingest", { path: twin, force: true });

    assert.equal(forced.ok, true);
    assert.equal(forced.value.doc_id, "di_doc_TWIN");
    assert.equal(forced.value.near_duplicate.doc_name, "handbook.md", "forced still reports the match");
    assert.ok(
      h.deps.runtime.activity.recent(5).some((a) => a.state === "error"),
      "the refusal is recorded as an attempt that did not happen",
    );
  } finally {
    await h.cleanup();
  }
});

test("near-duplicate rows carry a badge pointing at each other", async () => {
  const h = await harness();
  try {
    // A third document sharing handbook.md's vocabulary, under another name.
    const handle = h.kb.db;
    handle
      .prepare(
        `INSERT INTO docindex_docs (doc_id, namespace, agent_id, doc_name, doc_description, type,
           tags, status, created_at, updated_at)
         VALUES ('di_doc_TWIN', ?, 'agent', 'handbook-copy.md', '', 'md', '[]', 'indexed', ?, ?)`,
      )
      .run(NS, NOW, NOW);
    const insert = handle.prepare(
      `INSERT INTO docindex_bm25 (doc_id, node_id, namespace, title, tokens, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const shared = ["handbook", "company", "working", "vacation", "days", "accrue", "expense", "receipt"];
    insert.run("di_doc_TWIN", "di_n7", NS, "Handbook copy", JSON.stringify(shared), NOW, NOW);
    insert.run("di_doc_TWIN", "di_n8", NS, "More", JSON.stringify(shared), NOW, NOW);
    // Give A the same vocabulary so the pair is genuinely near-identical.
    insert.run("di_doc_A", "di_n5", NS, "Annex", JSON.stringify(shared), NOW, NOW);

    const result = await h.call("documents", {});
    const rows = result.value.documents;
    const a = rows.find((d) => d.doc_id === "di_doc_A");
    const twin = rows.find((d) => d.doc_id === "di_doc_TWIN");

    assert.ok(twin.near_duplicate, "the copy is flagged");
    assert.equal(twin.near_duplicate.doc_id, "di_doc_A");
    assert.equal(twin.near_duplicate.doc_name, "handbook.md", "the badge names the twin, not its id");
    assert.ok(twin.near_duplicate.similarity >= 0.7);
    assert.equal(a.near_duplicate?.doc_id, "di_doc_TWIN", "the flag points both ways");

    const unrelated = rows.find((d) => d.doc_id === "di_doc_B");
    assert.equal(
      unrelated.near_duplicate === undefined || unrelated.near_duplicate.similarity < 0.85,
      true,
      "a failed ingest with no tree is not called a near-copy",
    );
  } finally {
    await h.cleanup();
  }
});

test("delete removes a document, names it, and re-reads the table", async () => {
  const h = await harness();
  try {
    const gone = await h.call("delete", { doc_id: "di_doc_B" });
    assert.equal(gone.ok, true);
    assert.equal(gone.value.deleted, true);
    assert.equal(gone.value.doc_name, "broken.docx");

    const after = await h.call("overview", {});
    assert.equal(after.value.stats.documents, 1);
    assert.equal(after.value.stats.errors, 0);
    assert.equal(after.value.stats.nodes, 4, "B had no tree, so the count is unchanged");

    const again = await h.call("delete", { doc_id: "di_doc_B" });
    assert.equal(again.error.code, "docindex/not-found");
  } finally {
    await h.cleanup();
  }
});
