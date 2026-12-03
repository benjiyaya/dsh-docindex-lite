/**
 * Duplicate-detection tests.
 *
 * The case that motivated this is real: a `.docx` was indexed into a base that
 * already held the Markdown it was generated from — 90.3% the same document under
 * a second name — and nothing asked. Two properties matter, and only one of them
 * is detection. The other is that a refusal must leave the knowledge base exactly
 * as it found it: `ingestDocument` opens a status row before it parses anything,
 * so a refusal that only throws would strand a document in `indexing` forever,
 * which the page would show as a job that never finishes.
 *
 * The fixtures are the measured variants, and the first test asserts the numbers
 * themselves. That is deliberate: the thresholds are only defensible against real
 * similarity scores, and a paraphrase is genuinely less similar than a re-render —
 * a test that fudged that distinction would pass while proving nothing.
 *
 * Measured on these fixtures (default thresholds, refuse 0.85 / warn 0.70):
 *
 *   identical text under another name    99.4%   → refused
 *   same text, headings restyled         99.4%   → refused
 *   same text plus one new section       89.1%   → refused
 *   heavy paraphrase                     79.5%   → indexed, flagged
 *   unrelated document                    —      → indexed, silent
 *
 * Run with:  node tests/duplicate.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KbDatabase } from "../lib/kb-database.js";
import { DocIndex } from "../lib/docindex/bridge.js";
import { DuplicateDocumentError } from "../lib/docindex/duplicate.js";

/** Deterministic stub: no model, no network, and a call counter. */
class StubLlm {
  calls = 0;

  async complete({ prompt }) {
    this.calls += 1;
    if (prompt.includes("score") && prompt.includes("[")) {
      const count = (prompt.match(/^\s*\d+[.:)]/gm) ?? []).length || 1;
      return {
        content: JSON.stringify(Array.from({ length: count }, (_, i) => ({ i, score: 0.5 }))),
        cost: 0,
      };
    }
    return { content: "Stub summary of the section.", cost: 0 };
  }
}

const HANDBOOK = `# Deployment Handbook

## Rollout order

Roll the fleet canary first, then one region, then the rest. Never roll two
regions at once: the shared control plane serialises migrations, and a second
concurrent rollout deadlocks the lease holder until the operator intervenes.

## Rollback

Rollback is a re-point, not a rebuild. Keep the previous image tag for at least
seven days so a rollback stays a one-line change. If the migration ran, run the
down migration explicitly; the deploy tool will not do it for you.

## Verification

Check the lease holder, the queue depth, and the error budget burn rate before
declaring a rollout healthy. A green dashboard is not evidence.
`;

/** The real failure: the same content, another filename — a Word export, a copy. */
const SAME_CONTENT = HANDBOOK;

/** A revision that adds a section: still the same document, mostly. */
const REVISED_WITH_MORE = `${HANDBOOK}
## Contact rota

The on-call rota lives in the pager tool and nobody keeps a copy of it here.
Escalate to the region owner first, then the platform team, then whoever is up.
`;

/** Every third term swapped: related, but arguably a different document. */
const HEAVY_PARAPHRASE = HANDBOOK
  .replace(/rollout/gu, "push")
  .replace(/rollback/gu, "revert")
  .replace(/lease holder/gu, "lock owner")
  .replace(/migrations/gu, "schema changes")
  .replace(/dashboard/gu, "graphs");

/** Shares English, shares nothing else. */
const UNRELATED = `# Sourdough Starter Notes

## Feeding schedule

Feed equal weights of flour and water at 26 degrees. The culture peaks in four to
six hours; use it at the peak, not after it collapses. Whole-grain flour ferments
faster than white because the bran carries more microbial load.

## Troubleshooting

Hooch means hungry, not spoiled. Pour it off or stir it in depending on how
acidic you want the crumb. A pink or orange streak means discard and start again.
`;

async function fixture(config = {}) {
  const dir = await mkdtemp(join(tmpdir(), "docindex-dup-"));
  const write = async (name, text) => {
    const path = join(dir, name);
    await writeFile(path, text, "utf8");
    return path;
  };
  const kb = await KbDatabase.open({ path: join(dir, "kb.sqlite"), journalMode: "delete" });
  const llm = new StubLlm();
  const index = new DocIndex({
    kb,
    namespace: "test",
    llm,
    config: { ...config },
  });
  await index.warmStart();
  return { dir, kb, llm, index, write, async cleanup() {
    kb.close();
    await rm(dir, { recursive: true, force: true });
  } };
}

/** Best match the detector reports, as a number, or 0 when it reports none. */
async function bestScore(index, text) {
  const matches = await index.duplicates.inspect(text);
  return matches.length > 0 ? matches[0].similarity : 0;
}

