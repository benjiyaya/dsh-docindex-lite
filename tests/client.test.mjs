/**
 * Client-half tests: the graph geometry and the shipped browser bundle.
 *
 * Two things are worth proving here and nowhere else.
 *
 *   1. The 3D layout. It is hand-rolled arithmetic, so the failures that matter are
 *      numeric: NaN leaking into a position, a node landing at the camera plane,
 *      hit-testing that misses what it drew, or an edge to a node that is not in
 *      the payload. Those are checked against a real graph payload shape.
 *   2. The bundle. `lib/client.js` is the artifact the shell actually evaluates, so
 *      it is loaded the way the shell loads it — through `window.__ModuleLoader__`
 *      with a `require` that resolves only the platform module table — and its
 *      registrations and rendered output are asserted from there. A typo that only
 *      appears after bundling fails here rather than in the browser console.
 *
 * Run with:  node tests/client.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import * as React from "react";
import { JSDOM } from "jsdom";
import * as JsxRuntime from "react/jsx-runtime";

import { GraphScene } from "../src/client/graph/scene.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** A small knowledge base in the shape the Host's `graph` op returns. */
function sampleGraph() {
  const nodes = [
    { id: "doc:A", kind: "doc", label: "handbook.md", doc_id: "A", type: "md", status: "indexed", node_count: 3, weight: 8 },
    { id: "doc:B", kind: "doc", label: "paper.pdf", doc_id: "B", type: "pdf", status: "indexed", node_count: 1400, weight: 10 },
    { id: "doc:C", kind: "doc", label: "broken.docx", doc_id: "C", type: "docx", status: "error", node_count: 0, weight: 6 },
    { id: "sec:A:1", kind: "section", label: "# Handbook", doc_id: "A", parent: "doc:A", depth: 1, weight: 3 },
    { id: "sec:A:2", kind: "section", label: "## Vacation", doc_id: "A", parent: "sec:A:1", depth: 2, weight: 2, summary: "Twenty-five days." },
    { id: "sec:A:3", kind: "section", label: "### Carry-over", doc_id: "A", parent: "sec:A:2", depth: 3, weight: 1 },
    { id: "sec:B:1", kind: "section", label: "Abstract", doc_id: "B", parent: "doc:B", depth: 1, weight: 4 },
    { id: "sec:B:2", kind: "section", label: "Methods", doc_id: "B", parent: "doc:B", depth: 1, weight: 5 },

  ];
  const edges = [
    { source: "doc:A", target: "sec:A:1", kind: "containment", weight: 1 },
    { source: "sec:A:1", target: "sec:A:2", kind: "containment", weight: 1 },
    { source: "sec:A:2", target: "sec:A:3", kind: "containment", weight: 1 },
    { source: "doc:B", target: "sec:B:1", kind: "containment", weight: 1 },
    { source: "doc:B", target: "sec:B:2", kind: "containment", weight: 1 },

    { source: "doc:A", target: "doc:B", kind: "similar", weight: 0.31 },
  ];
  return { nodes, edges };
}

test("the layout stays finite, settles, and keeps documents apart", () => {
  const { nodes, edges } = sampleGraph();
  const scene = new GraphScene(nodes, edges);
  scene.warm(400);

  for (let i = 0; i < nodes.length; i += 1) {
    assert.ok(Number.isFinite(scene.x[i]) && Number.isFinite(scene.y[i]) && Number.isFinite(scene.z[i]), `node ${i} drifted to a non-finite position`);
  }
  assert.ok(scene.settled, "an eight-node graph should come to rest well inside 400 ticks");

  // Documents carry most of the repulsion, so they must not collapse onto each
  // other — an unreadable graph is one where three clusters share a point.
  const docs = nodes
    .map((node, i) => ({ node, i }))
    .filter(({ node }) => node.kind === "doc");
  for (let a = 0; a < docs.length; a += 1) {
    for (let b = a + 1; b < docs.length; b += 1) {
      const da = docs[a].i;
      const db = docs[b].i;
      const distance = Math.hypot(scene.x[da] - scene.x[db], scene.y[da] - scene.y[db], scene.z[da] - scene.z[db]);
      assert.ok(distance > 40, `documents ${da}/${db} settled ${distance.toFixed(1)} apart`);
    }
  }

  // Sections must end up closer to their own document than to a foreign one.
  const section = nodes.findIndex((n) => n.id === "sec:A:2");
  const ownA = nodes.findIndex((n) => n.id === "doc:A");
  const otherB = nodes.findIndex((n) => n.id === "doc:B");
  const distance = (i, j) => Math.hypot(scene.x[i] - scene.x[j], scene.y[i] - scene.y[j], scene.z[i] - scene.z[j]);
  assert.ok(distance(section, ownA) < distance(section, otherB), "a section should sit in its own document's cluster");
});

