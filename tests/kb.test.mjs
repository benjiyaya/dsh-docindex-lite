/**
 * End-to-end smoke test for the DocIndex knowledge base.
 *
 * Runs the whole ingest → store → index → retrieve path against a real SQLite
 * file with a stub model, so it exercises the storage layer and the retrieval
 * pipeline without needing network access or an API key.
 *
 * Run with:  node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KbDatabase } from "../lib/kb-database.js";
import { DocIndex } from "../lib/docindex/bridge.js";

/**
 * A deterministic stand-in for a model.
 *
 * Summaries echo a prefix of the text, which is enough for BM25 to have
 * something to score, and branch scores are keyword overlap. That keeps the test
 * hermetic while still driving every code path the real client would.
 */
class StubLlm {
  calls = 0;

  async complete({ prompt }) {
    this.calls += 1;
    // Branch scoring asks for a JSON array of {i, score}. Answer plausibly.
    if (prompt.includes("score") && prompt.includes("[")) {
      const count = (prompt.match(/^\s*\d+[.:)]/gm) ?? []).length || 1;
      const scored = Array.from({ length: count }, (_, i) => ({ i, score: 0.5 }));
      return { content: JSON.stringify(scored), cost: 0 };
    }
    return { content: "Stub summary of the section.", cost: 0 };
  }


}

/** Build a temporary workspace with a KB and some source documents. */
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-test-"));
  const kb = await KbDatabase.open({ path: join(dir, "kb.sqlite") });
  const index = new DocIndex({
    kb,
    namespace: "test",
    llm: new StubLlm(),
    config: {},
  });
  await index.warmStart();
  return {
    dir,
    kb,
    index,
    async cleanup() {
      kb.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test("opens a fresh knowledge base and reports empty stats", async () => {
  const f = await fixture();
  try {
    assert.equal(f.kb.healthCheck(), true);
    const stats = f.kb.stats();
    assert.deepEqual(stats, { docs: 0, nodes_cached: 0 });
    assert.deepEqual(await f.index.adapter.listDocuments(), []);
  } finally {
    await f.cleanup();
  }
});

test("ingests markdown, stores a tree, and retrieves a passage", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(
      doc,
      [
        "# Company Handbook",
        "",
        "## Vacation Policy",
        "",
        "Employees accrue twenty-five days of paid vacation per calendar year.",
        "Unused vacation days may be carried over into the first quarter.",
        "",
        "## Expense Reimbursement",
        "",
        "Submit receipts within thirty days. Meals are capped at sixty dollars.",
        "",
        "## Warranty Terms",
        "",
        "Hardware carries a thirty-six month warranty from the purchase date.",
        "",
      ].join("\n"),
      "utf-8",
    );

    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");
    assert.equal(result.type, "md");
    assert.ok(result.node_count >= 4, `expected >=4 nodes, got ${result.node_count}`);

    // Metadata landed.
    const docs = await f.index.adapter.listDocuments();
    assert.equal(docs.length, 1);
    assert.equal(docs[0].doc_name, "handbook.md");
    assert.equal(docs[0].status, "indexed");

    // The tree is queryable and text was materialized onto leaves.
    const structure = await f.index.adapter.getDocumentStructureFull(result.doc_id);
    assert.ok(structure && structure.length > 0);
    const leafTexts = [];
    const walk = (nodes) => {
      for (const n of nodes) {
        if (!n.nodes?.length) leafTexts.push(n.text ?? "");
        else walk(n.nodes);
      }
    };
    walk(structure);
    assert.ok(
      leafTexts.some((t) => t.includes("twenty-five days")),
      "expected leaf text to carry the source content",
    );

    // The lazy view must not carry `text` — that is what keeps the retriever's
    // tree walk cheap. (Short nodes legitimately keep their raw text as their
    // *summary*, so we assert on the absence of the field, not of the content.)
    const lazy = await f.index.adapter.getDocumentStructure(result.doc_id);
    const lazyNodes = [];
    const collect = (nodes) => {
      for (const n of nodes) {
        lazyNodes.push(n);
        if (n.nodes?.length) collect(n.nodes);
      }
    };
    collect(lazy);
    assert.ok(lazyNodes.length > 0);
    assert.ok(
      lazyNodes.every((n) => !("text" in n)),
      "lazy structure must strip the text field from every node",
    );
    assert.ok(
      lazyNodes.every((n) => !("bm25_tokens" in n)),
      "lazy structure must strip cached tokens",
    );

    // Retrieval returns a usable passage.
    const retrieved = await f.index.retrieve("How much vacation do employees get?", {
      topK: 3,
    });
    assert.ok(retrieved.passages.length > 0, "expected at least one passage");
    const joined = retrieved.passages.map((p) => p.text).join("\n");
    assert.ok(
      joined.includes("twenty-five days"),
      `expected the vacation passage, got: ${joined.slice(0, 300)}`,
    );
    assert.equal(retrieved.passages[0].doc_name, "handbook.md");
  } finally {
    await f.cleanup();
  }
});