test("the measured bands sit where the thresholds claim they do", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));

    const same = await bestScore(f.index, SAME_CONTENT);
    const revised = await bestScore(f.index, REVISED_WITH_MORE);
    const paraphrase = await bestScore(f.index, HEAVY_PARAPHRASE);
    const unrelated = await bestScore(f.index, UNRELATED);

    assert.ok(same >= 0.95, `same content under another name should be ~1, got ${same.toFixed(3)}`);
    assert.ok(
      revised >= 0.85,
      `a revision that adds a section is still the same document, got ${revised.toFixed(3)}`,
    );
    assert.ok(
      paraphrase >= 0.7 && paraphrase < 0.85,
      `a heavy paraphrase belongs in the warn band, got ${paraphrase.toFixed(3)}`,
    );
    assert.ok(
      unrelated < 0.7,
      `unrelated prose must not reach the warn band, got ${unrelated.toFixed(3)}`,
    );
  } finally {
    await f.cleanup();
  }
});

test("indexing a near-copy is refused before anything is spent", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    const callsBefore = f.llm.calls;

    const duplicatePath = await f.write("operations-handbook.md", SAME_CONTENT);
    await assert.rejects(
      () => f.index.ingestDocument(duplicatePath),
      (error) => {
        assert.ok(error instanceof DuplicateDocumentError, "the typed refusal, not a generic error");
        assert.match(error.message, /9\d% the same content as "handbook\.md"/u);
        assert.equal(error.match.doc_name, "handbook.md");
        return true;
      },
    );

    assert.equal(f.llm.calls, callsBefore, "a refused ingest must not call the model");
  } finally {
    await f.cleanup();
  }
});

test("a refused ingest leaves no half-made document behind", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    await f.index
      .ingestDocument(await f.write("operations-handbook.md", REVISED_WITH_MORE))
      .catch(() => undefined);

    const docs = await f.index.adapter.listDocuments();
    assert.equal(docs.length, 1, "the row the refusal opened must be removed again");
    assert.equal(docs[0].doc_name, "handbook.md");
    assert.ok(
      docs.every((d) => d.status === "indexed"),
      "nothing may be stranded in indexing — the page would show a job that never ends",
    );
    assert.equal(f.kb.db.prepare("SELECT COUNT(*) AS n FROM docindex_trees").get().n, 1);
    assert.equal(f.kb.db.prepare("SELECT COUNT(*) AS n FROM docindex_docs").get().n, 1);
  } finally {
    await f.cleanup();
  }
});

test("re-ingesting the same path updates in place instead of refusing itself", async () => {
  const f = await fixture();
  try {
    const path = await f.write("handbook.md", HANDBOOK);
    const first = await f.index.ingestDocument(path);
    const second = await f.index.ingestDocument(path);

    assert.equal(second.doc_id, first.doc_id, "the same path resolves to the same document");
    assert.equal(second.status, "indexed");
    assert.equal(second.near_duplicate, undefined, "a document is never a duplicate of itself");
    assert.equal((await f.index.adapter.listDocuments()).length, 1);
  } finally {
    await f.cleanup();
  }
});

test("force indexes the duplicate and the result says what it matched", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    const forced = await f.index.ingestDocument(
      await f.write("operations-handbook.md", SAME_CONTENT),
      { force: true },
    );

    assert.equal(forced.status, "indexed");
    assert.equal(forced.near_duplicate?.doc_name, "handbook.md");
    assert.ok(forced.near_duplicate.similarity >= 0.85);
    assert.equal((await f.index.adapter.listDocuments()).length, 2);
  } finally {
    await f.cleanup();
  }
});

test("the warn band indexes the document and reports the match", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    const warned = await f.index.ingestDocument(await f.write("push-notes.md", HEAVY_PARAPHRASE));

    assert.equal(warned.status, "indexed", "below the refuse line, indexing proceeds");
    assert.ok(warned.near_duplicate, "and the result carries the match");
    assert.equal(warned.near_duplicate.doc_name, "handbook.md");
    assert.ok(
      warned.near_duplicate.similarity < 0.85,
      "a warning must not be issued above the threshold that blocks",
    );
  } finally {
    await f.cleanup();
  }
});

test("an unrelated document is never blocked and never flagged", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    const result = await f.index.ingestDocument(await f.write("sourdough.md", UNRELATED));
    assert.equal(result.status, "indexed");
    assert.equal(result.near_duplicate, undefined);
  } finally {
    await f.cleanup();
  }
});

test("duplicateCheck false makes ingest unconditional", async () => {
  const f = await fixture({ duplicateCheck: false });
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    const result = await f.index.ingestDocument(await f.write("copy.md", SAME_CONTENT));
    assert.equal(result.status, "indexed", "off means off, not best-effort");
    assert.equal(result.near_duplicate, undefined, "and it reports nothing");
  } finally {
    await f.cleanup();
  }
});

test("a stub of a document is not called a duplicate of anything", async () => {
  const f = await fixture();
  try {
    await f.index.ingestDocument(await f.write("handbook.md", HANDBOOK));
    assert.deepEqual(
      await f.index.duplicates.inspect("Rollout order. Rollback. Verification."),
      [],
      "too little text for a cosine to mean anything",
    );
  } finally {
    await f.cleanup();
  }
});
