/**
 * Plugin-layer tests: the DSH plugin surface the framework tests do not cover.
 *
 * These exercise `src/plugin/dsh-llm-client.ts` (compiled to
 * `lib/plugin/dsh-llm-client.js`) and every tool's `execute` / `output.render`
 * path in `lib/plugin/tools/*.js` against a fake cordis `ctx` and a fake `llm`
 * service — no real model, no DSH host, no network.
 *
 * The fake `llm.stream` emits real `@deepseek-ai/dsh-llm` `StreamChunk`s
 * (`block-start` / `text-delta` / `usage` / `finish`) that the client feeds into
 * a real `BlockAssembler`. The chunk shape was verified empirically against
 * `BlockAssembler` before this file was written: a `text-delta` stream for index
 * 0 assembles into `[{ type: "text", text: <joined> }]`, the `usage` chunk lands
 * on `assembler.usage`, and the `finish` chunk on `assembler.finish`.
 *
 * Run with:  node tests/plugin.test.mjs
 *            (NOT `node --test`, whose piped child process is denied here)
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { apply, Config, DshLlmClient, withLlmScope } from "../lib/index.js";
import { statusTool } from "../lib/plugin/tools/query.js";

/** Fixed text every fake model call assembles into. */
const STUB_TEXT = "stub-llm-output";
/** Token usage the fake model reports on every call. */
const STUB_INPUT_TOKENS = 42;
const STUB_OUTPUT_TOKENS = 17;

/** Markdown fixture with distinctive content so search can prove provenance. */
const MARKDOWN = [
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
].join("\n");

/**
 * A fake `llm` service shaped like `LlmRuntime`: `stream()` is an async
 * generator of real `StreamChunk`s.
 */
function makeLlmStub() {
  const calls = [];
  return {
    calls,
    stream: async function* (options) {
      calls.push(options);
      yield { type: "block-start", index: 0, blockType: "text" };
      yield { type: "text-delta", index: 0, text: STUB_TEXT };
      yield {
        type: "usage",
        usage: { inputTokens: STUB_INPUT_TOKENS, outputTokens: STUB_OUTPUT_TOKENS },
      };
      yield { type: "finish", reason: { kind: "stop" } };
    },
  };
}

/** Minimal fake cordis ctx, just enough for `apply` + the tool call paths. */
function makeCtx({ llm, connection }) {
  const tools = [];
  const sections = [];
  const disposers = [];
  const ctx = {
    tools: {
      register(def) {
        tools.push(def);
      },
    },
    systemPrompt: {
      section(s) {
        sections.push(s);
      },
    },
    effect(body) {
      // The plugin's effect body is `() => () => runtime.close()`; run it once
      // and keep the returned disposer so tests can drive it.
      const disposer = body();
      if (typeof disposer === "function") disposers.push(disposer);
      return disposer;
    },
    get(name) {
      if (name === "llm") return llm;
      if (name === "connection") return connection;
      return undefined;
    },
    on() {
      return () => {};
    },
  };
  return { ctx, tools, sections, disposers };
}

/**
 * A minimal `ToolRunContext` (`exec`) shaped like what `shared.js` reads:
 * `exec.signal`, `exec.agent.session.header.cwd`,
 * `exec.agent.session.requestHeader()?.config`, `exec.agent.options.*`,
 * `exec.agent.session.id`.
 */
function makeExec({ cwd = process.cwd(), provider = "test-provider", model = "test-model" } = {}) {
  const signal = new AbortController().signal;
  const session = {
    id: "session-test-1",
    header: { cwd },
    requestHeader: () => ({ config: { provider, model } }),
  };
  return {
    signal,
    agent: {
      session,
      options: { provider, model },
    },
  };
}

/**
 * A `/api` carrier shaped like `ctx.connection.fetch` from the web profile. The
 * DocIndex page calls `register` once at mount and never again, so the captured
 * route is what the browser-side half would be talking to.
 */
function makeConnectionStub() {
  const routes = [];
  return {
    routes,
    fetch: {
      register(route) {
        routes.push(route);
        return async () => {};
      },
    },
  };
}