test("re-ingesting the same path updates in place instead of duplicating", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "notes.md");
    await writeFile(doc, "# Notes\n\n## Alpha\n\nFirst revision content.\n", "utf-8");
    const first = await f.index.ingestDocument(doc);
    assert.equal(first.status, "indexed");

    await writeFile(doc, "# Notes\n\n## Alpha\n\nSecond revision content.\n", "utf-8");
    const second = await f.index.ingestDocument(doc);
    assert.equal(second.status, "indexed");
    assert.equal(second.doc_id, first.doc_id, "doc_id should be reused");

    const docs = await f.index.adapter.listDocuments();
    assert.equal(docs.length, 1, "re-ingest must not create a second document");
  } finally {
    await f.cleanup();
  }
});

test("BM25 warm cache survives a reopen of the database file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "docindex-warm-"));
  const path = join(dir, "kb.sqlite");
  try {
    const doc = join(dir, "spec.md");
    await writeFile(
      doc,
      "# Spec\n\n## Retention\n\nLogs are retained for ninety days.\n",
      "utf-8",
    );

    // First process: ingest.
    {
      const kb = await KbDatabase.open({ path });
      const index = new DocIndex({
        kb,
        namespace: "test",
        llm: new StubLlm(),

      });
      await index.warmStart();
      const r = await index.ingestDocument(doc);
      assert.equal(r.status, "indexed");
      assert.ok(kb.stats().nodes_cached > 0, "BM25 rows should be cached");
      kb.close();
    }

    // Second process: warm start alone must rehydrate the index.
    {
      const kb = await KbDatabase.open({ path });
      const index = new DocIndex({
        kb,
        namespace: "test",
        llm: new StubLlm(),

      });
      await index.warmStart();
      assert.ok(index.bm25.size > 0, "warm start should rehydrate BM25 from SQLite");
      const retrieved = await index.retrieve("how long are logs retained?", {
        topK: 3,
      });
      assert.ok(retrieved.passages.length > 0, "expected a passage after warm start");
      kb.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("namespaces isolate knowledge bases within one file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "docindex-ns-"));
  const path = join(dir, "kb.sqlite");
  try {
    const kb = await KbDatabase.open({ path });
    const work = new DocIndex({ kb, namespace: "work", llm: new StubLlm() });
    const home = new DocIndex({ kb, namespace: "home", llm: new StubLlm() });
    await work.warmStart();
    await home.warmStart();

    const doc = join(dir, "work.md");
    await writeFile(doc, "# Work\n\n## Budget\n\nQ3 budget is fixed.\n", "utf-8");
    await work.ingestDocument(doc);

    assert.equal((await work.adapter.listDocuments()).length, 1);
    assert.equal(
      (await home.adapter.listDocuments()).length,
      0,
      "the other namespace must not see it",
    );
    kb.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("deleting a document removes its tree and cache rows", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "temp.md");
    await writeFile(doc, "# Temp\n\n## Section\n\nDisposable content here.\n", "utf-8");
    const r = await f.index.ingestDocument(doc);
    assert.ok(f.kb.stats().docs === 1);

    const deleted = await f.index.deleteDocument(r.doc_id);
    assert.equal(deleted, true);

    const stats = f.kb.stats();
    assert.equal(stats.docs, 0);
    assert.equal(stats.nodes_cached, 0, "BM25 rows should cascade away");
    assert.equal(await f.index.adapter.getDocumentStructureFull(r.doc_id), null);
  } finally {
    await f.cleanup();
  }
});

test("rejects a database written by an incompatible schema version", async () => {
  const dir = await mkdtemp(join(tmpdir(), "docindex-ver-"));
  const path = join(dir, "kb.sqlite");
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const raw = new DatabaseSync(path);
    raw.exec("PRAGMA user_version = 9999");
    raw.close();

    await assert.rejects(
      () => KbDatabase.open({ path }),
      /schema version 9999/,
      "an unknown version must be refused rather than migrated",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
