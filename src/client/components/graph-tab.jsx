/**
 * The knowledge-graph tab: a live 3D view of documents and their section trees,
 * orbiting over the layout built in `graph/scene.js`.
 *
 * Three things govern how this component is written:
 *
 *   - The canvas, not React, owns every frame. Pointer hover writes straight to a
 *     tooltip node; a React state update per mousemove would re-render the whole
 *     page 100 times a second for a tooltip.
 *   - The palette is read from computed theme tokens on mount and whenever the
 *     root's inline style changes, because canvas colours are chosen in JavaScript
 *     and light/dark is a token rewrite, not a stylesheet swap.
 *   - Filters refetch from the Host rather than re-slicing a payload already in
 *     memory: the Host owns the tree parsing and the node budget, and a section
 *     tree can be megabytes.
 */
import { createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GraphScene, toHexColor } from '../graph/scene.js';
import { Button, IconButton, Icon, Slider, Toggle, Empty, Select } from './ui.jsx';
import { bytes as fmtBytes, count as fmtCount } from '../format.js';

/** Token name → palette key. Values are resolved to hex before drawing. */
const PALETTE_TOKENS = {
  doc: '--dsw-alias-brand-primary',
  section: '--dsw-alias-label-tertiary',
  sectionTop: '--dsw-alias-label-secondary',
  error: '--dsw-alias-state-error-primary',
  warn: '--dsw-alias-state-warn-primary',
  ok: '--dsw-alias-state-success-primary',
  business: '--dsw-alias-state-business-primary',
  ring: '--dsw-alias-brand-primary',
  ink: '--dsw-alias-label-primary',
  edge: '--dsw-alias-label-tertiary',
  similarEdge: '--dsw-alias-state-warn-primary',
  scrim: '--dsw-alias-bg-layer-1',
};

const DOC_TYPE_TOKENS = {
  pdf: '--dsw-alias-state-error-primary',
  md: '--dsw-alias-brand-primary',
  markdown: '--dsw-alias-brand-primary',
  txt: '--dsw-alias-brand-primary',
  docx: '--dsw-alias-state-business-primary',
};