test("projection, picking, and camera moves all behave", () => {
  const { nodes, edges } = sampleGraph();
  const scene = new GraphScene(nodes, edges);
  scene.warm(120);
  scene.resetCamera();

  const width = 1200;
  const height = 800;
  scene.project(width, height);

  for (let i = 0; i < nodes.length; i += 1) {
    assert.ok(Number.isFinite(scene.sx[i]) && Number.isFinite(scene.sy[i]), `projected ${i} is not a point`);
    assert.ok(scene.ss[i] > 0, `projected ${i} has a non-positive scale`);
  }

  // Clicking where a node was drawn must select it, and the front-most one wins
  // where two overlap.
  const target = nodes.findIndex((n) => n.kind === "doc");
  assert.equal(scene.pick(scene.sx[target], scene.sy[target]), target);
  assert.equal(scene.pick(-500, -500), -1, "empty space selects nothing");

  const yawBefore = scene.cam.yaw;
  scene.orbit(80, 10);
  assert.notEqual(scene.cam.yaw, yawBefore, "a horizontal drag rotates the scene");
  const distanceBefore = scene.cam.distance;
  scene.zoomBy(2);
  assert.ok(scene.cam.distance < distanceBefore, "zooming in shortens the camera distance");
  scene.pan(40, 40);
  assert.notEqual(scene.cam.tx, 0);

  scene.focus(target);
  scene.followCamera();
  assert.ok(Number.isFinite(scene.cam.tx), "camera easing stays finite");
});

test("an empty or single-node graph does not divide by zero", () => {
  const lonely = new GraphScene([{ id: "doc:A", kind: "doc", label: "a", doc_id: "A", weight: 1 }], []);
  lonely.warm(50);
  lonely.resetCamera();
  lonely.project(600, 400);
  assert.ok(Number.isFinite(lonely.sx[0]));

  const empty = new GraphScene([], []);
  empty.resetCamera();
  empty.project(600, 400);
  assert.equal(empty.nodes.length, 0);
});

// ── The bundle the shell actually loads ────────────────────────────────────

/** The platform module table, as far as this test needs it. */
const TABLE = {
  react: React,
  "react/jsx-runtime": JsxRuntime,
};

async function loadBundle() {
  const source = await readFile(resolve(root, "lib/client.js"), "utf8");
  const registrations = [];
  const loader = { load: (registration) => registrations.push(registration) };
  const factory = new Function("window", source);
  factory({ __ModuleLoader__: loader });

  assert.equal(registrations.length, 1, "a bundle registers exactly one module");
  const [entry] = registrations;
  const exports = entry.factory((specifier) => {
    const hit = TABLE[specifier] ?? TABLE[specifier.replace(/\/(jsx-runtime|jsx-dev-runtime)$/, "")];
    if (hit === undefined) throw new Error(`bundle asked for "${specifier}", which is not in the platform table`);
    return hit;
  });
  return { id: entry.id, exports };
}

