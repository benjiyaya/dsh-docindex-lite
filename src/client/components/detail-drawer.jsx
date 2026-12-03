/**
 * The document drawer: the record behind a table row.
 *
 * It re-reads the document rather than trusting the row it was opened from, and
 * loads its outline separately — a 53-page paper has 1,474 sections, and a drawer
 * that blocked on that would feel broken on open.
 */
import { createElement as h, useEffect, useState } from 'react';
import { Button, IconButton, Icon, TypeChip, StatusDot } from './ui.jsx';
import { ago, bytes, count, exact, money } from '../format.js';

export function DetailDrawer({ api, t, docId, onClose, onShowInGraph, onDelete, onError, onChanged }) {
  const [detail, setDetail] = useState(null);
  const [sections, setSections] = useState(null);

  useEffect(() => {
    if (!docId) return undefined;
    let alive = true;
    setDetail(null);
    setSections(null);

    (async () => {
      try {
        const next = await api('document', { doc_id: docId });
        if (!alive) return;
        setDetail(next);
        const outline = await api('sections', { doc_id: docId, depth: 6 });
        if (alive) setSections(outline.sections || []);
      } catch (error) {
        if (alive) onError(error);
      }
    })();

    return () => {
      alive = false;
    };
  }, [docId, api, onError]);

  if (!docId) return null;
  const doc = detail?.doc;

  return h(
    'aside',
    { className: 'di-drawer', 'aria-label': t('detail.title') },
    h(DrawerHead, { doc, t, onClose }),
    h(
      'div',
      { className: 'di-drawer-body' },
      doc ? h(RecordBlock, { doc, t }) : h(SkeletonLines, { rows: 5 }),
      doc ? h(ReindexRow, { doc, t, api, onError, onChanged, onShowInGraph, onDelete }) : null,
      doc ? h(OutlineBlock, { sections, t }) : null,
    ),
  );
}

function DrawerHead({ doc, t, onClose }) {
  return h(
    'div',
    { className: 'di-drawer-head' },
    h(
      'div',
      { style: { minWidth: 0, flex: 1 } },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
        h(TypeChip, { type: doc?.type }),
        doc ? h('span', { className: 'di-status' }, h(StatusDot, { status: doc.status }), t(`status.${doc.status}`)) : null,
      ),
      h('div', { style: { fontWeight: 600, marginTop: 6, fontSize: 14, wordBreak: 'break-word' } }, doc?.doc_name || '…'),
    ),
    h(IconButton, { icon: 'close', label: t('detail.close'), onClick: onClose }),
  );
}

function RecordBlock({ doc, t }) {
  const pages = doc.page_count !== undefined
    ? count(doc.page_count)
    : doc.line_count !== undefined
      ? `${count(doc.line_count)} lines`
      : '—';

  return h(
    'div',
    null,
    h('div', { className: 'di-section-title' }, t('detail.meta')),
    h(
      'dl',
      { className: 'di-kv' },
      field(t('table.source'), doc.source_bytes === null || doc.source_bytes === undefined
        ? '—'
        : `${bytes(doc.source_bytes)}${doc.source_exists ? '' : ` · ${t('table.missing')}`}`, doc.source_path),
      field(t('table.footprint'), bytes(doc.kb_bytes), t('table.footprintHint', {
        tree: bytes(doc.tree_bytes),
        pages: bytes(doc.page_bytes),
        bm25: bytes(doc.bm25_bytes),
      })),
      field(t('table.nodes'), `${count(doc.node_count)} · ${count(doc.bm25_rows)} BM25`, t('table.nodesHint', {
        sections: count(doc.node_count),
        bm25: count(doc.bm25_rows),
        depth: doc.tree_depth,
      })),
      field(t('table.pages'), pages),
      field(t('table.parser'), doc.parser_used || '—'),
      field(t('table.cost'), money(doc.ingest_cost)),
      field(t('table.updated'), ago(doc.updated_at, t), exact(doc.updated_at)),
      field('doc_id', doc.doc_id, doc.doc_id, true),
    ),
    doc.description && doc.description !== doc.doc_name
      ? h(
          'div',
          null,
          h('div', { className: 'di-section-title' }, t('detail.description')),
          h('div', { className: 'di-inspect-sum' }, doc.description),
        )
      : null,
    doc.error_message
      ? h(
          'div',
          null,
          h('div', { className: 'di-section-title', style: { color: 'var(--di-err)' } }, t('detail.error')),
          h('div', { className: 'di-inspect-sum' }, doc.error_message),
        )
      : null,
  );
}

function ReindexRow({ doc, t, api, onError, onChanged, onShowInGraph, onDelete }) {
  const reingest = async () => {
    try {
      await api('ingest', { path: doc.source_path });
      onChanged?.();
    } catch (error) {
      onError(error);
    }
  };
  return h(
    'div',
    { style: { display: 'flex', gap: 6, marginTop: 14, alignItems: 'center' } },
    h(Button, { size: 'sm', icon: 'graph', onClick: () => onShowInGraph(doc.doc_id), children: t('table.openGraph') }),
    h(Button, {
      size: 'sm',
      icon: 'refresh',
      disabled: !doc.source_path || !doc.source_exists,
      title: doc.source_path || t('table.missing'),
      onClick: reingest,
      children: t('detail.reingest'),
    }),
    h('div', { className: 'di-spacer' }),
    h(Button, {
      size: 'sm',
      kind: 'danger',
      icon: 'trash',
      onClick: () => {
        if (window.confirm(t('table.deleteConfirm', { name: doc.doc_name }))) onDelete(doc.doc_id);
      },
      children: t('table.delete'),
    }),
  );
}

function OutlineBlock({ sections, t }) {
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'di-section-title' },
      t('detail.outline'),
      sections ? h('span', { className: 'di-note' }, t('detail.sections', { count: count(sections.length) })) : null,
    ),
    sections === null
      ? h(SkeletonLines, { rows: 6, height: 8 })
      : sections.length === 0
        ? h('div', { className: 'di-note' }, t('detail.noOutline'))
        : h(
            'ul',
            { className: 'di-outline' },
            sections.map((section) =>
              h(
                'li',
                { key: section.node_id },
                h(
                  'div',
                  {
                    className: 'di-outline-row',
                    style: { paddingLeft: `${Math.min(5, (section.depth || 1) - 1) * 12}px` },
                    title: section.summary || section.title,
                  },
                  section.depth === 1 ? h(Icon, { name: 'layers', size: 11 }) : null,
                  h('b', null, String(section.title || '').replace(/^#+\s*/u, '')),
                  section.summary ? h('span', null, section.summary) : null,
                ),
              ),
            ),
          ),
  );
}

function SkeletonLines({ rows, height = 10 }) {
  return h(
    'div',
    null,
    Array.from({ length: rows }, (_, index) =>
      h('div', {
        key: index,
        className: 'di-skeleton',
        style: { marginBottom: 8, height, width: `${88 - index * 7}%` },
      }),
    ),
  );
}

function field(label, value, title, mono) {
  return [
    h('dt', { key: `${label}-k` }, label),
    h(
      'dd',
      { key: `${label}-v`, title, className: mono ? 'di-mono' : undefined, style: mono ? { fontSize: 11, wordBreak: 'break-all' } : undefined },
      value,
    ),
  ];
}
