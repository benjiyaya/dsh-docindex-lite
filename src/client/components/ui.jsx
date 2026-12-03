/**
 * The page's own controls.
 *
 * Deliberately not the shell's internal primitive package: those components change
 * without notice and a crash inside one blanks the whole slot entry. These are
 * small, styled entirely with theme tokens, and belong to this page.
 */
import { createElement as h } from 'react';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 1 0-2.34 6.66M20 5v6h-6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM21 21l-4.35-4.35',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  target: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M9 6l6 6-6 6',
  graph: 'M5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.4 6.2 10 17.4M17.6 6.2 14 17.4M7 5h10',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  play: 'M8 5l11 7-11 7z',
  info: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 11v5M12 8h.01',
  alert: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  upload: 'M12 16V4M8 8l4-4 4 4M4 20h16',
  database: 'M12 8c4.42 0 8-1.12 8-2.5S16.42 3 12 3 4 4.12 4 5.5 7.58 8 12 8zM4 5.5v13C4 20 7.58 21 12 21s8-1 8-2.5v-13M4 12c0 1.5 3.58 2.5 8 2.5s8-1 8-2.5',
  layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 16.5l9 5 9-5',
};

/** One stroked glyph from `PATHS`, sized and labelled for the accessible name. */
export function Icon({ name, size = 15, strokeWidth = 1.6, title }) {
  const d = PATHS[name];
  if (d === undefined) return null;
  return h(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': title ? undefined : true,
      role: title ? 'img' : undefined,
      focusable: 'false',
    },
    title ? h('title', null, title) : null,
    h('path', { d }),
  );
}

export function Button({ kind, size, icon, children, onClick, disabled, title, active, type = 'button', ariaLabel }) {
  return h(
    'button',
    {
      className: 'di-btn',
      'data-kind': kind,
      'data-size': size,
      'data-on': active ? 'true' : undefined,
      disabled,
      onClick,
      title,
      'aria-label': ariaLabel,
      type,
    },
    icon ? h(Icon, { name: icon, size: size === 'sm' ? 13 : 14 }) : null,
    children,
  );
}

export function IconButton({ icon, label, onClick, tone, disabled }) {
  return h(
    'button',
    {
      className: 'di-icon-btn',
      'data-tone': tone,
      title: label,
      'aria-label': label,
      onClick,
      disabled,
      type: 'button',
    },
    h(Icon, { name: icon, size: 14 }),
  );
}

/** Colour-coded kind label. The tone key matches the CSS chip rules. */
export function TypeChip({ type }) {
  return h('span', { className: 'di-chip', 'data-tone': type || 'other' }, type || '—');
}

export function StatusDot({ status }) {
  return h('span', { className: 'di-dot', 'data-status': status, 'aria-hidden': 'true' });
}

export function Field({ icon, children, kind }) {
  return h('label', { className: 'di-field', 'data-icon': icon }, icon ? h(Icon, { name: icon, size: 13 }) : null, children);
}

export function Toggle({ checked, onChange, label }) {
  return h(
    'label',
    { className: 'di-switch' },
    h('input', {
      type: 'checkbox',
      checked: !!checked,
      onChange: (event) => onChange(event.target.checked),
    }),
    label,
  );
}

/**
 * A themed native select.
 *
 * Deliberately the real `<select>` rather than a div-and-menu imitation: the
 * option list is what a keyboard, a screen reader, and a touch picker already
 * know how to drive, and none of them need a component that has to be
 * re-implemented per platform. What it does need is an opaque fill — see the
 * stylesheet note on why a translucent one turns the open list into ghosted
 * text — plus a caret that follows the theme, which is why the arrow is a
 * sibling element instead of a background image.
 *
 * @param {object} props
 * @param {string} props.value - selected option value.
 * @param {(value: string) => void} props.onChange
 * @param {Array<{value: string, label: string}>} props.options
 * @param {string} [props.label] - visible caption, and the accessible name.
 * @param {boolean} [props.block] - fill the row, for a control alone in it.
 * @param {'sm'} [props.size]
 */
export function Select({ value, onChange, options, label, block, size, title, disabled }) {
  const select = h(
    'span',
    { className: 'di-select-wrap' },
    h(
      'select',
      {
        className: 'di-select',
        'data-size': size,
        value,
        disabled,
        title: title ?? label,
        'aria-label': label,
        onChange: (event) => onChange(event.target.value),
      },
      options.map((option) => h('option', { key: option.value, value: option.value }, option.label)),
    ),
    h(
      'svg',
      { className: 'di-select-caret', viewBox: '0 0 12 12', 'aria-hidden': 'true', focusable: 'false' },
      h('path', {
        d: 'M2.5 4.5 6 8l3.5-3.5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: '1.5',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
    ),
  );

  if (block) {
    return h(
      'div',
      { className: 'di-select-block' },
      label ? h('div', { className: 'di-select-caption' }, label) : null,
      select,
    );
  }
  return h(
    'label',
    { className: 'di-select-field' },
    label ? h('span', { className: 'di-select-caption' }, label) : null,
    select,
  );
}


export function Slider({ label, value, min, max, step = 1, onChange, hint, format }) {
  return h(
    'div',
    { className: 'di-ctl', title: hint },
    h('span', null, label),
    h(
      'span',
      { style: { display: 'inline-flex', alignItems: 'center', gap: 7 } },
      h('b', { className: 'di-num' }, format ? format(value) : value),
      h('input', {
        type: 'range',
        min,
        max,
        step,
        value,
        onChange: (event) => onChange(Number(event.target.value)),
      }),
    ),
  );
}

export function Empty({ title, body, action }) {
  return h(
    'div',
    { className: 'di-center' },
    h(
      'div',
      null,
      h('div', { style: { color: 'var(--di-ink-4)', marginBottom: 12 } }, h(Icon, { name: 'database', size: 30, strokeWidth: 1.2 })),
      h('p', { className: 'di-empty-title' }, title),
      body ? h('p', { className: 'di-empty-body' }, body) : null,
      action ? h('div', { style: { marginTop: 16 } }, action) : null,
    ),
  );
}

export function Skeleton({ rows = 6 }) {
  return h(
    'div',
    { style: { padding: '18px 20px', display: 'grid', gap: 11 } },
    Array.from({ length: rows }, (_, index) =>
      h('div', {
        key: index,
        className: 'di-skeleton',
        style: { width: `${62 + ((index * 37) % 34)}%` },
      }),
    ),
  );
}

export function ErrorBar({ title, message, action }) {
  return h(
    'div',
    { className: 'di-error', role: 'alert' },
    h('b', null, title),
    message,
    action ? h('div', { style: { marginTop: 9 } }, action) : null,
  );
}
