/**
 * dsh-docindex-lite — the browser half.
 *
 * It claims one seat in the left sidebar (`sidebar.panellist`) and the matching
 * panel in the layout's keyed `main` slot; the id is shared, because the sidebar
 * row selects a panel by exactly that key and a missing occupant throws.
 *
 * Everything else this file does is registration, and everything it registers is
 * disposed with the plugin's fiber: dictionaries, two slot entries, and the
 * stylesheet, which renders inside the page so unmounting the panel takes it too.
 *
 * The ids are suffixed `-lite` so this build can be installed beside the full
 * `dsh-docindex` plugin without the two fighting over one panel key or one route.
 */
import { createElement as h } from 'react';
import { createApi } from './api.js';
import { CSS } from './styles.js';
import { NAMESPACE, dictionaries } from './locale.js';
import { Panel } from './components/panel.jsx';
import { Boundary } from './components/boundary.jsx';

/** Same id in both seats: the row's identity *is* the panel's key. */
export const PANEL_ID = 'docindex-lite';

export const name = 'dsh-docindex-lite';
export const inject = ['slots', 'connection', 'locale'];

export function apply(ctx) {
  ctx.effect(
    () => ctx.locale.register(NAMESPACE, dictionaries),
    'dsh-docindex-lite: page dictionaries',
  );

  const t = ctx.locale.bind(NAMESPACE);
  const api = createApi(ctx.connection);

  ctx.slots.inject(
    'sidebar.panellist',
    () =>
      ctx.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          // After Plugins (0) and Automation tasks (10); the row is this
          // plugin's only navigation, so it belongs with the shipped entries.
          order: 20,
          locale: NAMESPACE,
          label: () => t('nav.label'),
        },
        PanelIcon,
      ),
  );

  ctx.slots.inject(
    'main',
    () =>
      ctx.slots.register(
        {
          name: 'main',
          key: PANEL_ID,
          locale: NAMESPACE,
          inject: () => ({ api }),
        },
        DocIndexPage,
      ),
  );
}

/**
 * The sidebar glyph.
 *
 * A bare `<svg>`: the row already provides the box, and an inline wrapper around
 * the icon makes it the baseline of a line box, which lifts the mark above the
 * label it sits next to.
 */
function PanelIcon({ size = 16, active }) {
  const dim = active ? 1 : 0.62;
  return h(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: { opacity: dim, display: 'block' },
    },
    // An open index: the spine of a document on the left, its sections branching
    // into nodes on the right — the two things this page is about.
    h('path', { d: 'M4 4.6h6.2a2 2 0 0 1 2 2V20a2.4 2.4 0 0 0-2-1H4z', opacity: 0.55 }),
    h('path', { d: 'M17.6 6.4h-3.2M17.6 11h-3.2', opacity: 0.55 }),
    h('circle', { cx: 19.4, cy: 6.4, r: 1.7, fill: 'currentColor', stroke: 'none' }),
    h('circle', { cx: 19.4, cy: 15.6, r: 1.7, fill: 'currentColor', stroke: 'none', opacity: 0.8 }),
    h('path', { d: 'M19.4 8.1v5.8' }),
  );
}

/** The registered panel body: styles, boundary, page. */
function DocIndexPage({ api, t }) {
  return h(
    Boundary,
    null,
    // Rendered inside the page rather than appended to <head>, so unmounting the
    // panel takes the sheet with it. Every selector is `di-`prefixed, so there is
    // nothing to collide with in the first place.
    h('style', null, CSS),
    h(Panel, { api, t }),
  );
}
