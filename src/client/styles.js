/**
 * The page's stylesheet.
 *
 * Every colour, radius, and shadow is a `--dsw-*` theme token with a literal
 * fallback, because the shell applies light and dark by rewriting those variables
 * on the root element — there is no `[data-theme]` selector to hang a rule on, and
 * a hard-coded hex would be wrong in one of the two schemes. Type is inherited the
 * same way, so the page reads as part of the app rather than beside it.
 *
 * Class names are prefixed `di-` and the whole sheet renders inside the page
 * component, so unmounting the panel takes the styles with it.
 */

export const CSS = String.raw`
.di-root {
  --di-mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace;
  --di-line: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  --di-line-soft: var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.1));
  --di-surface: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
  --di-surface-2: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07));
  --di-surface-3: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.12));
  --di-ink: var(--dsw-alias-label-primary, #e8e8ea);
  --di-ink-2: var(--dsw-alias-label-secondary, rgba(232, 232, 234, 0.66));
  --di-ink-3: var(--dsw-alias-label-tertiary, rgba(232, 232, 234, 0.45));
  --di-ink-4: var(--dsw-alias-label-dimmed, rgba(232, 232, 234, 0.3));
  --di-accent: var(--dsw-alias-brand-primary, #4d7cff);
  --di-ok: var(--dsw-alias-state-success-primary, #35c07f);
  --di-warn: var(--dsw-alias-state-warn-primary, #e8a33d);
  --di-err: var(--dsw-alias-state-error-primary, #e5484d);
  --di-idle: var(--dsw-alias-state-idle-primary, rgba(232, 232, 234, 0.35));
  --di-business: var(--dsw-alias-state-business-primary, #4c9ffb);
  --di-radius: var(--dsw-radius-md, 8px);

  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--di-ink);
  background: var(--dsw-alias-bg-base, transparent);
  font-family: var(--dsw-font-family, inherit);
  font-size: 14px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

.di-root * { box-sizing: border-box; }
.di-root button { font: inherit; color: inherit; }
.di-num { font-variant-numeric: tabular-nums; }
.di-mono { font-family: var(--di-mono); }

/* ── Header ─────────────────────────────────────────────────────────── */
.di-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 20px 12px;
  border-bottom: 1px solid var(--di-line);
  flex: none;
}
.di-mark {
  width: 30px; height: 30px; flex: none;
  display: grid; place-items: center;
  border-radius: var(--di-radius);
  background: var(--di-surface-2);
  border: 1px solid var(--di-line);
  color: var(--di-accent);
}
.di-title { margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em; }
.di-sub {
  margin: 1px 0 0; font-size: 11.5px; color: var(--di-ink-3);
  display: flex; align-items: center; gap: 8px; min-width: 0;
}
.di-sub code {
  font-family: var(--di-mono); font-size: 11px; color: var(--di-ink-3);
  max-width: 46ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.di-head-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }

/* ── Buttons, chips, fields ─────────────────────────────────────────── */
.di-btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 28px; padding: 0 11px;
  border-radius: var(--di-radius);
  border: 1px solid var(--di-line);
  background: var(--di-surface);
  color: var(--di-ink);
  font-size: 12.5px; font-weight: 500;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 120ms ease;
  white-space: nowrap;
}
.di-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--di-surface-2)); }
.di-btn:active:not(:disabled) { transform: translateY(0.5px); }
.di-btn:disabled { opacity: 0.45; cursor: default; }
.di-btn[data-kind="primary"] {
  background: var(--dsw-alias-button-primary-fill, var(--di-accent));
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.di-btn[data-kind="primary"]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--di-accent)); }
.di-btn[data-kind="ghost"] { background: transparent; border-color: transparent; color: var(--di-ink-2); }
.di-btn[data-kind="ghost"]:hover:not(:disabled) { color: var(--di-ink); background: var(--di-surface-2); }
.di-btn[data-kind="danger"]:hover:not(:disabled) {
  color: var(--di-err);
  background: var(--dsw-alias-interactive-bg-hover-danger, rgba(229, 72, 77, 0.12));
}
.di-btn[data-size="sm"] { height: 24px; padding: 0 8px; font-size: 11.5px; }
.di-btn[data-on="true"] {
  border-color: var(--dsw-alias-button-ghost-active-border, var(--di-accent));
  background: var(--dsw-alias-button-ghost-active-fill, rgba(77, 124, 255, 0.14));
  color: var(--di-ink);
}

.di-field {
  display: inline-flex; align-items: center; gap: 6px;
  height: 28px; padding: 0 9px;
  border-radius: var(--di-radius);
  border: 1px solid var(--di-line);
  background: var(--dsw-alias-bg-layer-1, transparent);
  min-width: 0;
}
.di-field:focus-within { border-color: var(--dsw-alias-border-l3, var(--di-accent)); }
.di-field input {
  border: 0; outline: 0; background: transparent; color: var(--di-ink);
  font: inherit; font-size: 12.5px; min-width: 0; width: 100%;
}
.di-field input::placeholder { color: var(--di-ink-4); }
.di-field[data-icon="search"] svg { color: var(--di-ink-4); flex: none; }

.di-chip {
  display: inline-flex; align-items: center; gap: 5px;
  height: 19px; padding: 0 7px; border-radius: 999px;
  font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em;
  text-transform: uppercase;
  background: var(--di-surface-2); color: var(--di-ink-2);
  border: 1px solid var(--di-line-soft);
  white-space: nowrap;
}
.di-chip[data-tone="pdf"] { color: var(--di-err); }
.di-chip[data-tone="md"], .di-chip[data-tone="txt"] { color: var(--di-accent); }
.di-chip[data-tone="docx"] { color: var(--di-business); }
/* A near-copy is a warning about the base, not about the row, so it borrows the
   warn state colour rather than inventing a palette of its own. */
.di-chip[data-tone="dup"] { color: var(--di-warn); gap: 4px; }
.di-btn-mini {
  height: 18px; padding: 0 6px; font-size: 10.5px; border: 0; background: transparent;
  color: var(--di-ink-4); text-decoration: underline dotted; cursor: pointer;
  max-width: 26ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.di-btn-mini:hover { color: var(--di-accent); }

.di-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--di-idle); }
.di-dot[data-status="indexed"] { background: var(--di-ok); }
.di-dot[data-status="indexing"] { background: var(--di-warn); animation: di-pulse 1.3s ease-in-out infinite; }
.di-dot[data-status="error"] { background: var(--di-err); }
@keyframes di-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.28; } }

.di-switch { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--di-ink-2); cursor: pointer; user-select: none; }
/*
 * The thumb is painted with background-image, not a pseudo-element.
 *
 * An <input> is a replaced element, and a pseudo-element on one is not
 * guaranteed to render — the earlier version drew a track with no thumb, which
 * reads as an empty pill rather than a control that is simply off. A radial
 * gradient sized to the thumb and slid by background-position is drawn by every
 * engine that draws the element at all, and it animates on the same property.
 */
.di-switch input {
  appearance: none; -webkit-appearance: none;
  width: 28px; height: 16px; flex: none; margin: 0;
  border-radius: 999px; cursor: pointer;
  background-color: var(--di-surface-3);
  background-image: radial-gradient(circle closest-side, var(--dsw-alias-switch-thumb, #f2f2f5) 98%, transparent);
  background-size: 12px 12px;
  background-repeat: no-repeat;
  background-position: 2px 2px;
  transition: background-position 140ms ease, background-color 140ms ease;
}
.di-switch input:checked { background-color: var(--di-accent); background-position: 14px 2px; }
.di-switch input:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, rgba(90, 130, 255, 0.55)); outline-offset: 1px; }

/* ── Select ─────────────────────────────────────────────────────────── */
/*
 * A native option list is painted by the browser with the element's own
 * background, and it does not composite over the page behind it. Reusing the
 * button class here — whose fill is a translucent layer token — therefore
 * rendered the open list as ghosted text over nothing. The control gets an
 * opaque base surface instead, and option repeats it for the engines that ask.
 */
.di-select-field { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.di-select-caption {
  font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
  color: var(--di-ink-3);
}
.di-select-wrap { position: relative; display: inline-flex; min-width: 0; max-width: 100%; }
.di-select {
  appearance: none; -webkit-appearance: none;
  display: block; width: 100%;
  height: 28px; padding: 0 28px 0 10px;
  border: 1px solid var(--di-line); border-radius: var(--di-radius);
  background-color: var(--dsw-alias-bg-base, #17171d);
  color: var(--di-ink);
  font: inherit; font-size: 12.5px;
  cursor: pointer;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transition: border-color 120ms ease, background-color 120ms ease;
}
.di-select option, .di-select optgroup {
  background-color: var(--dsw-alias-bg-base, #17171d);
  color: var(--di-ink);
}
.di-select:hover:not(:disabled) { border-color: var(--dsw-alias-border-l3, var(--di-accent)); }
.di-select:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-border-l3, var(--di-accent));
  box-shadow: 0 0 0 var(--dsw-focus-ring-width, 2px) var(--dsw-focus-ring-color, rgba(90, 130, 255, 0.5));
}
.di-select:disabled { opacity: 0.45; cursor: default; }
.di-select[data-size="sm"] { height: 24px; padding-right: 24px; font-size: 11.5px; }
/* The caret is a real element so it inherits the text colour; a data-URI
   background could not follow the theme. */
.di-select-caret {
  position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
  width: 11px; height: 11px; pointer-events: none; color: var(--di-ink-3);
}
.di-select-wrap:hover .di-select-caret { color: var(--di-ink); }
.di-select-block { display: block; width: 100%; min-width: 0; }
.di-select-block .di-select-caption { margin-bottom: 4px; }
/* An inline-flex wrapper sizes to its content, and a child's width:100% against a
   shrink-to-fit parent is circular — so the block variant has to make the wrapper
   a flex item that actually claims the row. */
.di-select-block .di-select-wrap { display: flex; width: 100%; }

/* ── Stat strip ─────────────────────────────────────────────────────── */
.di-stats {
  display: flex; align-items: stretch; gap: 0;
  padding: 0 20px; border-bottom: 1px solid var(--di-line);
  flex: none; overflow-x: auto; scrollbar-width: thin;
}
.di-stat {
  display: flex; flex-direction: column; gap: 1px;
  padding: 11px 20px 11px 0; margin-right: 20px;
  border-right: 1px solid var(--di-line-soft);
  min-width: max-content;
}
.di-stat:last-child { border-right: 0; margin-right: 0; }
.di-stat b { font-size: 19px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; }
.di-stat span { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--di-ink-3); }
.di-stat i { font-style: normal; font-size: 11px; color: var(--di-ink-4); }
.di-stat[data-tone="ok"] b { color: var(--di-ok); }
.di-stat[data-tone="warn"] b { color: var(--di-warn); }
.di-stat[data-tone="err"] b { color: var(--di-err); }

/* ── Tabs ───────────────────────────────────────────────────────────── */
.di-tabs { display: flex; align-items: center; gap: 2px; padding: 0 20px; border-bottom: 1px solid var(--di-line); flex: none; }
.di-tab {
  position: relative; height: 38px; padding: 0 12px; border: 0; background: transparent;
  color: var(--di-ink-3); font-size: 13px; font-weight: 500; cursor: pointer;
  display: inline-flex; align-items: center; gap: 7px;
}
.di-tab:hover { color: var(--di-ink); }
.di-tab[aria-selected="true"] { color: var(--di-ink); }
.di-tab[aria-selected="true"]::after {
  content: ""; position: absolute; left: 10px; right: 10px; bottom: -1px; height: 2px;
  background: var(--di-accent); border-radius: 2px 2px 0 0;
}
.di-tab em { font-style: normal; font-size: 11px; color: var(--di-ink-4); }
.di-tabs-right { margin-left: auto; display: flex; align-items: center; gap: 10px; }

/* ── Bodies ─────────────────────────────────────────────────────────── */
.di-body { flex: 1; min-height: 0; display: flex; overflow: hidden; }
.di-scroll { flex: 1; min-width: 0; overflow: auto; scrollbar-width: thin; }
.di-toolbar {
  display: flex; align-items: center; gap: 8px; padding: 10px 20px;
  border-bottom: 1px solid var(--di-line-soft); flex: none; flex-wrap: wrap;
}
.di-toolbar .di-field { flex: 0 1 300px; }
.di-spacer { flex: 1; }

/* ── Table ──────────────────────────────────────────────────────────── */
.di-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
.di-table thead th {
  position: sticky; top: 0; z-index: 2;
  text-align: left; font-size: 10.5px; font-weight: 600; letter-spacing: 0.05em;
  text-transform: uppercase; color: var(--di-ink-3);
  padding: 8px 12px; white-space: nowrap;
  background: var(--dsw-alias-bg-base, #101014);
  border-bottom: 1px solid var(--di-line);
}
.di-table th[data-align="right"], .di-table td[data-align="right"] { text-align: right; }
.di-table tbody td {
  padding: 7px 12px; border-bottom: 1px solid var(--di-line-soft);
  vertical-align: middle; color: var(--di-ink-2);
}
.di-table tbody tr { cursor: default; }
.di-table tbody tr:hover td { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.06)); }
.di-table tbody tr[data-selected="true"] td { background: var(--di-surface-2); }
.di-table tbody tr[data-status="error"] .di-name { color: var(--di-ink-2); }
.di-cell-name { display: flex; align-items: center; gap: 9px; min-width: 0; }
.di-name {
  color: var(--di-ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; max-width: 42ch; cursor: pointer;
}
.di-name:hover { color: var(--di-accent); }
.di-desc {
  font-size: 11.5px; color: var(--di-ink-4); overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; max-width: 52ch; margin-top: 1px;
}
.di-status { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; font-size: 12px; }
.di-bar {
  display: flex; height: 4px; width: 74px; border-radius: 2px; overflow: hidden;
  background: var(--di-surface-3); margin-top: 4px;
}
.di-bar i { display: block; height: 100%; }
.di-bar i:nth-child(1) { background: var(--di-accent); }
.di-bar i:nth-child(2) { background: var(--di-business); opacity: 0.7; }
.di-bar i:nth-child(3) { background: var(--di-ok); opacity: 0.7; }
.di-bar i:nth-child(4) { background: var(--di-warn); opacity: 0.8; }
.di-row-actions { display: inline-flex; gap: 4px; opacity: 0; transition: opacity 120ms ease; }
.di-table tbody tr:hover .di-row-actions, .di-table tbody tr[data-selected="true"] .di-row-actions { opacity: 1; }
.di-icon-btn {
  width: 24px; height: 24px; display: grid; place-items: center;
  border-radius: 6px; border: 1px solid transparent; background: transparent;
  color: var(--di-ink-3); cursor: pointer; padding: 0;
}
.di-icon-btn:hover { background: var(--di-surface-3); color: var(--di-ink); }
.di-icon-btn[data-tone="danger"]:hover { color: var(--di-err); }
.di-missing { font-size: 10.5px; color: var(--di-warn); }

/* ── Drop overlay ───────────────────────────────────────────────────── */
.di-drop {
  position: absolute; inset: 0; z-index: 20; display: grid; place-items: center;
  background: color-mix(in srgb, var(--di-accent) 10%, transparent);
  border: 2px dashed var(--di-accent); border-radius: var(--di-radius);
  pointer-events: none; font-size: 15px; font-weight: 600; color: var(--di-ink);
}

/* ── Activity queue ─────────────────────────────────────────────────── */
.di-queue {
  flex: none; border-top: 1px solid var(--di-line); background: var(--di-surface);
  padding: 8px 20px 10px; display: flex; flex-direction: column; gap: 5px;
  max-height: 30vh; overflow: auto;
}
.di-queue h4 { margin: 0 0 2px; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--di-ink-3); font-weight: 600; }
.di-queue-row { display: flex; align-items: center; gap: 9px; font-size: 12px; color: var(--di-ink-2); min-width: 0; }
.di-queue-row .di-name { max-width: 48ch; font-weight: 400; }
.di-queue-row time { margin-left: auto; font-size: 11px; color: var(--di-ink-4); }

/* ── Detail drawer ──────────────────────────────────────────────────── */
.di-drawer {
  flex: none; width: 380px; max-width: 42vw; border-left: 1px solid var(--di-line);
  background: var(--di-surface); display: flex; flex-direction: column; min-height: 0;
}
.di-drawer-head { display: flex; align-items: flex-start; gap: 10px; padding: 14px 16px 10px; border-bottom: 1px solid var(--di-line-soft); }
.di-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 12px 16px 20px; scrollbar-width: thin; }
.di-section-title {
  font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
  color: var(--di-ink-3); margin: 16px 0 7px; display: flex; align-items: center; gap: 8px;
}
.di-section-title:first-child { margin-top: 0; }
.di-kv { display: grid; grid-template-columns: 96px 1fr; gap: 3px 10px; font-size: 12px; }
.di-kv dt { color: var(--di-ink-4); }
.di-kv dd { margin: 0; color: var(--di-ink-2); word-break: break-word; }
.di-outline { list-style: none; margin: 0; padding: 0; font-size: 12px; }
.di-outline li { margin: 0; }
.di-outline-row {
  display: flex; align-items: baseline; gap: 7px; padding: 3px 6px; border-radius: 5px;
  color: var(--di-ink-2); cursor: default;
}
.di-outline-row:hover { background: var(--di-surface-2); color: var(--di-ink); }
.di-outline-row b { font-weight: 500; color: var(--di-ink); flex: none; max-width: 24ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.di-outline-row span { font-size: 11px; color: var(--di-ink-4); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* ── Graph ──────────────────────────────────────────────────────────── */
.di-graph { position: relative; flex: 1; min-width: 0; overflow: hidden; background: var(--dsw-alias-bg-base, #0b0b0f); }
.di-graph canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.di-graph[data-dragging="true"] canvas { cursor: grabbing; }
.di-float {
  position: absolute; z-index: 3;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #17171c) 88%, transparent);
  border: 1px solid var(--di-line);
  border-radius: var(--di-radius);
  box-shadow: var(--dsw-elevation-panel, 0 8px 28px rgba(0,0,0,0.32));
  backdrop-filter: blur(10px);
}
.di-float[data-at="controls"] { top: 14px; left: 14px; padding: 11px 13px 12px; width: 232px; display: flex; flex-direction: column; gap: 9px; }
.di-float[data-at="legend"] { left: 14px; bottom: 14px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; font-size: 11px; color: var(--di-ink-2); }
.di-float[data-at="inspector"] { right: 14px; bottom: 14px; width: 300px; padding: 12px 13px; max-height: 46%; overflow: auto; }
.di-float[data-at="hint"] { top: 14px; right: 14px; padding: 6px 10px; font-size: 11px; color: var(--di-ink-4); }
.di-ctl { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11.5px; color: var(--di-ink-2); }
.di-ctl input[type="range"] { width: 106px; accent-color: var(--di-accent); }
.di-ctl b { font-weight: 500; color: var(--di-ink); }
.di-legend-row { display: flex; align-items: center; gap: 8px; }
.di-legend-swatch { width: 12px; height: 12px; border-radius: 50%; flex: none; }
.di-legend-line { width: 16px; height: 0; border-top: 1.5px solid var(--di-ink-3); flex: none; }
.di-legend-line[data-kind="similar"] { border-top-style: dashed; }
.di-tip {
  position: absolute; z-index: 6; pointer-events: none; max-width: 320px;
  padding: 6px 9px; border-radius: 7px;
  background: var(--dsw-alias-tooltip-bg, rgba(20,20,26,0.95));
  color: var(--dsw-alias-tooltip-label, #eee);
  font-size: 11.5px; line-height: 1.4;
  box-shadow: var(--dsw-elevation-prominent, 0 6px 20px rgba(0,0,0,0.4));
  transform: translate(-50%, calc(-100% - 12px));
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.di-inspect-kind { font-size: 10px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--di-ink-4); }
.di-inspect-title { font-size: 13.5px; font-weight: 600; margin: 2px 0 6px; line-height: 1.35; }
.di-inspect-sum { font-size: 11.5px; color: var(--di-ink-2); line-height: 1.5; max-height: 150px; overflow: auto; }

/* ── Search ─────────────────────────────────────────────────────────── */
.di-search { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px 4px; flex: none; }
.di-search .di-field { height: 36px; font-size: 14px; }
.di-hits { display: flex; flex-direction: column; gap: 10px; padding: 14px 20px 26px; max-width: 900px; }
.di-hit { border: 1px solid var(--di-line-soft); border-radius: var(--di-radius); background: var(--di-surface); overflow: hidden; }
.di-hit-head { display: flex; align-items: baseline; gap: 8px; padding: 9px 12px; border-bottom: 1px solid var(--di-line-soft); flex-wrap: wrap; }
.di-hit-head b { font-size: 12.5px; font-weight: 600; color: var(--di-ink); }
.di-hit-crumbs { font-size: 11.5px; color: var(--di-ink-4); }
.di-hit-body { padding: 11px 13px; font-size: 12.5px; color: var(--di-ink-2); white-space: pre-wrap; line-height: 1.6; max-height: 340px; overflow: auto; }
.di-hit-foot { display: flex; gap: 10px; padding: 0 13px 10px; font-size: 10.5px; color: var(--di-ink-4); }

/* ── Shared states ──────────────────────────────────────────────────── */
.di-center { display: grid; place-items: center; height: 100%; padding: 40px; text-align: center; }
.di-empty-title { font-size: 15px; font-weight: 600; margin: 0 0 6px; }
.di-empty-body { font-size: 12.5px; color: var(--di-ink-3); max-width: 48ch; margin: 0 auto; }
.di-error { margin: 16px 20px; padding: 12px 14px; border-radius: var(--di-radius); border: 1px solid color-mix(in srgb, var(--di-err) 40%, transparent); background: color-mix(in srgb, var(--di-err) 8%, transparent); font-size: 12.5px; color: var(--di-ink-2); }
.di-error b { display: block; color: var(--di-err); margin-bottom: 3px; font-size: 12.5px; }
.di-note { font-size: 11.5px; color: var(--di-ink-4); }
/* The same shape as .di-error in the warn state: a refusal is not a fault, and
   a red box would say otherwise. */
.di-notice {
  margin: 12px 20px 0; padding: 11px 14px; border-radius: var(--di-radius);
  border: 1px solid color-mix(in srgb, var(--di-warn) 45%, transparent);
  background: color-mix(in srgb, var(--di-warn) 9%, transparent);
  font-size: 12.5px; color: var(--di-ink-2);
}
.di-notice b { display: block; color: var(--di-warn); margin-bottom: 3px; font-size: 12.5px; }
.di-skeleton { height: 10px; border-radius: 5px; background: linear-gradient(90deg, var(--di-surface-2), var(--di-surface-3), var(--di-surface-2)); background-size: 200% 100%; animation: di-shimmer 1.2s linear infinite; }
@keyframes di-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.di-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@media (prefers-reduced-motion: reduce) {
  .di-dot[data-status="indexing"] { animation: none; }
  .di-skeleton { animation: none; }
  .di-root * { transition-duration: 1ms !important; }
}
@media (max-width: 900px) {
  .di-drawer { position: absolute; right: 0; top: 0; bottom: 0; z-index: 12; width: min(380px, 92vw); max-width: none; box-shadow: var(--dsw-elevation-prominent, 0 0 40px rgba(0,0,0,.4)); }
  .di-float[data-at="inspector"] { display: none; }
}
`;
