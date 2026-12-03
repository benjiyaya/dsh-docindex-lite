/**
 * The documents tab: one row per knowledge-base document, with the numbers that
 * actually describe it.
 *
 * Two size columns, deliberately. "Source file" is what the thing on disk weighs
 * right now (and flags the case where it has been deleted since ingestion);
 * "Stored in KB" is what the knowledge base keeps for it — tree JSON, cached page
 * text and BM25 rows — shown as a stacked bar so the composition is visible, not
 * just the total. They are different questions with different answers, and
 * collapsing them to one "size" would be a table that looks precise and is not.
 *
 * Node counts likewise come from two places: the tree's section count (what the
 * retriever reasons over) and the BM25 warm-cache rows (what keyword search can
 * actually see). A document being indexed shows one and not the other, which is
 * exactly the state worth surfacing.
 */
import { createElement as h, useCallback, useMemo, useRef, useState } from 'react';
import { Button, IconButton, Icon, StatusDot, TypeChip, Field, Empty, Select } from './ui.jsx';
import { ago, bytes, count, elapsed, exact, money } from '../format.js';

const COLUMNS = [
  'table.status',
  'table.name',
  'table.type',
  'table.nodes',
  'table.footprint',
  'table.source',
  'table.pages',
  'table.parser',
  'table.cost',
  'table.updated',
  'table.actions',
];

const SORTS = [
  ['updated', 'filter.sort.updated'],
  ['name', 'filter.sort.name'],
  ['source', 'filter.sort.size'],
  ['footprint', 'filter.sort.footprint'],
  ['nodes', 'filter.sort.nodes'],
];

const STATUSES = ['all', 'indexed', 'indexing', 'error'];

export function DocumentsTab({
  t,
  docs,
  stats,
  activity,
  loading,
  selectedId,
  onSelect,
  onShowInGraph,
  onDelete,
  onUpload,
  onIngestPath,
  busy,
}) {
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('updated');
  const [dropping, setDropping] = useState(false);
  const inputRef = useRef(null);
  const dragDepth = useRef(0);

  const rows = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const picked = (docs || []).filter((doc) => {
      if (status !== 'all' && doc.status !== status) return false;
      if (needle.length === 0) return true;
      return (
        doc.doc_name.toLowerCase().includes(needle) ||
        (doc.description || '').toLowerCase().includes(needle) ||
        (doc.source_path || '').toLowerCase().includes(needle) ||
        (doc.tags || []).some((tag) => tag.toLowerCase().includes(needle))
      );
    });
    const key = {
      updated: (d) => d.updated_at,
      name: (d) => d.doc_name.toLowerCase(),
      source: (d) => d.source_bytes || 0,
      footprint: (d) => d.kb_bytes,
      nodes: (d) => d.node_count,
    }[sort];
    const desc = sort !== 'name';
    return [...picked].sort((a, b) => {
      const av = key(a);
      const bv = key(b);
      if (av === bv) return a.doc_name.localeCompare(b.doc_name);
      return (av > bv ? 1 : -1) * (desc ? -1 : 1);
    });
  }, [docs, filter, status, sort]);

  const pickFiles = useCallback(() => inputRef.current?.click(), []);

  const onDrop = (event) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDropping(false);
    const files = [...(event.dataTransfer?.files || [])];
    if (files.length > 0) onUpload(files);
  };

  const empty = !loading && (docs || []).length === 0;

  return h(
    'div',
    {
      style: { position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 },
      onDragEnter: (event) => {
        if (!event.dataTransfer?.types?.includes('Files')) return;
        dragDepth.current += 1;
        setDropping(true);
      },
      onDragOver: (event) => event.preventDefault(),
      onDragLeave: () => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDropping(false);
      },
      onDrop,
    },
    h(
      'div',
      { className: 'di-toolbar' },
      h(Field, { icon: 'search' },
        h('input', {
          type: 'search',
          value: filter,
          placeholder: t('filter.searchPlaceholder'),
          onChange: (event) => setFilter(event.target.value),
          'aria-label': t('filter.searchPlaceholder'),
        })),
      ...(status === 'all' && filter.length === 0
        ? []
        : [
            h(
              'button',
              {
                key: 'clear',
                className: 'di-btn',
                'data-kind': 'ghost',
                onClick: () => {
                  setFilter('');
                  setStatus('all');
                },
              },
              h(Icon, { name: 'close', size: 12 }),
              t('filter.count', { shown: rows.length, total: (docs || []).length }),
            ),
          ]),
      STATUSES.map((value) =>
        h(
          'button',
          {
            key: value,
            className: 'di-btn',
            'data-size': 'sm',
            'data-on': status === value ? 'true' : undefined,
            onClick: () => setStatus(value),
          },
          value === 'all' ? t('filter.all') : t(`status.${value}`),
          value === 'all' ? '' : count(docsFor(status, docs, value)),
        ),
      ),
      h('div', { className: 'di-spacer' }),
      h(Select, {
        size: 'sm',
        label: t('filter.sort'),
        value: sort,
        onChange: setSort,
        options: SORTS.map(([value, key]) => ({ value, label: t(key) })),
      }),
      h(Button, {
        icon: 'upload',
        kind: 'primary',
        onClick: pickFiles,
        disabled: busy,
        children: t('toolbar.addFiles'),
      }),
      h('input', {
        ref: inputRef,
        className: 'di-visually-hidden',
        type: 'file',
        multiple: true,
        onChange: (event) => {
          const files = [...(event.target.files || [])];
          event.target.value = '';
          if (files.length > 0) onUpload(files);
        },
      }),
    ),

    loading && !docs
      ? h(
          'div',
          { className: 'di-scroll' },
          Array.from({ length: 6 }, (_, i) => h('div', { key: i, className: 'di-skeleton', style: { margin: '12px 20px', height: 26 } })),
        )
      : empty
        ? h(Empty, {
            title: t('empty.title'),
            body: t('empty.body'),
            action: h(Button, { icon: 'upload', kind: 'primary', onClick: pickFiles, children: t('toolbar.addFiles') }),
          })
        : h(
            'div',
            { className: 'di-scroll' },
            h(
              'table',
              { className: 'di-table' },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  COLUMNS.map((key, index) =>
                    h(
                      'th',
                      {
                        key,
                        'data-align': index === 3 || index === 4 || index === 5 || index === 8 ? 'right' : undefined,
                        style: index === 0 ? { paddingLeft: 20 } : index === COLUMNS.length - 1 ? { paddingRight: 20, width: 92 } : undefined,
                      },
                      t(key),
                    ),
                  ),
                ),
              ),
              h(
                'tbody',
                null,
                rows.map((doc) =>
                  h(Row, {
                    key: doc.doc_id,
                    doc,
                    t,
                    selected: doc.doc_id === selectedId,
                    onSelect,
                    onShowInGraph,
                    onDelete,
                  }),
                ),
                rows.length === 0
                  ? h('tr', null, h('td', { colSpan: COLUMNS.length }, h('div', { className: 'di-center', style: { padding: 40 } }, t('empty.filtered'))))
                  : null,
              ),
            ),
            h('div', { style: { height: 28 } }),
          ),

    dropping ? h('div', { className: 'di-drop' }, t('empty.drop')) : null,

    activity && activity.length > 0
      ? h(ActivityStrip, { activity, t })
      : null,
  );
}

