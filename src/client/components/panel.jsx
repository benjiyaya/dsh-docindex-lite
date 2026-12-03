/**
 * The DocIndex page.
 *
 * One fetch of `/api/docindex` "overview" fills the header, the stats strip, and
 * the table, and it is re-polled while the page is open — the Host forwards no
 * DocIndex events, so polling is the honest way to stay live. It is cheap (the
 * read model caches tree projections and file sizes), it stops when the tab is
 * hidden or another panel is selected, and it speeds up while something is
 * actually indexing.
 */
import { createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DocumentsTab } from './documents-tab.jsx';
import { GraphTab } from './graph-tab.jsx';
import { SearchTab } from './search-tab.jsx';
import { DetailDrawer } from './detail-drawer.jsx';
import { Button, Field, Icon, IconButton } from './ui.jsx';
import { ago, bytes, count, exact } from '../format.js';
import { toBase64 } from '../api.js';

const POLL_IDLE = 4000;
const POLL_ACTIVE = 1200;

export function Panel({ api, t }) {
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('documents');
  const [selectedId, setSelectedId] = useState(null);
  const [focusDocId, setFocusDocId] = useState('');
  const [uploads, setUploads] = useState([]);
  const [pathValue, setPathValue] = useState('');
  const [live, setLive] = useState(true);
  /**
   * Why the page cannot reach its API, or null when it can.
   *
   * Collapsing every failure into "this profile has no web server" was wrong
   * twice over: it fired on any message containing "not found", and it blamed
   * the deployment for what was usually a Host-side registration problem. Each
   * cause now says what it is, and the raw message stays on screen, because a
   * page that hides the actual error is how a two-hour debugging session starts.
   */
  const [transport, setTransport] = useState(null);
  /**
   * A refusal, with the means to override it.
   *
   * Duplicate detection blocking an ingest is a decision handed back to the
   * user, so the page must carry the decision — the match it was measured
   * against and a way to say "index it anyway" — rather than showing an error
   * the user then has to retype the file for.
   */
  const [duplicate, setDuplicate] = useState(null);
  const [notice, setNotice] = useState(null);
  const inFlight = useRef(false);
  const notifyErrorRef = useRef(null);

  const load = useCallback(
    async (quiet = true) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (!quiet) setLoading(true);
      try {
        const next = await api('overview');
        setData(next);
        setTransport(null);
      } catch (error) {
        // Only a missing connection layer is claimed outright. Everything else
        // stays an ordinary, dismissible error carrying its real message — a
        // full-screen verdict about the deployment needs evidence, not a
        // substring match, or it will be wrong the first time the Host says
        // "not found" about something else entirely.
        if (error?.code === 'transport/unavailable') {
          setTransport({ reason: 'noConnection', message: String(error.message) });
        } else {
          setTransport(null);
          if (!quiet) notifyErrorRef.current?.(error);
        }
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const busy = (data?.activity || []).some((item) => item.state === 'running') || uploads.length > 0;

  useEffect(() => {
    if (!live || transport !== null) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, busy ? POLL_ACTIVE : POLL_IDLE);
    return () => clearInterval(timer);
  }, [live, busy, load, transport]);

  const stats = data?.stats;
  const docs = data?.documents || [];

  const notifyError = useCallback(
    (cause) => {
      const raw = cause?.message || String(cause);
      const message = cause?.code === 'docindex/no-model' ? t('error.noModel') : raw;
      // A call that reached no handler looks like a missing endpoint from here,
      // so say that as a possibility with the message still underneath it.
      const hint = /404|no such (route|endpoint)|not found|unknown (method|endpoint)/iu.test(raw)
        ? t('error.noRouteHint')
        : undefined;
      setError({ message, hint, code: cause?.code });
    },
    [t],
  );
  notifyErrorRef.current = notifyError;

  /** Read one ingest outcome and surface what it says about the base. */
  const noteResult = useCallback((result) => {
    if (result?.near_duplicate) {
      setNotice({
        message: t('dup.similar', {
          pct: Math.round(result.near_duplicate.similarity * 100),
          other: result.near_duplicate.doc_name,
        }),
        docId: result.near_duplicate.doc_id,
      });
    }
  }, [t]);

  /** Turn a coded Host failure into the right surface for it. */
  const handleFailure = useCallback((cause, retry) => {
    if (cause?.code === 'docindex/duplicate') {
      const details = cause.details ?? {};
      setDuplicate({
        message: t('dup.refused', {
          name: retry?.name ?? 'This file',
          other: details.doc_name ?? details.doc_id ?? 'another document',
          pct: Math.round((details.similarity ?? 0) * 100),
        }),
        retry,
      });
      return true;
    }
    notifyErrorRef.current?.(cause);
    return false;
  }, [t]);

  const uploadFiles = useCallback(
    async (files) => {
      const queue = files.map((file) => ({ id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`, file, state: 'queued' }));
      setUploads((prev) => [...prev, ...queue]);
      for (const item of queue) {
        setUploads((prev) => prev.map((row) => (row.id === item.id ? { ...row, state: 'uploading' } : row)));
        try {
          const bytesPayload = new Uint8Array(await item.file.arrayBuffer());
          // The upload op reads its body straight off the request, so the JSON
          // envelope carries only the name; bytes ride behind it.
          const result = await apiUpload(api, item.file.name, bytesPayload);
          setUploads((prev) => prev.filter((row) => row.id !== item.id));
          noteResult(result);
        } catch (error) {
          setUploads((prev) =>
            prev.map((row) => (row.id === item.id ? { ...row, state: 'error', message: error.message } : row)),
          );
          const data = new Uint8Array(await item.file.arrayBuffer());
          handleFailure(error, {
            name: item.file.name,
            run: () => apiUpload(api, item.file.name, data, true),
          });
        }
        await load(true);
      }
    },
    [api, load, noteResult, handleFailure],
  );

  const ingestPath = useCallback(
    async (event) => {
      event?.preventDefault?.();
      const value = pathValue.trim();
      if (value.length === 0) return;
      setPathValue('');
      setUploads((prev) => [...prev, { id: value, file: { name: value }, state: 'uploading' }]);
      try {
        const result = await api('ingest', { path: value });
        setUploads((prev) => prev.filter((row) => row.id !== value));
        noteResult(result);
      } catch (error) {
        setUploads((prev) => prev.map((row) => (row.id === value ? { ...row, state: 'error', message: error.message } : row)));
        handleFailure(error, {
          name: value.split(/[\\/]/u).pop(),
          run: () => api('ingest', { path: value, force: true }),
        });
      }
      await load(true);
    },
    [api, load, noteResult, handleFailure, pathValue],
  );

  const remove = useCallback(
    async (docId) => {
      try {
        const gone = await api('delete', { doc_id: docId });
        if (selectedId === docId) setSelectedId(null);
        await load(true);
        if (gone?.deleted) {
          // A quiet confirmation is enough: the row disappearing is the message.
          setData((prev) => prev);
        }
      } catch (error) {
        notifyError(error);
      }
    },
    [api, load, notifyError, selectedId],
  );

  const showInGraph = useCallback((docId) => {
    setFocusDocId(docId);
    setTab('graph');
  }, []);

  const openDoc = useCallback((docId) => {
    setSelectedId(docId);
    setTab('documents');
  }, []);

  const lastChange = useMemo(() => {
    const stamps = docs.map((doc) => Date.parse(doc.updated_at)).filter(Number.isFinite);
    if (stamps.length === 0) return null;
    return new Date(Math.max(...stamps)).toISOString();
  }, [docs]);

  if (transport !== null) {
    return h(
      'div',
      { className: 'di-root' },
      h(PageHead, { t, stats: null, onRefresh: () => load(false), uploading: false, missingApi: true }),
      h('div', { className: 'di-center', style: { flex: 1 } },
        h('div', { style: { maxWidth: '62ch' } },
          h('p', { className: 'di-empty-title' }, t('error.title')),
          h('p', { className: 'di-empty-body' }, t(`error.${transport.reason}`)),
          h('p', { className: 'di-note di-mono', style: { marginTop: 10, wordBreak: 'break-word' } },
            transport.message),
          h('div', { style: { marginTop: 14 } },
            h(Button, { icon: 'refresh', onClick: () => load(false), children: t('error.retry') })))),
    );
  }

  return h(
    'div',
    { className: 'di-root' },
    h(PageHead, {
      t,
      stats,
      lastChange,
      onRefresh: () => load(false),
      uploading: uploads.length > 0,
      pathValue,
      setPathValue,
      ingestPath,
      live,
      setLive,
      busy,
    }),

    error
      ? h('div', { className: 'di-error', role: 'alert' },
          h('b', null, t('error.title')),
          error.message,
          error.hint
            ? h('div', { className: 'di-note', style: { marginTop: 6 } }, error.hint)
            : null,
          h('div', { style: { display: 'flex', gap: 8, marginTop: 9 } },
            h(Button, { size: 'sm', icon: 'refresh', onClick: () => { setError(null); load(false); }, children: t('error.retry') }),
            h(Button, { size: 'sm', kind: 'ghost', onClick: () => setError(null), children: t('detail.close') })))
      : null,

    duplicate
      ? h(
          'div',
          { className: 'di-notice', role: 'status' },
          h('b', null, t('dup.refusedTitle')),
          duplicate.message,
          h(
            'div',
            { style: { display: 'flex', gap: 8, marginTop: 9 } },
            h(Button, {
              size: 'sm',
              kind: 'primary',
              icon: 'plus',
              onClick: async () => {
                const retry = duplicate.retry;
                setDuplicate(null);
                if (typeof retry?.run !== 'function') return;
                try {
                  noteResult(await retry.run());
                } catch (error) {
                  notifyError(error);
                }
                await load(true);
              },
              children: t('dup.anyway'),
            }),
            h(Button, { size: 'sm', kind: 'ghost', onClick: () => setDuplicate(null), children: t('detail.close') }),
          ),
        )
      : null,

    notice
      ? h(
          'div',
          { className: 'di-notice', role: 'status' },
          notice.message,
          h(
            'div',
            { style: { display: 'flex', gap: 8, marginTop: 7 } },
            h(Button, { size: 'sm', icon: 'doc', onClick: () => openDoc(notice.docId), children: t('graph.openDoc') }),
            h(Button, { size: 'sm', kind: 'ghost', onClick: () => setNotice(null), children: t('detail.close') }),
          ),
        )
      : null,

    stats ? h(StatsStrip, { t, stats, docs }) : null,

    h(
      'div',
      { className: 'di-tabs' },
      [
        ['documents', t('tabs.documents'), docs.length],
        ['graph', t('tabs.graph'), stats ? stats.nodes : 0],
        ['search', t('tabs.search'), null],
      ].map(([key, label, badge]) =>
        h(
          'button',
          {
            key,
            className: 'di-tab',
            role: 'tab',
            'aria-selected': tab === key ? 'true' : 'false',
            onClick: () => setTab(key),
          },
          h(Icon, { name: key === 'documents' ? 'doc' : key === 'graph' ? 'graph' : 'search', size: 13 }),
          label,
          badge !== null ? h('em', { className: 'di-num' }, count(badge)) : null,
        ),
      ),
      h('div', { className: 'di-tabs-right' },
        uploads.length > 0
          ? h('span', { className: 'di-note' }, `${uploads.filter((u) => u.state === 'error').length === 0 ? '' : `${uploads.filter((u) => u.state === 'error').length} failed · `}${uploads.length} ${t('queue.title').toLowerCase()}`)
          : null),
    ),

    h(
      'div',
      { className: 'di-body' },
      tab === 'documents'
        ? h(DocumentsTab, {
            t,
            docs,
            stats,
            activity: [...uploads.map((u) => ({ id: u.id, path: u.file.name, state: u.state === 'error' ? 'error' : 'running', error_message: u.message, started_at: new Date().toISOString(), via: 'page' })), ...(data?.activity || [])],
            loading,
            selectedId,
            onSelect: setSelectedId,
            onShowInGraph: showInGraph,
            onDelete: remove,
            onUpload: uploadFiles,
            onIngestPath: ingestPath,
            busy,
          })
        : null,
      tab === 'graph'
        ? h(GraphTab, { api, t, docs, focusDocId, onOpenDoc: openDoc, onError: notifyError })
        : null,
      tab === 'search'
        ? h(SearchTab, { api, t, docs, onError: notifyError, onOpenDoc: openDoc })
        : null,
      tab === 'documents'
        ? h(DetailDrawer, {
            api,
            t,
            docId: selectedId,
            onClose: () => setSelectedId(null),
            onShowInGraph: showInGraph,
            onDelete: remove,
            onError: notifyError,
            onChanged: () => load(true),
          })
        : null,
    ),
  );
}

function PageHead({ t, stats, lastChange, onRefresh, uploading, pathValue, setPathValue, ingestPath, live, setLive, busy, missingApi }) {
  return h(
    'header',
    { className: 'di-head' },
    h('div', { className: 'di-mark' }, h(Icon, { name: 'database', size: 17 })),
    h(
      'div',
      { style: { minWidth: 0 } },
      h('h1', { className: 'di-title' }, t('panel')),
      stats
        ? h('div', { className: 'di-sub' },
            h('span', null, `${t('stats.namespace')} ${stats.namespace}`),
            h('code', { title: stats.database_path }, stats.database_path),
            lastChange ? h('span', { title: exact(lastChange) }, `· ${ago(lastChange, t)}`) : null)
        : null,
    ),
    h(
      'div',
      { className: 'di-head-actions' },
      !missingApi && setPathValue
        ? h(
            'form',
            { onSubmit: ingestPath, style: { display: 'flex', gap: 6, alignItems: 'center' } },
            h(Field, { icon: 'folder' },
              h('input', {
                value: pathValue,
                onChange: (event) => setPathValue(event.target.value),
                placeholder: t('toolbar.pathPlaceholder'),
                'aria-label': t('toolbar.addByPath'),
                style: { width: 210 },
                spellCheck: false,
              })),
            h(Button, { type: 'submit', icon: 'plus', disabled: busy || !pathValue.trim(), children: t('toolbar.pathAdd') }),
          )
        : null,
      setLive
        ? h('label', { className: 'di-switch', title: t('toolbar.autorefHint') },
            h('input', { type: 'checkbox', checked: live, onChange: (event) => setLive(event.target.checked) }),
            t('toolbar.autoref'))
        : null,
      h(IconButton, { icon: 'refresh', label: uploading ? t('toolbar.refreshing') : t('toolbar.refresh'), onClick: () => onRefresh(), disabled: uploading }),
    ),
  );
}

function StatsStrip({ t, stats }) {
  const tiles = [
    { label: t('stats.documents'), value: count(stats.documents), hint: `${count(stats.indexed)} ${t('status.indexed').toLowerCase()} · ${count(stats.errors)} ${t('status.error').toLowerCase()}` },
    { label: t('stats.sections'), value: count(stats.nodes) },
    { label: t('stats.footprint'), value: bytes(stats.stored_bytes), hint: `${t('stats.onDisk')} ${bytes(stats.database_bytes)}`, tone: null },
    { label: t('stats.source'), value: bytes(stats.source_bytes) },
    { label: t('stats.cost'), value: stats.total_cost > 0 ? `$${stats.total_cost.toFixed(3)}` : '—' },
  ];
  return h(
    'div',
    { className: 'di-stats' },
    tiles.map((tile) =>
      h(
        'div',
        { key: tile.label, className: 'di-stat', 'data-tone': tile.tone, title: tile.hint },
        h('b', { className: 'di-num' }, tile.value),
        h('span', null, tile.label),
        tile.hint ? h('i', null, tile.hint) : null,
      ),
    ),
  );
}

/**
 * Upload one file as raw bytes behind a small JSON header.
 *
 * The `upload` operation is the only one that does not fit the `{method,payload}`
 * envelope's JSON body, because a base64 copy of a PDF inside JSON costs a third
 * more bytes on a path that is already the user's own disk. So the carrier sends
 * the envelope first and the file after it, and the Host reads the tail.
 */
async function apiUpload(api, name, payload, force) {
  return api('upload', { name, data: toBase64(payload), ...(force ? { force: true } : {}) });
}
