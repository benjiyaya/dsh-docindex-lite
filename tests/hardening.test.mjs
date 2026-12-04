/**
 * Regression tests for the hardening set (issue #2).
 *
 * Each case was reproduced against v0.1.0 before it was fixed: an unbounded
 * ingest that inflated a 123 KB .docx into a gigabyte, an abort that finished as
 * `indexed`, a failed re-ingest that stranded a good document, uploaded copies
 * that were never deleted, and path identity folded to lowercase on every
 * platform.
 *
 * Run with:  node tests/hardening.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, unlink, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";

import { KbDatabase } from "../lib/kb-database.js";
import { DocIndex } from "../lib/docindex/bridge.js";
import { ReadModel } from "../lib/plugin/read-model.js";
import { IngestLedger } from "../lib/plugin/ledger.js";
import { mountDocIndexApi } from "../lib/plugin/api.js";

class StubLlm {
  calls = 0;
  async complete() {
    this.calls += 1;
    return { content: "General description.", cost: 0 };
  }
}

async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-hardening-"));
  return {
    dir,
    async open(config = {}, name = "kb.sqlite") {
      const kb = await KbDatabase.open({ path: join(dir, name), journalMode: "delete" });
      const llm = new StubLlm();
      const index = new DocIndex({ kb, namespace: "test", llm, config });
      await index.warmStart();
      return { kb, index, llm };
    },
    file: async (name, content, encoding = "utf-8") => {
      const path = join(dir, name);
      await writeFile(path, content, encoding);
      return path;
    },
    async cleanup() {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/**
 * A minimal zip containing one deflated entry.
 *
 * Only the central directory matters to the guard under test; the CRC is left
 * zero because nothing inflates this file. If the guard ever stops working, the
 * zip reader fails instead and the test fails on the message.
 */
