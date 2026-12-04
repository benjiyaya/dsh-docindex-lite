/**
 * Regression tests for the five ways text used to be lost between the file and
 * the index (issue #1), plus the tokenizer and cache-rebuild behaviour that
 * fixes them.
 *
 * Every case here was reproduced against v0.1.0 first: ingest reported
 * `indexed`, and the passage the user asked for was simply not in the base. The
 * fixtures are small on purpose; the point is the shape, not the corpus size.
 *
 * Run with:  node tests/retrieval.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KbDatabase } from "../lib/kb-database.js";
import { DocIndex } from "../lib/docindex/bridge.js";
import { tokenize, TOKENIZER_VERSION } from "../lib/docindex/retrieve/bm25-index.js";

class StubLlm {
  async complete() {
    return { content: "General description of the section.", cost: 0 };
  }
}

/** A fresh index over a temp file, plus helpers to write fixtures. */
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "docindex-retrieval-"));
  const open = async (name = "kb.sqlite") => {
    const kb = await KbDatabase.open({ path: join(dir, name), journalMode: "delete" });
    const index = new DocIndex({ kb, namespace: "test", llm: new StubLlm() });
    await index.warmStart();
    return { kb, index };
  };
  const first = await open();
  return {
    dir,
    kb: first.kb,
    index: first.index,
    open,
    file: async (name, text) => {
      const path = join(dir, name);
      await writeFile(path, text, "utf-8");
      return path;
    },
    async cleanup() {
      try {
        first.kb.close();
      } catch {
        /* already closed by a test */
      }
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test("an identifier inside a long summarised section is still searchable", async () => {
  const f = await fixture();
  try {
    // Well past summaryTokenThreshold, so the section gets an LLM summary and
    // the body used to be dropped from the index entirely.
    const filler = Array.from({ length: 200 }, (_, i) => `Filler sentence ${i} about widgets.`).join(" ");
    const doc = await f.file(
      "manual.md",
      `# Manual\n\n## Serial\n\n${filler}\nThe serial number is SN-4481-XQ.\n\n## Short\n\nshort.\n`,
    );
    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");

    const hits = f.index.bm25.search("SN-4481-XQ", 5);
    assert.ok(hits.length > 0, "the body text must be indexed, not only the summary");

    const retrieved = await f.index.retrieve("SN-4481-XQ");
    assert.ok(
      retrieved.passages.some((p) => p.text.includes("SN-4481-XQ")),
      "retrieval must return the section that carries the identifier",
    );
  } finally {
    await f.cleanup();
  }
});

test("the preamble and a heading's own paragraph are stored and retrievable", async () => {
  const f = await fixture();
  try {
    const doc = await f.file(
      "readme.md",
      `Preamble before any heading: the launch code is ZEBRA42.\n\n# Handbook\n\nIntro under H1: vacation is QUOKKA77 days.\n\n## Alpha\n\nAlpha body.\n\n## Beta\n\nBeta body.\n`,
    );
    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");

    const tree = JSON.stringify(await f.index.adapter.getDocumentStructureFull(result.doc_id));
    assert.ok(tree.includes("ZEBRA42"), "text before the first heading must be stored");
    assert.ok(tree.includes("QUOKKA77"), "a heading's own paragraph must be stored");

    const preamble = await f.index.retrieve("launch code");
    assert.ok(
      preamble.passages.some((p) => p.text.includes("ZEBRA42")),
      "the preamble must be retrievable",
    );
    const intro = await f.index.retrieve("QUOKKA77");
    assert.ok(
      intro.passages.some((p) => p.text.includes("QUOKKA77")),
      "a heading's own paragraph must be retrievable",
    );
  } finally {
    await f.cleanup();
  }
});

test("a section hit resolves to its leaves instead of wasting a top-K slot", async () => {
  const f = await fixture();
  try {
    f.index.config.duplicateCheck = false;
    for (let i = 0; i < 8; i++) {
      const doc = await f.file(
        `n${i}.md`,
        `# Noise ${i}\n\n## Section ${i}\n\ncash back customers promotions ${i}.\n`,
      );
      await f.index.ingestDocument(doc);
    }

    const hits = f.index.bm25.search("cash back customers promotions", 6);
    assert.ok(hits.length > 0, "expected lexical hits");
    const retrieved = await f.index.retrieve("cash back customers promotions", { topK: 5 });

    assert.equal(retrieved.passages.length, 5, "five slots must be filled with five passages");
    assert.equal(retrieved.dropped, 0, "nothing should be dropped while leaves are available");
    assert.ok(
      retrieved.passages.every((p) => p.text.trim().length > 0),
      "every passage must carry text",
    );
  } finally {
    await f.cleanup();
  }
});

test("CJK and Cyrillic text tokenises into matchable terms", () => {
  const cjk = tokenize("公司的休假政策");
  assert.ok(cjk.includes("公司"), `expected Han bigrams, got ${JSON.stringify(cjk)}`);
  assert.ok(cjk.includes("休假"), `expected the query's own bigram, got ${JSON.stringify(cjk)}`);

  assert.deepEqual(tokenize("Отпускная политика"), ["отпускная", "политика"]);
  assert.deepEqual(tokenize("Résumé du café"), ["résumé", "café"]);
  // ASCII behaviour is unchanged.
  assert.deepEqual(tokenize("the vacation policy"), ["vacation", "policy"]);
});

test("a Chinese document is retrievable without falling through to the model walk", async () => {
  const f = await fixture();
  try {
    const doc = await f.file(
      "休假制度.txt",
      "公司的休假政策规定每年二十天带薪年假。\n员工需要在年初提交休假计划。\n",
    );
    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");

    const hits = f.index.bm25.search("休假政策", 5);
    assert.ok(hits.length > 0, "a Chinese query must find a Chinese document lexically");

    const retrieved = await f.index.retrieve("休假政策");
    assert.ok(
      retrieved.passages.some((p) => p.text.includes("二十天")),
      "the passage must carry the Chinese text",
    );
  } finally {
    await f.cleanup();
  }
});

test("a heading-less file is chunked, and its tail is searchable", async () => {
  const f = await fixture();
  try {
    const lines = Array.from({ length: 4000 }, (_, i) => `Line ${i} of ordinary filler prose.`).join("\n");
    const doc = await f.file("plain.txt", `${lines}\nThe vault combination is PANGOLIN88.\n`);
    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");

    assert.ok(result.node_count > 1, `expected several chunks, got ${result.node_count}`);
    const hits = f.index.bm25.search("PANGOLIN88", 5);
    assert.ok(hits.length > 0, "the tail of a heading-less file must be indexed");

    const retrieved = await f.index.retrieve("vault combination PANGOLIN88");
    assert.ok(
      retrieved.passages.some((p) => p.text.includes("PANGOLIN88")),
      "the tail must be retrievable, not just stored",
    );
  } finally {
    await f.cleanup();
  }
});

test("a cache written by an older tokenizer is rebuilt from the trees on open", async () => {
  const f = await fixture();
  try {
    const doc = await f.file("spec.md", "# Spec\n\n## Retention\n\nLogs are kept ninety days for audit-7781.\n");
    const result = await f.index.ingestDocument(doc);
    assert.equal(result.status, "indexed", result.error_message ?? "");

    // Pretend the rows came from the previous tokenizer.
    await f.index.adapter.setMeta("bm25_tokenizer_version", String(TOKENIZER_VERSION - 1));
    f.kb.close();

    const reopened = await f.open();
    try {
      assert.ok(reopened.index.bm25.size > 0, "the cache should be rebuilt, not left cold");
      const retrieved = await reopened.index.retrieve("audit-7781");
      assert.ok(
        retrieved.passages.some((p) => p.text.includes("audit-7781")),
        "rebuilt rows must be searchable",
      );
    } finally {
      reopened.kb.close();
    }
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});