function docsFor(status, docs, value) {
  void status;
  return (docs || []).filter((doc) => doc.status === value).length;
}

function Row({ doc, t, selected, onSelect, onShowInGraph, onDelete }) {
  const parts = [doc.tree_bytes, doc.page_bytes, doc.bm25_bytes];
  const total = Math.max(1, parts.reduce((a, b) => a + b, 0));
  return h(
    'tr',
    {
      'data-selected': selected ? 'true' : undefined,
      'data-status': doc.status,
      onDoubleClick: () => onSelect(doc.doc_id),
    },
    h(
      'td',
      { style: { paddingLeft: 20, width: 112 } },
      h(
        'span',
        {
          className: 'di-status',
          title: doc.error_message
            ?? (doc.active ? t('status.active', { elapsed: elapsed(Date.now() - Date.parse(doc.active.started_at)) }) : undefined),
        },
        h(StatusDot, { status: doc.status }),
        t(`status.${doc.status}`) || doc.status,
        doc.active ? h('i', { className: 'di-missing', style: { fontStyle: 'normal' } }, '·') : null,
      ),
    ),
    h(
      'td',
      null,
      h(
        'div',
        { className: 'di-cell-name' },
        h(
          'div',
          { style: { minWidth: 0 } },
          h(
            'div',
            { className: 'di-name', onClick: () => onSelect(doc.doc_id), title: doc.source_path || doc.doc_name },
            doc.doc_name,
          ),
          doc.near_duplicate
            ? h(
                'div',
                { style: { display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 } },
                h(
                  'span',
                  {
                    className: 'di-chip',
                    'data-tone': 'dup',
                    title: t('dup.badgeHint', {
                      pct: Math.round(doc.near_duplicate.similarity * 100),
                      name: doc.near_duplicate.doc_name,
                    }),
                  },
                  h(Icon, { name: 'layers', size: 10 }),
                  t('dup.badge', {
                    name: doc.near_duplicate.doc_name,
                    pct: Math.round(doc.near_duplicate.similarity * 100),
                  }),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'di-btn di-btn-mini',
                    onClick: () => onSelect(doc.near_duplicate.doc_id),
                  },
                  doc.near_duplicate.doc_name,
                ),
              )
            : null,
          doc.description && doc.description !== doc.doc_name
            ? h('div', { className: 'di-desc' }, doc.description)
            : null,
          doc.error_message ? h('div', { className: 'di-missing' }, doc.error_message) : null,
        ),
      ),
    ),
    h('td', null, h(TypeChip, { type: doc.type })),
    h(
      'td',
      { 'data-align': 'right', title: t('table.nodesHint', { sections: count(doc.node_count), bm25: count(doc.bm25_rows), depth: doc.tree_depth }) },
      h('span', { className: 'di-num' }, count(doc.node_count)),
      doc.bm25_rows !== doc.node_count
        ? h('div', { className: 'di-desc', style: { maxWidth: 'none' } }, `${count(doc.bm25_rows)} BM25`)
        : null,
    ),
    h(
      'td',
      { 'data-align': 'right', title: t('table.footprintHint', { tree: bytes(doc.tree_bytes), pages: bytes(doc.page_bytes), bm25: bytes(doc.bm25_bytes) }) },
      h('div', { className: 'di-num' }, bytes(doc.kb_bytes)),
      h(
        'div',
        { className: 'di-bar' },
        parts.map((value, index) => h('i', { key: index, style: { width: `${(value / total) * 100}%` } })),
      ),
    ),
    h(
      'td',
      { 'data-align': 'right' },
      h('span', { className: 'di-num' }, doc.source_bytes === null || doc.source_bytes === undefined ? '—' : bytes(doc.source_bytes)),
      doc.source_path && !doc.source_exists ? h('div', { className: 'di-missing' }, t('table.missing')) : null,
    ),
    h(
      'td',
      { 'data-align': 'right', className: 'di-num' },
      doc.page_count !== undefined
        ? count(doc.page_count)
        : doc.line_count !== undefined
          ? `${count(doc.line_count)} l`
          : '—',
    ),
    h('td', { className: 'di-mono', style: { fontSize: 11, color: 'var(--di-ink-3)' } }, doc.parser_used || '—'),
    h('td', { 'data-align': 'right', className: 'di-num' }, money(doc.ingest_cost)),
    h('td', { 'data-align': 'right', style: { whiteSpace: 'nowrap' }, title: exact(doc.updated_at) }, h('span', { className: 'di-num' }, ago(doc.updated_at, t))),
    h(
      'td',
      { style: { paddingRight: 20 } },
      h(
        'span',
        { className: 'di-row-actions' },
        h(IconButton, { icon: 'graph', label: t('table.openGraph'), onClick: () => onShowInGraph(doc.doc_id) }),
        h(IconButton, {
          icon: 'trash',
          tone: 'danger',
          label: t('table.delete'),
          onClick: () => {
            if (window.confirm(t('table.deleteConfirm', { name: doc.doc_name }))) onDelete(doc.doc_id);
          },
        }),
      ),
    ),
  );
}