function zipWithEntry(name, content) {
  const data = Buffer.from(content);
  const deflated = deflateRawSync(data, { level: 9 });
  const nameBuf = Buffer.from(name);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(deflated.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const localOffset = 0;

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(deflated.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(localOffset, 42);

  const localBlock = Buffer.concat([local, nameBuf, deflated]);
  const centralBlock = Buffer.concat([central, nameBuf]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralBlock.length, 12);
  eocd.writeUInt32LE(localBlock.length, 16);

  return Buffer.concat([localBlock, centralBlock, eocd]);
}

test("a file over maxDocumentBytes is refused before it is read into memory", async () => {
  const w = await workspace();
  try {
    const { kb, index } = await w.open({ maxDocumentBytes: 2048 });
    const doc = await w.file("big.md", `${"# Big\n\n"}${"x".repeat(8192)}\n`);
    const result = await index.ingestDocument(doc);

    assert.equal(result.status, "error");
    assert.match(result.error_message ?? "", /over the \d+ MB limit \(maxDocumentBytes/u);
    kb.close();
  } finally {
    await w.cleanup();
  }
});

test("a deflate bomb in a .docx is refused before the zip is inflated", async () => {
  const w = await workspace();
  try {
    const { kb, index } = await w.open({ maxDocumentBytes: 1024 * 1024 });
    // 40 MB of text that deflates to about 40 KB.
    const bomb = zipWithEntry("word/document.xml", `<w:document><w:body>${"A".repeat(40 * 1024 * 1024)}</w:body></w:document>`);
    assert.ok(bomb.length < 200 * 1024, `the bomb itself should be small, got ${bomb.length} bytes`);
    const doc = await w.file("bomb.docx", bomb, undefined);

    const result = await index.ingestDocument(doc);
    assert.equal(result.status, "error");
    assert.match(
      result.error_message ?? "",
      /expands word\/document\.xml to .* MB, over the \d+ MB limit/u,
    );
    kb.close();
  } finally {
    await w.cleanup();
  }
});

test("an aborted ingest reports an error instead of finishing as indexed", async () => {
  const w = await workspace();
  try {
    const { kb, index } = await w.open();
    const doc = await w.file("notes.md", "# Notes\n\n## Alpha\n\nSome content.\n");

    const controller = new AbortController();
    controller.abort();
    const result = await index.ingestDocument(doc, { signal: controller.signal });

    assert.equal(result.status, "error");
    assert.match(result.error_message ?? "", /abort/iu);

    const docs = await index.adapter.listDocuments();
    assert.equal(docs.length, 1);
    assert.notEqual(docs[0]?.status, "indexed", "an aborted ingest is not indexed");
    kb.close();
  } finally {
    await w.cleanup();
  }
});

test("a failed re-ingest keeps the previous document searchable, across a restart", async () => {
  const w = await workspace();
  try {
    const first = await w.open();
    const doc = await w.file("policy.md", "# Policy\n\n## Leave\n\nTwenty days of leave for audit-4412.\n");
    const ok = await first.index.ingestDocument(doc);
    assert.equal(ok.status, "indexed", ok.error_message ?? "");

    await unlink(doc);
    const failed = await first.index.ingestDocument(doc);
    assert.equal(failed.status, "error", "the re-ingest did report a problem");

    const row = await first.index.adapter.getDocument(ok.doc_id);
    assert.equal(row?.status, "indexed", "the previous version stays indexed");
    assert.match(row?.error_message ?? "", /no extractable text|ENOENT|no such file/iu);

    const before = await first.index.retrieve("audit-4412");
    assert.ok(before.passages.length > 0, "still searchable in this process");
    first.kb.close();

    // The restart is the part that used to lose it: warm start pruned BM25 rows
    // for anything whose status was not `indexed`.
    const again = await w.open();
    const after = await again.index.retrieve("audit-4412");
    assert.ok(
      after.passages.some((p) => p.text.includes("audit-4412")),
      "the document must survive a restart after a failed re-ingest",
    );
    again.kb.close();
  } finally {
    await w.cleanup();
  }
});

test("a row left in indexing by a dead process is reconciled at open", async () => {
  const w = await workspace();
  try {
    const first = await w.open();
    const doc = await w.file("crash.md", "# Crash\n\n## Section\n\nsurvives-7788.\n");
    const ok = await first.index.ingestDocument(doc);
    assert.equal(ok.status, "indexed");
    first.kb.close();

    // Simulate the process dying between markStatus("indexing") and the store.
    const raw = new DatabaseSync(join(w.dir, "kb.sqlite"));
    raw.prepare("UPDATE docindex_docs SET status = 'indexing' WHERE doc_id = ?").run(ok.doc_id);
    raw.close();

    const again = await w.open();
    const row = await again.index.adapter.getDocument(ok.doc_id);
    assert.equal(row?.status, "error", "a stuck indexing row is closed out");
    assert.match(row?.error_message ?? "", /interrupted/iu);
    again.kb.close();
  } finally {
    await w.cleanup();
  }
});

/** A page-API harness over a real knowledge base and a stub model. */
async function apiHarness() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-upload-"));
  const uploads = join(dir, "uploads");
  await mkdir(uploads, { recursive: true });
  const kb = await KbDatabase.open({ path: join(dir, "kb.sqlite"), journalMode: "delete" });
  const index = new DocIndex({ kb, namespace: "test", llm: new StubLlm() });
  await index.warmStart();

  const route = {};
  const ledger = new IngestLedger();
  const read = new ReadModel(async () => kb.db, {
    databasePath: join(dir, "kb.sqlite"),
    namespace: "test",
    maxGraphDepth: 6,
    maxGraphNodes: 900,
    maxSimilarityEdges: 10,
    minSimilarity: 0.1,
  });
  const config = {
    namespace: "test",
    provider: "test-provider",
    model: "test-model",
    enableUi: true,
    maxUploadBytes: 32 * 1024 * 1024,
    uploadDir: uploads,
    graphMaxNodes: 900,
  };
  const runtime = {
    databasePath: join(dir, "kb.sqlite"),
    namespace: "test",
    isOpen: true,
    apiMount: { state: "registered", path: "/api/docindex-lite" },
    activity: ledger,
    async database() {
      return kb;
    },
    async index() {
      return index;
    },
    resolveRouteSafe() {
      return { provider: "test-provider", model: "test-model" };
    },
  };
  const ctx = {
    get: (name) =>
      name === "connection"
        ? { fetch: { register: (candidate) => { route.value = candidate; return async () => {}; } } }
        : undefined,
    effect: () => {},
    logger: { debug() {}, info() {}, warn() {}, error() {} },
  };
  const dispose = mountDocIndexApi({ ctx, runtime, config, read });

  const call = async (method, payload) => {
    const response = await route.value.fetch(
      new Request("http://127.0.0.1:1/api/docindex-lite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "client-request",
          rpcId: "1",
          method: "docindex-lite",
          payload: { method, payload },
        }),
      }),
    );
    return (await response.json()).result;
  };

  return {
    dir,
    uploads,
    kb,
    call,
    async cleanup() {
      dispose();
      kb.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test("an upload is staged owner-only, and deleting the document removes the copy", async () => {
  const h = await apiHarness();
  try {
    const body = Buffer.from("# Uploaded\n\n## Section\n\nstaged-copy-9931.\n", "utf-8");
    const result = await h.call("upload", { name: "uploaded.md", data: body.toString("base64") });
    assert.equal(result.ok, true, JSON.stringify(result.error));

    const staged = result.value.path;
    assert.ok(staged.startsWith(h.uploads), `expected a staged copy, got ${staged}`);
    assert.ok((await stat(staged)).isFile(), "the staged file exists");

    if (process.platform !== "win32") {
      const mode = (await stat(staged)).mode & 0o777;
      assert.equal(mode, 0o600, `staged copies should be 0600, got 0${mode.toString(8)}`);
    }

    const docId = result.value.doc_id;
    const gone = await h.call("delete", { doc_id: docId });
    assert.equal(gone.ok, true);
    await assert.rejects(() => stat(staged), /ENOENT/, "deleting the document removes the staged copy");
  } finally {
    await h.cleanup();
  }
});

test("deleting a document never unlinks a file the user indexed by path", async () => {
  const h = await apiHarness();
  try {
    const doc = join(h.dir, "mine.md");
    await writeFile(doc, "# Mine\n\n## Section\n\nkeep-me-5521.\n", "utf-8");

    const result = await h.call("ingest", { path: doc });
    assert.equal(result.ok, true, JSON.stringify(result.error));
    const gone = await h.call("delete", { doc_id: result.value.doc_id });
    assert.equal(gone.ok, true);

    assert.ok((await stat(doc)).isFile(), "the user's own file must not be deleted");
    assert.deepEqual((await readFile(doc, "utf-8")).includes("keep-me-5521"), true);
  } finally {
    await h.cleanup();
  }
});