/** Build a fresh plugin instance pointing at a temp SQLite file. */
async function fixture(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "docindex-plugin-"));
  const dbPath = join(dir, "kb.sqlite");
  const llm = makeLlmStub();
  const connection = options.connection === false ? undefined : makeConnectionStub();
  const { ctx, tools, sections, disposers } = makeCtx({ llm, connection });

  // `Config` is the schemastery schema DSH wires via `mod.Config`; calling it
  // resolves every default the same way the host does before `apply`.
  const config = Config({ dbPath, namespace: "test" });
  apply(ctx, config);

  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  return {
    dir,
    connection,
    dbPath,
    config,
    ctx,
    tools,
    sections,
    disposers,
    byName,
    llm,
    makeExec: (opts) => makeExec({ cwd: dir, ...opts }),
    async cleanup() {
      for (const d of disposers) {
        try {
          d();
        } catch {
          /* best-effort teardown */
        }
      }
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/** Assert a tool's renderer returns a non-empty array led by a text block. */
function assertRendersText(tool, args, value) {
  const rendered = tool.output.render(args, value);
  assert.ok(
    Array.isArray(rendered) && rendered.length > 0,
    `${tool.name} render should return a non-empty array`,
  );
  assert.equal(rendered[0].type, "text", `${tool.name} render[0].type should be "text"`);
  assert.ok(
    typeof rendered[0].text === "string" && rendered[0].text.length > 0,
    `${tool.name} render[0].text should be non-empty`,
  );
}

test("apply() registers 6 tools, one system-prompt section, and a safe disposer", async () => {
  const f = await fixture();
  try {
    assert.equal(f.tools.length, 6, "expected exactly 6 tools");
    assert.deepEqual(
      f.tools.map((t) => t.name).sort(),
      [
        "docindex_ingest_document",
        "docindex_search",
        "docindex_list_documents",
        "docindex_get_document",
        "docindex_delete_document",
        "docindex_status",
      ].sort(),
    );
    for (const tool of f.tools) {
      assert.equal(typeof tool.name, "string");
      assert.equal(typeof tool.execute, "function");
      assert.equal(typeof tool.output.render, "function");
    }

    assert.equal(f.sections.length, 1, "expected one system-prompt section");
    assert.equal(f.sections[0].name, "dsh-docindex-lite");
    assert.equal(typeof f.sections[0].text, "string");
    assert.ok(f.sections[0].text.length > 0);

    // Two effects: the database close, and the page API's route registration.
    // Both must hand back a callable that runs without throwing.
    assert.equal(f.disposers.length, 2);
    for (const disposer of f.disposers) assert.equal(typeof disposer, "function");
    for (const disposer of f.disposers) await disposer();
  } finally {
    await f.cleanup();
  }
});

test("apply() mounts the page API on the shared /api carrier", async () => {
  const f = await fixture();
  try {
    assert.equal(f.connection.routes.length, 1, "exactly one route");
    const route = f.connection.routes[0];
    assert.equal(route.path, "/api/docindex-lite");
    assert.deepEqual(route.methods, ["POST"]);
    assert.equal(route.requestBody, "buffered");
    assert.equal(typeof route.fetch, "function");
  } finally {
    await f.cleanup();
  }
});

test("apply() still works with no web carrier, and advertises no page API", async () => {
  const f = await fixture({ connection: false });
  try {
    // Headless and CLI profiles have no `/api`; the tools are the product there.
    assert.equal(f.tools.length, 6);
    assert.equal(f.disposers.length, 2, "the page effect still disposes cleanly");
    await f.disposers[1]();
  } finally {
    await f.cleanup();
  }
});

test("docindex_status names the page API mount, which is how a broken page is diagnosed", () => {
  const render = statusTool({ apiMount: { state: "registered", path: "/api/docindex-lite" } }).output.render;
  const text = render({}, {
    database_path: "/tmp/kb.sqlite",
    namespace: "default",
    documents: 0,
    indexed_sections: 0,
    page_api: "registered",
    page_api_path: "/api/docindex-lite",
  }).map((b) => b.text).join("\n");
  assert.match(text, /Knowledge-base page API: registered at \/api\/docindex-lite/u);

  const stranded = render({}, {
    database_path: "/tmp/kb.sqlite",
    namespace: "default",
    documents: 0,
    indexed_sections: 0,
    page_api: "no-carrier",
  }).map((b) => b.text).join("\n");
  assert.match(stranded, /Knowledge-base page API: no-carrier/u);
  assert.doesNotMatch(stranded, /no-carrier at/u, "no path is claimed when nothing registered");
});

test("docindex_status reports an empty KB with the right path and namespace", async () => {
  const f = await fixture();
  try {
    const exec = f.makeExec();
    const status = await f.byName.docindex_status.execute({}, exec);

    assert.equal(status.documents, 0);
    assert.equal(status.database_path, f.dbPath);
    assert.equal(status.namespace, "test");

    assertRendersText(f.byName.docindex_status, {}, status);
  } finally {
    await f.cleanup();
  }
});

test("docindex_ingest_document indexes markdown and wires the token tally through", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(doc, MARKDOWN, "utf-8");

    const result = await f.byName.docindex_ingest_document.execute({ path: doc }, f.makeExec());

    assert.equal(result.status, "indexed", result.error_message ?? "");
    assert.equal(result.doc_name, "handbook.md");
    assert.equal(result.type, "md");
    assert.ok(result.node_count >= 1, `expected >=1 node, got ${result.node_count}`);

    // The DshLlmClient tally (fed by the fake usage chunk) must reach the result.
    assert.ok(result.input_tokens > 0, "input_tokens should reflect the stub's usage");
    assert.ok(result.output_tokens > 0, "output_tokens should reflect the stub's usage");
    assert.equal(result.input_tokens, STUB_INPUT_TOKENS);
    assert.equal(result.output_tokens, STUB_OUTPUT_TOKENS);

    assertRendersText(f.byName.docindex_ingest_document, { path: doc }, result);
  } finally {
    await f.cleanup();
  }
});

