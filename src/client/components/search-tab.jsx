/**
 * Test retrieval: the same call `docindex_search` makes, in front of the documents
 * it is drawing on.
 *
 * It belongs here because it is the only way to see whether an ingest was any good
 * — a table full of "indexed" rows says the pipeline ran, not that a question about
 * the material finds the right section.
 */
import { createElement as h, useState } from 'react';
import { Button, Icon, Field, Empty, Select } from './ui.jsx';

export function SearchTab({ api, t, docs, onError, onOpenDoc }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const [topK, setTopK] = useState(5);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (event) => {
    event?.preventDefault?.();
    const trimmed = query.trim();
    if (trimmed.length === 0 || busy) return;
    setBusy(true);
    try {
      const found = await api('search', {
        query: trimmed,
        top_k: topK,
        ...(scope ? { doc_ids: [scope] } : {}),
      });
      setResult(found);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  return h(
    'div',
    { className: 'di-scroll', style: { display: 'flex', flexDirection: 'column' } },
    h(
      'form',
      { className: 'di-search', onSubmit: run },
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
        h(Field, { icon: 'search' },
          h('input', {
            value: query,
            onChange: (event) => setQuery(event.target.value),
            placeholder: t('search.placeholder'),
            'aria-label': t('search.title'),
            autoFocus: true,
          })),
        h(Button, { kind: 'primary', icon: 'play', type: 'submit', disabled: busy || query.trim().length === 0, children: busy ? t('search.running') : t('search.run') }),
      ),
      h('div', { style: { display: 'flex', gap: 12, alignItems: 'center' } },
        h(Select, {
          size: 'sm',
          label: t('search.scope'),
          value: scope,
          onChange: setScope,
          options: [
            { value: '', label: t('search.allDocs') },
            ...(docs || []).map((doc) => ({ value: doc.doc_id, label: doc.doc_name })),
          ],
        }),
        h('label', { className: 'di-switch' },
          h('span', { className: 'di-note' }, 'top_k'),
          h('input', {
            type: 'range',
            min: 1,
            max: 20,
            value: topK,
            onChange: (event) => setTopK(Number(event.target.value)),
          }),
          h('b', { className: 'di-num' }, topK)),
        h('div', { className: 'di-spacer' }),
        result ? h('span', { className: 'di-note' }, t('search.results', { count: result.passage_count, tokens: result.token_count })) : null,
      ),
    ),

    result && result.passages.length === 0
      ? h(Empty, { title: t('search.none'), body: '' })
      : null,

    result && result.passages.length > 0
      ? h(
          'div',
          { className: 'di-hits' },
          result.passages.map((passage, index) =>
            h(
              'article',
              { key: `${passage.doc_id}:${passage.node_id}:${index}`, className: 'di-hit' },
              h(
                'header',
                { className: 'di-hit-head' },
                h('span', { className: 'di-chip' }, index + 1),
                h('b', { style: { cursor: 'pointer' }, onClick: () => onOpenDoc(passage.doc_id) }, passage.doc_name),
                h('span', { className: 'di-hit-crumbs' }, passage.breadcrumbs.join(' › ') || passage.title),
              ),
              h('div', { className: 'di-hit-body' }, passage.text.trim() || '(no text)'),
              h('footer', { className: 'di-hit-foot' },
                h('span', { className: 'di-mono' }, passage.node_id),
                passage.truncated ? h('span', null, '… truncated') : null,
                h('div', { className: 'di-spacer' }),
                h('button', { type: 'button', className: 'di-btn', 'data-size': 'sm', onClick: () => onOpenDoc(passage.doc_id) },
                  h(Icon, { name: 'doc', size: 12 }), t('graph.openDoc'))),
            ),
          ),
        )
      : null,

    !result
      ? h('div', { className: 'di-hits', style: { opacity: 0.75 } },
          h('p', { className: 'di-empty-body', style: { margin: 0, textAlign: 'left' } }, t('search.title')),
          h('p', { className: 'di-note' }, 'BM25 first; the reasoning walk over each document tree only runs when keyword scoring is not decisive.'))
      : null,
  );
}