/** A client context with just the seats the plugin uses. */
function fakeClientCtx() {
  const registered = [];
  const injected = [];
  const dictionaries = [];
  const ctx = {
    slots: {
      inject(key, callback) {
        injected.push(key);
        const disposer = callback();
        registered.push(disposer);
        return () => disposer?.();
      },
      register(options, component) {
        registered.push({ options, component });
        return () => {};
      },
    },
    locale: {
      register(ns, dicts) {
        dictionaries.push({ ns, locales: Object.keys(dicts) });
        return () => {};
      },
      bind() {
        return (key, params) =>
          Object.entries(params ?? {}).reduce(
            (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
            key,
          );
      },
    },
    connection: {
      rpc: {
        async call() {
          return { ok: true, value: {} };
        },
      },
    },
    effect(body) {
      body();
      return () => {};
    },
  };
  return { ctx, registered, injected, dictionaries };
}

/** A page payload in the shape `overview` returns. */
const OVERVIEW = {
  exists: true,
  route: { provider: "deepseek", model: "chat" },
  stats: {
    database_path: "/home/u/.dsh/docindex-lite/docindex_lite.sqlite",
    database_bytes: 8_500_000,
    namespace: "default",
    documents: 2,
    indexed: 1,
    indexing: 0,
    errors: 1,
    nodes: 4,
    stored_bytes: 400_000,
    source_bytes: 1_200_000,
    total_cost: 0.0042,
    by_type: [{ type: "md", count: 1, bytes: 400_000 }],
  },
  documents: [
    {
      doc_id: "di_doc_A",
      doc_name: "handbook.md",
      type: "md",
      status: "indexed",
      description: "The company handbook.",
      tags: ["hr"],
      source_bytes: 120_000,
      source_exists: true,
      source_path: "/tmp/handbook.md",
      node_count: 4,
      bm25_rows: 3,
      tree_depth: 3,
      kb_bytes: 400_000,
      tree_bytes: 200_000,
      page_bytes: 40_000,
      bm25_bytes: 100_000,
      line_count: 240,
      parser_used: "markdown",
      ingest_cost: 0.0042,
      created_at: new Date(Date.now() - 5000).toISOString(),
      updated_at: new Date(Date.now() - 5000).toISOString(),
    },
    {
      doc_id: "di_doc_B",
      doc_name: "broken.docx",
      type: "docx",
      status: "error",
      description: "broken.docx",
      tags: [],
      source_bytes: null,
      source_exists: false,
      node_count: 0,
      bm25_rows: 0,
      tree_depth: 0,
      kb_bytes: 0,
      tree_bytes: 0,
      page_bytes: 0,
      bm25_bytes: 0,
      error_message: "Could not find file in options",
      created_at: "2026-11-20T09:00:00.000Z",
      updated_at: "2026-11-20T09:00:01.000Z",
      // The badge is the visible half of duplicate detection, so the fixture
      // carries one: a row that is nearly the same document as another.
      near_duplicate: { doc_id: "di_doc_A", doc_name: "handbook.md", similarity: 0.903 },
    },
  ],
  activity: [],
};

const GRAPH = {
  nodes: sampleGraph().nodes,
  edges: sampleGraph().edges,
  meta: {
    namespace: "default",
    document_count: 3,
    section_count: 5,
    section_total: 5,
    depth: 2,
    truncated: false,
    similarity_pairs: 1,
    generated_at: new Date().toISOString(),
  },
};

/** Put jsdom where React and the page expect a browser. */
function installDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://127.0.0.1:3080/",
    pretendToBeVisual: true,
  });
  const previous = new Map();
  const names = [
    "window",
    "document",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "MouseEvent",
    "KeyboardEvent",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "ResizeObserver",
    "MutationObserver",
  ];
  for (const name of names) {
    previous.set(name, globalThis[name]);
    const value = name === "window" ? dom.window : dom.window[name] ?? dom.window[name.toLowerCase()];
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  // jsdom has no layout engine: a size of zero keeps every test honest about
  // depending on one, and the graph tab clamps its own canvas to 1×1.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return {
    dom,
    restore() {
      for (const name of names) {
        Object.defineProperty(globalThis, name, {
          value: previous.get(name),
          writable: true,
          configurable: true,
        });
      }
      dom.window.close();
    },
  };
}