test("docindex_search returns a passage carrying the markdown content", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(doc, MARKDOWN, "utf-8");
    await f.byName.docindex_ingest_document.execute({ path: doc }, f.makeExec());

    const result = await f.byName.docindex_search.execute(
      { query: "How much paid vacation do employees get?" },
      f.makeExec(),
    );

    assert.ok(result.passage_count >= 1, "expected at least one passage");
    const joined = result.passages.map((p) => p.text).join("\n");
    assert.ok(
      joined.includes("twenty-five days"),
      `expected the vacation passage, got: ${joined.slice(0, 300)}`,
    );

    assertRendersText(f.byName.docindex_search, { query: "paid vacation" }, result);
  } finally {
    await f.cleanup();
  }
});

test("docindex_list_documents shows exactly one document with the right name", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(doc, MARKDOWN, "utf-8");
    await f.byName.docindex_ingest_document.execute({ path: doc }, f.makeExec());

    const result = await f.byName.docindex_list_documents.execute({}, f.makeExec());
    assert.equal(result.count, 1);
    assert.equal(result.documents.length, 1);
    assert.equal(result.documents[0].doc_name, "handbook.md");

    assertRendersText(f.byName.docindex_list_documents, {}, result);
  } finally {
    await f.cleanup();
  }
});

test("docindex_get_document returns an outline and, with a node_id, node text", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(doc, MARKDOWN, "utf-8");
    const ingest = await f.byName.docindex_ingest_document.execute({ path: doc }, f.makeExec());

    const outline = await f.byName.docindex_get_document.execute(
      { doc_id: ingest.doc_id },
      f.makeExec(),
    );
    assert.equal(outline.doc_name, "handbook.md");
    assert.ok(outline.outline.length > 0, "outline should be non-empty");
    assertRendersText(f.byName.docindex_get_document, { doc_id: ingest.doc_id }, outline);

    // Grab a leaf node_id from a search, then read that node's full text.
    const search = await f.byName.docindex_search.execute(
      { query: "paid vacation" },
      f.makeExec(),
    );
    assert.ok(search.passages.length > 0);
    const nodeId = search.passages[0].node_id;

    const node = await f.byName.docindex_get_document.execute(
      { doc_id: ingest.doc_id, node_id: nodeId },
      f.makeExec(),
    );
    assert.ok(node.node_text.length > 0, "node_text should be non-empty");
    assert.ok(node.node_text.includes("twenty-five days"), `unexpected node_text: ${node.node_text}`);
    assertRendersText(f.byName.docindex_get_document, { doc_id: ingest.doc_id, node_id: nodeId }, node);
  } finally {
    await f.cleanup();
  }
});