export function GraphTab({ api, t, docs, focusDocId, onOpenDoc, onError }) {
  const host = useRef(null);
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const sceneRef = useRef(null);
  const rafRef = useRef(0);
  const dragRef = useRef(null);
  const hoverRef = useRef(-1);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });

  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(-1);
  const [options, setOptions] = useState({
    depth: 2,
    maxNodes: 400,
    sections: true,
    similarity: true,
    rotate: true,
    labels: true,
    docId: focusDocId || '',
  });
  const [pulse, setPulse] = useState(0);

  const set = useCallback((patch) => setOptions((prev) => ({ ...prev, ...patch })), []);

  useEffect(() => {
    if (focusDocId) set({ docId: focusDocId });
  }, [focusDocId, set]);

  // ── Data ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const next = await api('graph', {
          depth: options.sections ? options.depth : 1,
          max_nodes: options.maxNodes,
          ...(options.docId ? { doc_id: options.docId } : {}),
          similarity: options.similarity,
        });
        if (!cancelled) setGraph(next);
      } catch (error) {
        if (!cancelled) onError(error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [options.depth, options.maxNodes, options.sections, options.similarity, options.docId, pulse, api, onError]);

  const scene = useMemo(() => {
    if (!graph?.nodes?.length) return null;
    const built = new GraphScene(graph.nodes, graph.edges);
    built.warm(60);
    built.resetCamera();
    return built;
  }, [graph]);
  sceneRef.current = scene;
  useEffect(() => setSelected(-1), [scene]);

  // ── Palette ──────────────────────────────────────────────────────────────
  const palette = useMemo(() => {
    const surface = host.current;
    // A 2D context is used only to resolve a CSS colour to hex, which is what a
    // canvas gradient needs. Where there is none (a headless render), fall back to
    // the caller's literal rather than failing the whole palette.
    const probe = document.createElement('canvas').getContext?.('2d') ?? null;
    const read = (token, fallback) => {
      const raw = surface
        ? getComputedStyle(surface).getPropertyValue(token).trim() || fallback
        : fallback;
      return probe ? toHexColor(probe, raw, fallback) : raw || fallback;
    };
    const docType = {};
    for (const [type, token] of Object.entries(DOC_TYPE_TOKENS)) {
      docType[type] = read(token, '#888888');
    }
    const out = { docType };
    for (const [key, token] of Object.entries(PALETTE_TOKENS)) {
      out[key] = read(token, '#888888');
    }
    out.edgeFaint = out.edge;
    out.ringSoft = out.section;
    out.font =
      (surface && getComputedStyle(surface).getPropertyValue('--dsw-font-family').trim()) ||
      'ui-sans-serif, system-ui, sans-serif';
    return out;
    // The palette is re-read when the graph reloads or the root's style changes
    // (below); `pulse` lets a manual refresh pick up a theme switch too.
  }, [graph, pulse]);

  useEffect(() => {
    const onStyle = () => setPulse((value) => value + 1);
    const observer = new MutationObserver(onStyle);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);

  // ── Size ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const node = host.current;
    if (!node) return undefined;
    const apply = () => {
      const rect = node.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      sizeRef.current = { width: Math.max(1, rect.width), height: Math.max(1, rect.height), dpr };
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // ── Draw loop ────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !scene) return undefined;
    const ctx = canvas.getContext?.('2d') ?? null;
    // No context means no painting to do: in a headless render the layout still
    // runs, so the geometry stays exercised without touching pixels.
    if (!ctx) return undefined;

    const loop = () => {
      const { width, height, dpr } = sizeRef.current;
      const active = sceneRef.current;
      if (active) {
        if (!active.settled) active.tick();
        if (options.rotate && !dragRef.current && active.settled) active.cam.yaw += 0.0018;
        active.followCamera();
        active.project(width, height);
        active.render(ctx, {
          width,
          height,
          dpr,
          palette,
          labels: options.labels,
          hovered: hoverRef.current,
          selected,
        });
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [scene, palette, options.labels, options.rotate, selected]);

  // ── Pointer ──────────────────────────────────────────────────────────────
  const showTip = (index) => {
    const tip = tipRef.current;
    const active = sceneRef.current;
    if (!tip || !active || index < 0) {
      if (tip) tip.style.display = 'none';
      return;
    }
    const node = active.nodes[index];
    tip.style.display = 'block';
    tip.style.transform = `translate(-50%, calc(-100% - 12px))`;
    tip.style.left = `${active.sx[index]}px`;
    tip.style.top = `${active.sy[index] - Math.max(2, active.radius[index] * active.ss[index])}px`;
    tip.textContent =
      node.kind === 'doc'
        ? `${node.label} · ${fmtCount(node.node_count)} ${t('graph.sections')}`
        : node.label;
  };

  const onPointerDown = (event) => {
    const canvas = canvasRef.current;
    canvas.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      moved: 0,
      pan: event.shiftKey || event.button === 2 || event.ctrlKey,
    };
    host.current.dataset.dragging = 'true';
  };

  const onPointerMove = (event) => {
    const active = sceneRef.current;
    if (!active) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const drag = dragRef.current;

    if (drag) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.pan) active.pan(dx, dy);
      else active.orbit(dx, dy);
      showTip(-1);
      return;
    }
    const hit = active.pick(px, py);
    if (hit !== hoverRef.current) {
      hoverRef.current = hit;
      canvasRef.current.style.cursor = hit >= 0 ? 'pointer' : 'grab';
    }
    showTip(hit);
  };

  const onPointerUp = (event) => {
    const drag = dragRef.current;
    dragRef.current = null;
    delete host.current.dataset.dragging;
    const active = sceneRef.current;
    if (!active || !drag) return;
    if (drag.moved > 4) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const hit = active.pick(event.clientX - rect.left, event.clientY - rect.top);
    setSelected(hit);
    if (hit >= 0) active.focus(hit);
  };

  const onWheel = (event) => {
    const active = sceneRef.current;
    if (!active) return;
    event.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const at = active.unproject(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
    active.zoomBy(Math.exp(-event.deltaY * 0.0014), at);
  };

  const onDoubleClick = () => {
    const active = sceneRef.current;
    if (!active || selected < 0) return;
    const node = active.nodes[selected];
    const docIndex = active.index.get(`doc:${node.doc_id}`);
    if (docIndex !== undefined) active.focus(docIndex);
  };

  const meta = graph?.meta;
  const selectedNode = scene && selected >= 0 ? scene.nodes[selected] : null;
  const selectedDoc = selectedNode ? (docs || []).find((doc) => doc.doc_id === selectedNode.doc_id) : null;

  return h(
    'div',
    { className: 'di-graph', ref: host, 'data-dragging': dragRef.current ? 'true' : undefined },
    h('canvas', {
      ref: canvasRef,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerLeave: () => {
        hoverRef.current = -1;
        showTip(-1);
      },
      onWheel,
      onDoubleClick,
      onContextMenu: (event) => event.preventDefault(),
      role: 'img',
      'aria-label': t('tabs.graph'),
    }),

    h(
      'div',
      { className: 'di-float', 'data-at': 'controls' },
      h(Slider, {
        label: t('graph.depth'),
        hint: t('graph.depthHint'),
        value: options.depth,
        min: 1,
        max: 6,
        onChange: (depth) => set({ depth }),
      }),
      h(Slider, {
        label: t('graph.max'),
        value: options.maxNodes,
        min: 100,
        max: 900,
        step: 50,
        onChange: (maxNodes) => set({ maxNodes }),
        format: (value) => fmtCount(value),
      }),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
        h(Toggle, { checked: options.sections, onChange: (sections) => set({ sections }), label: t('graph.sections') }),
        h(Toggle, { checked: options.similarity, onChange: (similarity) => set({ similarity }), label: t('graph.similar') }),
        h(Toggle, { checked: options.labels, onChange: (labels) => set({ labels }), label: t('graph.labels') }),
        h(Toggle, { checked: options.rotate, onChange: (rotate) => set({ rotate }), label: t('graph.rotate') }),
      ),
      h(Select, {
        block: true,
        label: t('graph.scope'),
        value: options.docId,
        onChange: (docId) => set({ docId }),
        options: [
          { value: '', label: t('graph.all') },
          ...(docs || []).map((doc) => ({ value: doc.doc_id, label: doc.doc_name })),
        ],
      }),
      h('div', { style: { display: 'flex', gap: 6 } },
        h(Button, { size: 'sm', icon: 'refresh', onClick: () => setPulse((value) => value + 1), children: t('toolbar.refresh') }),
        h(Button, {
          size: 'sm',
          kind: 'ghost',
          icon: 'target',
          onClick: () => sceneRef.current?.resetCamera(),
          children: t('graph.reset'),
        }),
      ),
    ),

    h(
      'div',
      { className: 'di-float', 'data-at': 'legend' },
      h('div', { className: 'di-legend-row' },
        h('i', { className: 'di-legend-swatch', style: { background: palette.doc } }),
        t('graph.legend.doc')),
      h('div', { className: 'di-legend-row' },
        h('i', { className: 'di-legend-swatch', style: { background: palette.section, width: 8, height: 8 } }),
        t('graph.legend.section')),
      h('div', { className: 'di-legend-row' },
        h('i', { className: 'di-legend-line' }),
        t('graph.legend.containment')),
      h('div', { className: 'di-legend-row' },
        h('i', { className: 'di-legend-line', 'data-kind': 'similar', style: { borderColor: palette.similarEdge } }),
        t('graph.legend.similar')),
    ),

    h('div', { className: 'di-float', 'data-at': 'hint' }, t('graph.hint')),

    h(Inspector, {
      meta,
      graph,
      node: selectedNode,
      doc: selectedDoc,
      t,
      onOpenDoc,
      onClear: () => setSelected(-1),
    }),

    h('div', { className: 'di-tip', ref: tipRef, style: { display: 'none' } }),

    loading && !graph
      ? h('div', { className: 'di-float', 'data-at': 'hint', style: { top: '50%', right: 'auto', left: '50%', transform: 'translate(-50%,-50%)' } },
          t('toolbar.refreshing'))
      : null,

    !loading && (!graph || graph.nodes.length === 0)
      ? h(Empty, { title: t('graph.empty'), body: t('empty.body') })
      : null,
  );
}