function ActivityStrip({ activity, t }) {
  const rows = activity.slice(0, 6);
  return h(
    'div',
    { className: 'di-queue' },
    h('h4', null, t('queue.title')),
    rows.map((item) =>
      h(
        'div',
        { key: item.id, className: 'di-queue-row' },
        h(StatusDot, { status: item.state === 'running' ? 'indexing' : item.state === 'done' ? 'indexed' : 'error' }),
        h(
          'span',
          { className: 'di-name', title: item.path },
          item.state === 'running'
            ? `${item.path.split(/[\\/]/u).pop()} · ${t('status.active', { elapsed: elapsed(Date.now() - Date.parse(item.started_at)) })}`
            : item.state === 'done'
              ? t('queue.done', { name: (item.path || '').split(/[\\/]/u).pop(), nodes: count(item.node_count || 0) })
              : `${t('queue.failed')} ${(item.path || '').split(/[\\/]/u).pop()}`,
        ),
        item.error_message ? h('span', { className: 'di-missing' }, item.error_message) : null,
        h('span', { className: 'di-note' }, item.via === 'agent' ? t('queue.viaAgent') : t('queue.viaPage')),
        h('time', { dateTime: item.started_at }, ago(item.finished_at || item.started_at, t)),
      ),
    ),
  );
}