test("docindex_delete_document removes the document and empties the KB", async () => {
  const f = await fixture();
  try {
    const doc = join(f.dir, "handbook.md");
    await writeFile(doc, MARKDOWN, "utf-8");
    const ingest = await f.byName.docindex_ingest_document.execute({ path: doc }, f.makeExec());

    const deleted = await f.byName.docindex_delete_document.execute(
      { doc_id: ingest.doc_id },
      f.makeExec(),
    );
    assert.equal(deleted.deleted, true);
    assertRendersText(f.byName.docindex_delete_document, { doc_id: ingest.doc_id }, deleted);

    const after = await f.byName.docindex_list_documents.execute({}, f.makeExec());
    assert.equal(after.count, 0, "the KB should be empty after deletion");
  } finally {
    await f.cleanup();
  }
});

test("a relative path resolves against exec.agent.session.header.cwd", async () => {
  const f = await fixture();
  try {
    const cwd = join(f.dir, "workdir");
    await mkdir(cwd);
    const file = join(cwd, "notes.md");
    await writeFile(file, "# Notes\n\n## Alpha\n\nUnique relative-path content here.\n", "utf-8");

    const exec = f.makeExec({ cwd });
    const result = await f.byName.docindex_ingest_document.execute({ path: "notes.md" }, exec);

    assert.equal(result.status, "indexed", result.error_message ?? "");
    assert.equal(result.doc_name, "notes.md");

    // The resolved absolute path is what got stored.
    const list = await f.byName.docindex_list_documents.execute({}, exec);
    assert.equal(list.count, 1);
    assert.equal(list.documents[0].source_path, file);
  } finally {
    await f.cleanup();
  }
});

test("DshLlmClient.complete works inside a scope and rejects outside one", async () => {
  const f = await fixture();
  try {
    // A client with no fallback route, exactly like the runtime's when the
    // plugin config leaves provider/model empty.
    const client = new DshLlmClient({ ctx: f.ctx });

    const scope = {
      provider: "test-provider",
      model: "test-model",
      signal: new AbortController().signal,
    };
    const out = await withLlmScope(scope, () =>
      client.complete({ prompt: "Summarise this section." }),
    );
    assert.equal(out.content, STUB_TEXT);
    assert.equal(client.usage().calls, 1, "the tally should record one call");

    await assert.rejects(
      () => client.complete({ prompt: "Summarise this section." }),
      /no model route is active/,
    );
  } finally {
    await f.cleanup();
  }
});


test("every tool's output.render returns a text block", async () => {
  const f = await fixture();
  try {
    const ingestSample = (name) => ({
      doc_id: "di_test",
      doc_name: name,
      type: "md",
      status: "indexed",
      node_count: 1,
      input_tokens: STUB_INPUT_TOKENS,
      output_tokens: STUB_OUTPUT_TOKENS,
      ingest_cost: 0,
    });

    const samples = {
      docindex_ingest_document: { args: { path: "a.md" }, value: ingestSample("a.md") },
      docindex_search: {
        args: { query: "q" },
        value: { query: "q", passage_count: 0, dropped: 0, token_count: 0, passages: [] },
      },
      docindex_list_documents: {
        args: {},
        value: { count: 0, database_path: f.dbPath, namespace: "test", documents: [] },
      },
      docindex_get_document: {
        args: { doc_id: "di_test" },
        value: { doc_id: "di_test", doc_name: "x.md", type: "md", description: "d", outline: "o" },
      },
      docindex_delete_document: {
        args: { doc_id: "di_test" },
        value: { doc_id: "di_test", deleted: true, doc_name: "x.md" },
      },
      docindex_status: {
        args: {},
        value: {
          database_path: f.dbPath,
          namespace: "test",
          documents: 0,
          indexed_sections: 0,
          page_api: "registered",
          page_api_path: "/api/docindex-lite",
        },
      },
    };

    for (const tool of f.tools) {
      const sample = samples[tool.name];
      assert.ok(sample, `missing render sample for ${tool.name}`);
      assertRendersText(tool, sample.args, sample.value);
    }
  } finally {
    await f.cleanup();
  }
});