/**
 * The floating inspector: what the selected node is, in the terms the documents
 * table already uses, so a click in the graph and a click in the row tell the same
 * story. With nothing selected it reports what is actually on screen, which is the
 * first thing a reader wants to know once the graph has any size.
 */
function Inspector({ meta, graph, node, doc, t, onOpenDoc, onClear }) {
  if (!meta) return null;
  return h(
    'div',
    { className: 'di-float', 'data-at': 'inspector' },
    node
      ? h(
          'div',
          null,
          h(
            'div',
            { className: 'di-inspect-kind' },
            node.kind === 'doc'
              ? t('graph.legend.doc')
              : `${t('graph.legend.section')} \u00b7 L${node.depth ?? 1}`,
          ),
          h('div', { className: 'di-inspect-title' }, node.label),
          node.summary ? h('div', { className: 'di-inspect-sum' }, node.summary) : null,
          h(
            'dl',
            { className: 'di-kv', style: { marginTop: 10 } },
            doc
              ? [
                  h('dt', { key: 'n' }, t('table.name')),
                  h('dd', { key: 'nv' }, doc.doc_name),
                  h('dt', { key: 's' }, t('table.source')),
                  h('dd', { key: 'sv' }, fmtBytes(doc.source_bytes ?? 0)),
                  h('dt', { key: 'k' }, t('table.footprint')),
                  h('dd', { key: 'kv' }, fmtBytes(doc.kb_bytes)),
                  h('dt', { key: 'd' }, t('table.nodes')),
                  h('dd', { key: 'dv' }, fmtCount(doc.node_count)),
                ]
              : null,
          ),
          h(
            'div',
            { style: { display: 'flex', gap: 6, marginTop: 12 } },
            h(Button, { size: 'sm', icon: 'doc', onClick: () => onOpenDoc(node.doc_id), children: t('graph.openDoc') }),
            h(IconButton, { icon: 'close', label: t('detail.close'), onClick: onClear }),
          ),
        )
      : h(
          'div',
          null,
          h(
            'div',
            { className: 'di-inspect-kind' },
            t('graph.counts', {
              docs: meta.document_count,
              sections: meta.section_count,
              links: graph.edges.length,
            }),
          ),
          h('div', { className: 'di-inspect-sum', style: { marginTop: 6 } }, t('graph.noneSelected')),
        ),
    meta.truncated
      ? h(
          'div',
          { className: 'di-note', style: { marginTop: 9 } },
          t('graph.truncated', { shown: meta.section_count, total: meta.section_total }),
        )
      : null,
  );
}