/** The passthrough translator the tests drive the page with: keys are the labels. */
const t = (key, params) =>
  Object.entries(params ?? {}).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), key);

function click(element) {
  element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function findByText(root, needle) {
  return [...root.querySelectorAll("button")].find((node) => node.textContent?.includes(needle));
}

test("the page mounts, loads the overview, and fills the documents table", async () => {
  const environment = installDom();
  const calls = [];
  let root = null;
  try {
    const { exports } = await loadBundle();
    const { ctx, registered } = fakeClientCtx();
    exports.apply(ctx);
    const panel = registered.find((entry) => entry.options?.name === "main");

    const api = async (op, payload) => {
      calls.push(op);
      if (op === "overview") return OVERVIEW;
      if (op === "graph") return GRAPH;
      if (op === "document") return { doc: OVERVIEW.documents[0] };
      if (op === "sections") return { sections: [] };
      if (op === "delete") return { doc_id: payload.doc_id, deleted: true, doc_name: "handbook.md" };
      return {};
    };

    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const container = globalThis.document.getElementById("root");
    await act(async () => {
      root = createRoot(container);
      root.render(React.createElement(panel.component, { api, t }));
    });
    // The overview resolves inside an effect; let React flush the resulting update.
    await act(async () => {
      await Promise.resolve();
    });

    const html = container.innerHTML;
    assert.ok(calls.includes("overview"), "the page asked the Host for the overview");
    assert.ok(html.includes("handbook.md"), "the indexed row renders");
    assert.ok(html.includes("broken.docx"), "the failed row renders too");
    assert.ok(html.includes("Could not find file in options"), "the stored error is visible in the table");
    assert.ok(html.includes("status.error"), "the failed row carries its status label");
    assert.ok(html.includes("117.2 KB") || html.includes("117 KB"), `source size is formatted, saw: ${(html.match(/[\d.]+ KB/g) || []).slice(0, 4)}`);
    assert.ok(html.includes("391 KB"), "the KB footprint is the sum of its four parts");
    assert.ok(html.includes("3 BM25"), "searchable nodes are shown apart from tree sections");
    assert.ok(html.includes("markdown"), "the parser is named");
    assert.ok(html.includes("dup.badge"), "a near-copy row carries its badge");
    assert.ok(html.includes("90"), "the badge states how similar the two documents are");
    assert.ok(
      html.includes("dup.badgeHint") || html.includes("Open handbook.md"),
      "the badge explains itself on hover",
    );
    assert.ok(!html.includes("<canvas"), "the graph canvas only exists on its own tab");
    assert.ok(container.querySelector('input[type="file"]'), "the page can hand a file to the Host");
    assert.ok(html.includes("/home/u/.dsh/docindex-lite/docindex_lite.sqlite"), "the database path is on screen");

    // Selecting a row opens its drawer, which reads the document on its own.
    const nameButton = [...container.querySelectorAll(".di-name")][0];
    await act(async () => {
      click(nameButton);
    });
    await act(async () => {
      await Promise.resolve();
    });
    assert.ok(calls.includes("document"), "opening a row re-reads that document");
    assert.ok(container.querySelector(".di-drawer"), "the drawer is mounted");
    assert.ok(container.innerHTML.includes("detail.outline"), "the outline section is labelled");

    // Switching to the graph tab builds the canvas and asks for a graph payload.
    await act(async () => {
      click(findByText(container, "tabs.graph"));
    });
    // The graph tab debounces its fetch so a slider drag does not storm the Host;
    // wait past the debounce, then one frame for the draw effect.
    await act(async () => {
      await new Promise((done) => setTimeout(done, 260));
    });
    await act(async () => {
      await new Promise((done) => globalThis.requestAnimationFrame(() => done()));
    });
    assert.ok(calls.includes("graph"), "the graph tab fetched its payload");
    assert.ok(container.querySelector("canvas"), "the graph canvas is mounted");
    assert.ok(container.querySelector(".di-float[data-at=\"controls\"]"), "the graph carries its own controls");

    // ── The dropdown ───────────────────────────────────────────────────────
    // Two regressions this pins. The control must not wear the button class,
    // because that class's fill is a translucent layer token and a native option
    // list paints with the element's own background — the open list came out as
    // ghosted text over nothing. And the caret must be a themed element, since a
    // background-image cannot read a CSS variable.
    const select = container.querySelector(".di-select");
    assert.ok(select, "the document scope control is a themed select");
    assert.ok(!select.className.includes("di-btn"), "the select does not reuse the button fill");
    assert.ok(
      container.querySelector(".di-select-wrap .di-select-caret"),
      "the caret is a sibling element that inherits the text colour",
    );
    const optionLabels = [...select.querySelectorAll("option")].map((o) => o.textContent);
    assert.equal(optionLabels[0], "graph.all", "the first choice is the whole base");
    assert.equal(optionLabels.length, OVERVIEW.documents.length + 1, "one option per document");
    assert.ok(optionLabels.includes("handbook.md"), "documents are listed by name");
    assert.equal(select.getAttribute("aria-label"), "graph.scope", "the control is named");
    assert.equal(
      container.querySelectorAll("select.di-btn").length,
      0,
      "no select anywhere still borrows the button class",
    );

    // ── The stylesheet the page actually shipped ───────────────────────────
    const css = container.querySelector("style").textContent;
    assert.ok(css.includes(".di-select {"), "the select rules are in the sheet");
    assert.ok(
      /\.di-select\s+\{[^}]*background-color:\s*var\(--dsw-alias-bg-base/.test(css),
      "the select fill is the opaque base surface, not a translucent layer",
    );
    assert.ok(css.includes(".di-select option"), "the option list carries the same fill");
    assert.ok(
      !css.includes(".di-switch input::after"),
      "the toggle thumb is not a pseudo-element on a replaced input",
    );
    assert.ok(
      /\.di-switch input:checked\s*\{[^}]*background-position:\s*14px/.test(css),
      "the toggle thumb moves by background-position, which every engine draws",
    );

    await act(async () => {
      click(findByText(container, "tabs.search"));
    });
    assert.ok(container.querySelector('input[type="text"], .di-search input'), "the retrieval tab has its query field");
    // The scope control on this tab and the sort control on the table tab were the
    // other two offenders; both must now be the same themed component.
    assert.ok(container.querySelector(".di-select"), "the retrieval scope uses the themed select");
    assert.equal(container.querySelectorAll("select.di-btn").length, 0, "no select borrows the button class here either");

  } finally {
    // Unmount first: the page's poll timer and the graph's animation frame both
    // belong to it, and leaving either running holds the test process open.
    const { act } = await import("react");
    if (root != null) await act(async () => root.unmount());
    environment.restore();
  }
});

test("a failing overview is shown as a dismissible message, not a blank panel", async () => {
  const environment = installDom();
  let root = null;
  try {
    const { exports } = await loadBundle();
    const { ctx, registered } = fakeClientCtx();
    exports.apply(ctx);
    const panel = registered.find((entry) => entry.options?.name === "main");
    const api = async () => {
      throw Object.assign(new Error("no route"), { code: "docindex/no-model" });
    };
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const container = globalThis.document.getElementById("root");
    await act(async () => {
      root = createRoot(container);
      root.render(React.createElement(panel.component, { api, t }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    assert.ok(container.querySelector(".di-error"), "the page keeps its frame and explains itself");
    assert.ok(container.innerHTML.includes("error.noModel"), "the no-route case names the fix");
  } finally {
    const { act } = await import("react");
    if (root != null) await act(async () => root.unmount());
    environment.restore();
  }
});
