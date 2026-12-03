/* dsh-docindex-lite client bundle */
window.__ModuleLoader__.load({id:"dsh-docindex-lite",factory:(require)=>{var module={exports:{}};
"use strict";var we=Object.defineProperty;var Ye=Object.getOwnPropertyDescriptor;var je=Object.getOwnPropertyNames;var Ue=Object.prototype.hasOwnProperty;var We=(t,e)=>{for(var i in e)we(t,i,{get:e[i],enumerable:!0})},Ve=(t,e,i,a)=>{if(e&&typeof e=="object"||typeof e=="function")for(let n of je(e))!Ue.call(t,n)&&n!==i&&we(t,n,{get:()=>e[n],enumerable:!(a=Ye(e,n))||a.enumerable});return t};var Ke=t=>Ve(we({},"__esModule",{value:!0}),t);var kt={};We(kt,{PANEL_ID:()=>ze,apply:()=>xt,inject:()=>yt,name:()=>bt});module.exports=Ke(kt);var ee=require("react");var Xe="/api",Je="docindex-lite";function Ce(t){return async function(i,a={},n){if(!t?.rpc?.call)throw Se(new Error("DocIndex: this page has no Host connection."),"transport/unavailable");let s=await t.rpc.call(Xe,Je,{method:i,payload:a},n);if(s?.ok===!0)return s.value;let m=s?.error?.message||`DocIndex "${i}" failed.`;throw Se(new Error(m),s?.error?.code||"docindex/internal")}}function Se(t,e){return t.code=e,t}function Te(t){let i="";for(let a=0;a<t.length;a+=32768)i+=String.fromCharCode.apply(null,t.subarray(a,a+32768));return btoa(i)}var De=String.raw`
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
`;var pe="docindex",Ae={panel:"DocIndex","nav.label":"Knowledge base","tabs.documents":"Documents","tabs.graph":"Knowledge graph","tabs.search":"Test retrieval","toolbar.refresh":"Refresh","toolbar.refreshing":"Refreshing…","toolbar.addFiles":"Add files","toolbar.addFilesHint":"PDF, Markdown, text or DOCX","toolbar.addByPath":"Index a path on this machine","toolbar.pathPlaceholder":"/absolute/path/to/file.pdf","toolbar.pathAdd":"Index","toolbar.autoref":"Live","toolbar.autorefHint":"Polls every 4s while this page is open","stats.documents":"Documents","stats.sections":"Sections","stats.footprint":"KB size","stats.source":"Source size","stats.cost":"Ingest cost","stats.updated":"Last change","stats.db":"Database","stats.namespace":"Namespace","stats.onDisk":"on disk","table.name":"Document","table.status":"Status","table.type":"Kind","table.source":"Source file","table.footprint":"Stored in KB","table.nodes":"Nodes","table.pages":"Pages","table.parser":"Parser","table.cost":"Cost","table.updated":"Updated","table.actions":"Actions","table.footprintHint":"Tree {tree} · pages {pages} · BM25 {bm25}","table.nodesHint":"{sections} sections in the tree, {bm25} cached for BM25, {depth} levels deep","table.missing":"source file missing","table.openGraph":"Show in graph","table.delete":"Delete","table.deleteConfirm":"Delete “{name}” from the knowledge base? Its tree and search entries go with it.","table.deleted":"Deleted {name}.","status.indexed":"Indexed","status.indexing":"Indexing","status.error":"Failed","status.active":"running · {elapsed}","status.queued":"waiting","filter.all":"All","filter.searchPlaceholder":"Filter by name, tag, or path…","filter.sort":"Sort","filter.sort.updated":"Recent","filter.sort.name":"Name","filter.sort.size":"Source size","filter.sort.footprint":"KB size","filter.sort.nodes":"Nodes","filter.count":"{shown} of {total}","detail.title":"Document","detail.close":"Close","detail.outline":"Outline","detail.meta":"Record","detail.noOutline":"No tree yet — this document is still indexing, or the ingest failed.","detail.description":"Description","detail.sourcePath":"Source path","detail.tags":"Tags","detail.error":"Error","detail.sections":"{count} sections","detail.reingest":"Re-index from source","empty.title":"The knowledge base is empty","empty.body":"Add documents here, or ask the agent to ingest something. Everything indexed lands in this table and in the graph.","empty.drop":"Drop files to index them","empty.filtered":"Nothing matches this filter.","queue.title":"Indexing","queue.done":"Indexed {name} · {nodes} nodes","queue.failed":"Failed {name}","queue.viaPage":"from this page","queue.viaAgent":"from the agent","graph.depth":"Depth","graph.depthHint":"How many section levels to expand","graph.max":"Max nodes","graph.sections":"Sections","graph.similar":"Similar documents","graph.rotate":"Auto-orbit","graph.labels":"Labels","graph.reset":"Reset view","graph.focus":"Focus {name}","graph.scope":"Scope","graph.all":"All documents","graph.truncated":"Showing {shown} of {total} sections. Lower the depth or focus one document.","graph.hint":"Drag to orbit · scroll to zoom · click a node","graph.selected":"Selected","graph.noneSelected":"Nothing selected","graph.openDoc":"Open document","graph.legend":"Legend","graph.legend.doc":"Document","graph.legend.section":"Section","graph.legend.containment":"Contains","graph.legend.similar":"Similar content","graph.empty":"Nothing to draw yet.","graph.counts":"{docs} docs · {sections} sections · {links} links","search.title":"Ask the knowledge base","search.placeholder":"What do these documents say about…","search.run":"Search","search.running":"Retrieving…","search.scope":"Scope","search.allDocs":"All documents","search.results":"{count} passages · {tokens} tokens","search.none":"No passages found. Try a fuller question — retrieval runs BM25 first and walks the trees when that is not decisive.","search.in":"in","search.breadcrumb":"Path","time.now":"just now","time.ago.second":"{value}s ago","time.ago.minute":"{value} min ago","time.ago.hour":"{value}h ago","time.ago.day":"{value}d ago","time.ago.week":"{value}w ago","time.ago.month":"{value}mo ago","time.in.second":"in {value}s","time.in.minute":"in {value} min","time.in.hour":"in {value}h","time.in.day":"in {value}d","time.in.week":"in {value}w","time.in.month":"in {value}mo","error.title":"The page could not read the knowledge base","error.retry":"Try again","error.noConnection":"This page has no Host connection to call. It appears when the web client is running without the connection layer; the agent tools still work.","error.noRouteHint":"The call reached no DocIndex handler. If it keeps happening, the Host has not registered /api/docindex-lite — check that enableUi is not false for dsh-docindex-lite, then reload the plugin in Settings → Plugins.","error.noModel":"Page actions need a model route. Set provider and model in the dsh-docindex-lite config, or pick a default model in Settings.","error.unsupported":"That file type has no DocIndex parser.","error.tooLarge":"That file is over the upload limit. Index it by path instead.","dup.badge":"near-copy of {name} · {pct}%","dup.badgeHint":"These two documents share {pct}% of their weighted vocabulary. Search returns passages from both. Open “{name}” to compare.","dup.refusedTitle":"Already in the knowledge base","dup.refused":"{name} is {pct}% the same content as “{other}”, which is already indexed. Nothing was added.","dup.anyway":"Index it anyway","dup.similar":"Indexed, but {pct}% the same content as “{other}” — both are searchable now.","notice.emptyUpload":"Pick at least one file.","notice.uploadLimit":"Up to {mb} MB per file. Bigger files: index them by path."},Qe={panel:"DocIndex 知识库","nav.label":"知识库","tabs.documents":"文档","tabs.graph":"知识图谱","tabs.search":"检索测试","toolbar.refresh":"刷新","toolbar.refreshing":"正在刷新…","toolbar.addFiles":"添加文件","toolbar.addFilesHint":"支持 PDF、Markdown、文本、DOCX","toolbar.addByPath":"索引本机路径","toolbar.pathPlaceholder":"/绝对路径/文件.pdf","toolbar.pathAdd":"索引","toolbar.autoref":"实时","toolbar.autorefHint":"页面打开时每 4 秒轮询一次","stats.documents":"文档","stats.sections":"章节","stats.footprint":"库内占用","stats.source":"源文件大小","stats.cost":"索引成本","stats.updated":"最近变更","stats.db":"数据库","stats.namespace":"命名空间","stats.onDisk":"磁盘","table.name":"文档","table.status":"状态","table.type":"类型","table.source":"源文件","table.footprint":"库内存储","table.nodes":"节点","table.pages":"页数","table.parser":"解析器","table.cost":"成本","table.updated":"更新时间","table.actions":"操作","table.footprintHint":"结构树 {tree} · 正文 {pages} · BM25 {bm25}","table.nodesHint":"结构树 {sections} 个节点，BM25 缓存 {bm25} 个，共 {depth} 层","table.missing":"源文件已不存在","table.openGraph":"在图谱中查看","table.delete":"删除","table.deleteConfirm":"确定从知识库删除“{name}”？其结构树与检索索引都会一并删除。","table.deleted":"已删除 {name}。","status.indexed":"已索引","status.indexing":"索引中","status.error":"失败","status.active":"进行中 · {elapsed}","status.queued":"排队中","filter.all":"全部","filter.searchPlaceholder":"按名称、标签或路径筛选…","filter.sort":"排序","filter.sort.updated":"最近更新","filter.sort.name":"名称","filter.sort.size":"源文件大小","filter.sort.footprint":"库内占用","filter.sort.nodes":"节点数","filter.count":"{shown} / {total}","detail.title":"文档","detail.close":"关闭","detail.outline":"目录结构","detail.meta":"记录","detail.noOutline":"还没有结构树——该文档仍在索引，或索引失败。","detail.description":"摘要","detail.sourcePath":"源文件路径","detail.tags":"标签","detail.error":"错误","detail.sections":"{count} 个章节","detail.reingest":"从源文件重新索引","empty.title":"知识库还是空的","empty.body":"在这里添加文档，或让 agent 帮你索引。所有已索引内容都会出现在这张表和图谱里。","empty.drop":"拖入文件即可索引","empty.filtered":"没有符合条件的条目。","queue.title":"索引任务","queue.done":"已索引 {name} · {nodes} 个节点","queue.failed":"索引失败 {name}","queue.viaPage":"来自本页面","queue.viaAgent":"来自 agent","graph.depth":"层级","graph.depthHint":"展开多少层章节节点","graph.max":"节点上限","graph.sections":"章节","graph.similar":"相似文档","graph.rotate":"自动旋转","graph.labels":"标签","graph.reset":"重置视图","graph.focus":"聚焦 {name}","graph.scope":"范围","graph.all":"全部文档","graph.truncated":"共 {total} 个章节，当前显示 {shown} 个。可降低层级或只聚焦单个文档。","graph.hint":"拖动旋转 · 滚轮缩放 · 点击节点","graph.selected":"已选中","graph.noneSelected":"未选择节点","graph.openDoc":"打开文档","graph.legend":"图例","graph.legend.doc":"文档","graph.legend.section":"章节","graph.legend.containment":"包含","graph.legend.similar":"内容相似","graph.empty":"暂无可绘制的内容。","graph.counts":"{docs} 文档 · {sections} 章节 · {links} 连接","search.title":"向知识库提问","search.placeholder":"这些文档是如何说明……的？","search.run":"检索","search.running":"正在检索…","search.scope":"范围","search.allDocs":"全部文档","search.results":"{count} 段内容 · {tokens} tokens","search.none":"没有找到内容。可以试着把问题写完整——检索先走 BM25，不确定时才会遍历结构树。","search.in":"出自","search.breadcrumb":"路径","time.now":"刚刚","time.ago.second":"{value} 秒前","time.ago.minute":"{value} 分钟前","time.ago.hour":"{value} 小时前","time.ago.day":"{value} 天前","time.ago.week":"{value} 周前","time.ago.month":"{value} 个月前","time.in.second":"{value} 秒后","time.in.minute":"{value} 分钟后","time.in.hour":"{value} 小时后","time.in.day":"{value} 天后","time.in.week":"{value} 周后","time.in.month":"{value} 个月后","error.title":"无法读取知识库","error.retry":"重试","error.noConnection":"该页面没有可调用 Host 的连接层。Web 客户端缺少连接组件时会出现此提示；agent 工具仍可正常使用。","error.noRouteHint":"该请求未到达 DocIndex 处理逻辑。若持续出现，说明 Host 尚未注册 /api/docindex-lite——请确认 dsh-docindex-lite 的 enableUi 未设为 false，然后在「设置 → 插件」中重载该插件。","error.noModel":"页面操作需要模型路由。请在 dsh-docindex-lite 配置中设置 provider 与 model，或在设置里选择默认模型。","error.unsupported":"DocIndex 没有该文件类型的解析器。","error.tooLarge":"文件超过上传上限，请改用路径索引。","dup.badge":"近似于 {name} · {pct}%","dup.badgeHint":"这两个文档的加权词汇重合度为 {pct}%，检索会同时返回两者的内容。打开“{name}”可对比。","dup.refusedTitle":"知识库中已存在","dup.refused":"{name} 与已索引的“{other}”内容重合度达 {pct}%，本次未添加任何内容。","dup.anyway":"仍然索引","dup.similar":"已索引，但与“{other}”的内容重合度为 {pct}%——两者现在都可检索。","notice.emptyUpload":"请至少选择一个文件。","notice.uploadLimit":"单个文件最大 {mb} MB，更大的文件请用路径索引。"},Ie={en:Ae,zh:Qe},zt=Object.keys(Ae);var o=require("react");var p=require("react");var A=require("react"),Ze={plus:"M12 5v14M5 12h14",refresh:"M20 11a8 8 0 1 0-2.34 6.66M20 5v6h-6",folder:"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",search:"M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM21 21l-4.35-4.35",trash:"M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",target:"M12 3v3M12 18v3M3 12h3M18 12h3M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10z",close:"M6 6l12 12M18 6L6 18",chevron:"M9 6l6 6-6 6",graph:"M5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.4 6.2 10 17.4M17.6 6.2 14 17.4M7 5h10",doc:"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",play:"M8 5l11 7-11 7z",info:"M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 11v5M12 8h.01",alert:"M12 3 2 20h20zM12 10v4M12 17h.01",upload:"M12 16V4M8 8l4-4 4 4M4 20h16",database:"M12 8c4.42 0 8-1.12 8-2.5S16.42 3 12 3 4 4.12 4 5.5 7.58 8 12 8zM4 5.5v13C4 20 7.58 21 12 21s8-1 8-2.5v-13M4 12c0 1.5 3.58 2.5 8 2.5s8-1 8-2.5",layers:"M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 16.5l9 5 9-5"};function K({name:t,size:e=15,strokeWidth:i=1.6,title:a}){let n=Ze[t];return n===void 0?null:(0,A.createElement)("svg",{width:e,height:e,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:i,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":a?void 0:!0,role:a?"img":void 0,focusable:"false"},a?(0,A.createElement)("title",null,a):null,(0,A.createElement)("path",{d:n}))}function R({kind:t,size:e,icon:i,children:a,onClick:n,disabled:s,title:m,active:u,type:f="button",ariaLabel:d}){return(0,A.createElement)("button",{className:"di-btn","data-kind":t,"data-size":e,"data-on":u?"true":void 0,disabled:s,onClick:n,title:m,"aria-label":d,type:f},i?(0,A.createElement)(K,{name:i,size:e==="sm"?13:14}):null,a)}function te({icon:t,label:e,onClick:i,tone:a,disabled:n}){return(0,A.createElement)("button",{className:"di-icon-btn","data-tone":a,title:e,"aria-label":e,onClick:i,disabled:n,type:"button"},(0,A.createElement)(K,{name:t,size:14}))}function me({type:t}){return(0,A.createElement)("span",{className:"di-chip","data-tone":t||"other"},t||"—")}function ue({status:t}){return(0,A.createElement)("span",{className:"di-dot","data-status":t,"aria-hidden":"true"})}function se({icon:t,children:e,kind:i}){return(0,A.createElement)("label",{className:"di-field","data-icon":t},t?(0,A.createElement)(K,{name:t,size:13}):null,e)}function he({checked:t,onChange:e,label:i}){return(0,A.createElement)("label",{className:"di-switch"},(0,A.createElement)("input",{type:"checkbox",checked:!!t,onChange:a=>e(a.target.checked)}),i)}function oe({value:t,onChange:e,options:i,label:a,block:n,size:s,title:m,disabled:u}){let f=(0,A.createElement)("span",{className:"di-select-wrap"},(0,A.createElement)("select",{className:"di-select","data-size":s,value:t,disabled:u,title:m??a,"aria-label":a,onChange:d=>e(d.target.value)},i.map(d=>(0,A.createElement)("option",{key:d.value,value:d.value},d.label))),(0,A.createElement)("svg",{className:"di-select-caret",viewBox:"0 0 12 12","aria-hidden":"true",focusable:"false"},(0,A.createElement)("path",{d:"M2.5 4.5 6 8l3.5-3.5",fill:"none",stroke:"currentColor",strokeWidth:"1.5",strokeLinecap:"round",strokeLinejoin:"round"})));return n?(0,A.createElement)("div",{className:"di-select-block"},a?(0,A.createElement)("div",{className:"di-select-caption"},a):null,f):(0,A.createElement)("label",{className:"di-select-field"},a?(0,A.createElement)("span",{className:"di-select-caption"},a):null,f)}function ke({label:t,value:e,min:i,max:a,step:n=1,onChange:s,hint:m,format:u}){return(0,A.createElement)("div",{className:"di-ctl",title:m},(0,A.createElement)("span",null,t),(0,A.createElement)("span",{style:{display:"inline-flex",alignItems:"center",gap:7}},(0,A.createElement)("b",{className:"di-num"},u?u(e):e),(0,A.createElement)("input",{type:"range",min:i,max:a,step:n,value:e,onChange:f=>s(Number(f.target.value))})))}function le({title:t,body:e,action:i}){return(0,A.createElement)("div",{className:"di-center"},(0,A.createElement)("div",null,(0,A.createElement)("div",{style:{color:"var(--di-ink-4)",marginBottom:12}},(0,A.createElement)(K,{name:"database",size:30,strokeWidth:1.2})),(0,A.createElement)("p",{className:"di-empty-title"},t),e?(0,A.createElement)("p",{className:"di-empty-body"},e):null,i?(0,A.createElement)("div",{style:{marginTop:16}},i):null))}function q(t){let e=Number(t);if(!Number.isFinite(e)||e<0)return"—";if(e<1024)return`${e} B`;let i=["KB","MB","GB","TB"],a=e/1024,n=0;for(;a>=1024&&n<i.length-1;)a/=1024,n+=1;return`${a>=100?Math.round(a):a.toFixed(1)} ${i[n]}`}function L(t){let e=Number(t);return Number.isFinite(e)?e.toLocaleString("en-US"):"—"}function ge(t){let e=Number(t);return!Number.isFinite(e)||e<=0?"—":`$${e<.01?e.toFixed(4):e.toFixed(2)}`}var et=[[60,"second",1],[3600,"minute",60],[86400,"hour",3600],[604800,"day",86400],[2629800,"week",604800],[31557600,"month",2629800]];function re(t,e,i=Date.now()){let a=Date.parse(t);if(!Number.isFinite(a))return"—";let n=Math.round((i-a)/1e3);if(Math.abs(n)<10)return e("time.now");let s=n<0?"time.in":"time.ago",m=Math.abs(n);for(let[u,f,d]of et)if(m<u){let b=Math.max(1,Math.round(m/d));return e(`${s}.${f}`,{value:b})}return new Date(a).toLocaleDateString()}function de(t){let e=Date.parse(t);return Number.isFinite(e)?new Date(e).toLocaleString():String(t??"")}function Ne(t){let e=Math.max(0,Math.round(Number(t)||0));if(e<1e3)return`${e}ms`;let i=e/1e3;if(i<60)return`${i.toFixed(1)}s`;let a=Math.floor(i/60),n=Math.round(i%60);return`${a}m ${String(n).padStart(2,"0")}s`}var _e=["table.status","table.name","table.type","table.nodes","table.footprint","table.source","table.pages","table.parser","table.cost","table.updated","table.actions"],tt=[["updated","filter.sort.updated"],["name","filter.sort.name"],["source","filter.sort.size"],["footprint","filter.sort.footprint"],["nodes","filter.sort.nodes"]],at=["all","indexed","indexing","error"];function Pe({t,docs:e,stats:i,activity:a,loading:n,selectedId:s,onSelect:m,onShowInGraph:u,onDelete:f,onUpload:d,onIngestPath:b,busy:r}){let[c,k]=(0,p.useState)(""),[x,z]=(0,p.useState)("all"),[v,I]=(0,p.useState)("updated"),[S,B]=(0,p.useState)(!1),M=(0,p.useRef)(null),O=(0,p.useRef)(0),j=(0,p.useMemo)(()=>{let N=c.trim().toLowerCase(),P=(e||[]).filter($=>x!=="all"&&$.status!==x?!1:N.length===0?!0:$.doc_name.toLowerCase().includes(N)||($.description||"").toLowerCase().includes(N)||($.source_path||"").toLowerCase().includes(N)||($.tags||[]).some(V=>V.toLowerCase().includes(N))),H={updated:$=>$.updated_at,name:$=>$.doc_name.toLowerCase(),source:$=>$.source_bytes||0,footprint:$=>$.kb_bytes,nodes:$=>$.node_count}[v],ae=v!=="name";return[...P].sort(($,V)=>{let J=H($),Z=H(V);return J===Z?$.doc_name.localeCompare(V.doc_name):(J>Z?1:-1)*(ae?-1:1)})},[e,c,x,v]),U=(0,p.useCallback)(()=>M.current?.click(),[]),G=N=>{N.preventDefault(),O.current=0,B(!1);let P=[...N.dataTransfer?.files||[]];P.length>0&&d(P)},W=!n&&(e||[]).length===0;return(0,p.createElement)("div",{style:{position:"relative",display:"flex",flexDirection:"column",flex:1,minWidth:0},onDragEnter:N=>{N.dataTransfer?.types?.includes("Files")&&(O.current+=1,B(!0))},onDragOver:N=>N.preventDefault(),onDragLeave:()=>{O.current=Math.max(0,O.current-1),O.current===0&&B(!1)},onDrop:G},(0,p.createElement)("div",{className:"di-toolbar"},(0,p.createElement)(se,{icon:"search"},(0,p.createElement)("input",{type:"search",value:c,placeholder:t("filter.searchPlaceholder"),onChange:N=>k(N.target.value),"aria-label":t("filter.searchPlaceholder")})),...x==="all"&&c.length===0?[]:[(0,p.createElement)("button",{key:"clear",className:"di-btn","data-kind":"ghost",onClick:()=>{k(""),z("all")}},(0,p.createElement)(K,{name:"close",size:12}),t("filter.count",{shown:j.length,total:(e||[]).length}))],at.map(N=>(0,p.createElement)("button",{key:N,className:"di-btn","data-size":"sm","data-on":x===N?"true":void 0,onClick:()=>z(N)},t(N==="all"?"filter.all":`status.${N}`),N==="all"?"":L(it(x,e,N)))),(0,p.createElement)("div",{className:"di-spacer"}),(0,p.createElement)(oe,{size:"sm",label:t("filter.sort"),value:v,onChange:I,options:tt.map(([N,P])=>({value:N,label:t(P)}))}),(0,p.createElement)(R,{icon:"upload",kind:"primary",onClick:U,disabled:r,children:t("toolbar.addFiles")}),(0,p.createElement)("input",{ref:M,className:"di-visually-hidden",type:"file",multiple:!0,onChange:N=>{let P=[...N.target.files||[]];N.target.value="",P.length>0&&d(P)}})),n&&!e?(0,p.createElement)("div",{className:"di-scroll"},Array.from({length:6},(N,P)=>(0,p.createElement)("div",{key:P,className:"di-skeleton",style:{margin:"12px 20px",height:26}}))):W?(0,p.createElement)(le,{title:t("empty.title"),body:t("empty.body"),action:(0,p.createElement)(R,{icon:"upload",kind:"primary",onClick:U,children:t("toolbar.addFiles")})}):(0,p.createElement)("div",{className:"di-scroll"},(0,p.createElement)("table",{className:"di-table"},(0,p.createElement)("thead",null,(0,p.createElement)("tr",null,_e.map((N,P)=>(0,p.createElement)("th",{key:N,"data-align":P===3||P===4||P===5||P===8?"right":void 0,style:P===0?{paddingLeft:20}:P===_e.length-1?{paddingRight:20,width:92}:void 0},t(N))))),(0,p.createElement)("tbody",null,j.map(N=>(0,p.createElement)(nt,{key:N.doc_id,doc:N,t,selected:N.doc_id===s,onSelect:m,onShowInGraph:u,onDelete:f})),j.length===0?(0,p.createElement)("tr",null,(0,p.createElement)("td",{colSpan:_e.length},(0,p.createElement)("div",{className:"di-center",style:{padding:40}},t("empty.filtered")))):null)),(0,p.createElement)("div",{style:{height:28}})),S?(0,p.createElement)("div",{className:"di-drop"},t("empty.drop")):null,a&&a.length>0?(0,p.createElement)(rt,{activity:a,t}):null)}function it(t,e,i){return(e||[]).filter(a=>a.status===i).length}function nt({doc:t,t:e,selected:i,onSelect:a,onShowInGraph:n,onDelete:s}){let m=[t.tree_bytes,t.page_bytes,t.bm25_bytes],u=Math.max(1,m.reduce((f,d)=>f+d,0));return(0,p.createElement)("tr",{"data-selected":i?"true":void 0,"data-status":t.status,onDoubleClick:()=>a(t.doc_id)},(0,p.createElement)("td",{style:{paddingLeft:20,width:112}},(0,p.createElement)("span",{className:"di-status",title:t.error_message??(t.active?e("status.active",{elapsed:Ne(Date.now()-Date.parse(t.active.started_at))}):void 0)},(0,p.createElement)(ue,{status:t.status}),e(`status.${t.status}`)||t.status,t.active?(0,p.createElement)("i",{className:"di-missing",style:{fontStyle:"normal"}},"·"):null)),(0,p.createElement)("td",null,(0,p.createElement)("div",{className:"di-cell-name"},(0,p.createElement)("div",{style:{minWidth:0}},(0,p.createElement)("div",{className:"di-name",onClick:()=>a(t.doc_id),title:t.source_path||t.doc_name},t.doc_name),t.near_duplicate?(0,p.createElement)("div",{style:{display:"flex",gap:6,alignItems:"center",marginTop:2}},(0,p.createElement)("span",{className:"di-chip","data-tone":"dup",title:e("dup.badgeHint",{pct:Math.round(t.near_duplicate.similarity*100),name:t.near_duplicate.doc_name})},(0,p.createElement)(K,{name:"layers",size:10}),e("dup.badge",{name:t.near_duplicate.doc_name,pct:Math.round(t.near_duplicate.similarity*100)})),(0,p.createElement)("button",{type:"button",className:"di-btn di-btn-mini",onClick:()=>a(t.near_duplicate.doc_id)},t.near_duplicate.doc_name)):null,t.description&&t.description!==t.doc_name?(0,p.createElement)("div",{className:"di-desc"},t.description):null,t.error_message?(0,p.createElement)("div",{className:"di-missing"},t.error_message):null))),(0,p.createElement)("td",null,(0,p.createElement)(me,{type:t.type})),(0,p.createElement)("td",{"data-align":"right",title:e("table.nodesHint",{sections:L(t.node_count),bm25:L(t.bm25_rows),depth:t.tree_depth})},(0,p.createElement)("span",{className:"di-num"},L(t.node_count)),t.bm25_rows!==t.node_count?(0,p.createElement)("div",{className:"di-desc",style:{maxWidth:"none"}},`${L(t.bm25_rows)} BM25`):null),(0,p.createElement)("td",{"data-align":"right",title:e("table.footprintHint",{tree:q(t.tree_bytes),pages:q(t.page_bytes),bm25:q(t.bm25_bytes)})},(0,p.createElement)("div",{className:"di-num"},q(t.kb_bytes)),(0,p.createElement)("div",{className:"di-bar"},m.map((f,d)=>(0,p.createElement)("i",{key:d,style:{width:`${f/u*100}%`}})))),(0,p.createElement)("td",{"data-align":"right"},(0,p.createElement)("span",{className:"di-num"},t.source_bytes===null||t.source_bytes===void 0?"—":q(t.source_bytes)),t.source_path&&!t.source_exists?(0,p.createElement)("div",{className:"di-missing"},e("table.missing")):null),(0,p.createElement)("td",{"data-align":"right",className:"di-num"},t.page_count!==void 0?L(t.page_count):t.line_count!==void 0?`${L(t.line_count)} l`:"—"),(0,p.createElement)("td",{className:"di-mono",style:{fontSize:11,color:"var(--di-ink-3)"}},t.parser_used||"—"),(0,p.createElement)("td",{"data-align":"right",className:"di-num"},ge(t.ingest_cost)),(0,p.createElement)("td",{"data-align":"right",style:{whiteSpace:"nowrap"},title:de(t.updated_at)},(0,p.createElement)("span",{className:"di-num"},re(t.updated_at,e))),(0,p.createElement)("td",{style:{paddingRight:20}},(0,p.createElement)("span",{className:"di-row-actions"},(0,p.createElement)(te,{icon:"graph",label:e("table.openGraph"),onClick:()=>n(t.doc_id)}),(0,p.createElement)(te,{icon:"trash",tone:"danger",label:e("table.delete"),onClick:()=>{window.confirm(e("table.deleteConfirm",{name:t.doc_name}))&&s(t.doc_id)}}))))}function rt({activity:t,t:e}){let i=t.slice(0,6);return(0,p.createElement)("div",{className:"di-queue"},(0,p.createElement)("h4",null,e("queue.title")),i.map(a=>(0,p.createElement)("div",{key:a.id,className:"di-queue-row"},(0,p.createElement)(ue,{status:a.state==="running"?"indexing":a.state==="done"?"indexed":"error"}),(0,p.createElement)("span",{className:"di-name",title:a.path},a.state==="running"?`${a.path.split(/[\\/]/u).pop()} · ${e("status.active",{elapsed:Ne(Date.now()-Date.parse(a.started_at))})}`:a.state==="done"?e("queue.done",{name:(a.path||"").split(/[\\/]/u).pop(),nodes:L(a.node_count||0)}):`${e("queue.failed")} ${(a.path||"").split(/[\\/]/u).pop()}`),a.error_message?(0,p.createElement)("span",{className:"di-missing"},a.error_message):null,(0,p.createElement)("span",{className:"di-note"},a.via==="agent"?e("queue.viaAgent"):e("queue.viaPage")),(0,p.createElement)("time",{dateTime:a.started_at},re(a.finished_at||a.started_at,e)))))}var h=require("react");var be=class{constructor(e,i){this.nodes=e,this.index=new Map,e.forEach((n,s)=>this.index.set(n.id,s));let a=e.length;this.x=new Float32Array(a),this.y=new Float32Array(a),this.z=new Float32Array(a),this.vx=new Float32Array(a),this.vy=new Float32Array(a),this.vz=new Float32Array(a),this.mass=new Float32Array(a),this.radius=new Float32Array(a),this.alpha=1,this.sx=new Float32Array(a),this.sy=new Float32Array(a),this.sz=new Float32Array(a),this.ss=new Float32Array(a),this.order=new Int32Array(a),this.links=i.map(n=>({a:this.index.get(n.source),b:this.index.get(n.target),kind:n.kind,weight:n.weight})).filter(n=>n.a!==void 0&&n.b!==void 0),this.rest={containment:34,similar:190},this.seed()}seed(){let e=this.nodes.filter(s=>s.kind==="doc"),i=new Map,a=Math.PI*(3-Math.sqrt(5)),n=130+e.length*9;e.forEach((s,m)=>{let u=e.length===1?0:1-m/(e.length-1)*2,f=Math.sqrt(Math.max(0,1-u*u)),d=a*m,b=this.index.get(s.id);this.x[b]=Math.cos(d)*f*n,this.y[b]=u*n,this.z[b]=Math.sin(d)*f*n,i.set(s.id,[this.x[b],this.y[b],this.z[b]])});for(let s of this.nodes){let m=this.index.get(s.id);this.mass[m]=s.kind==="doc"?7:1,this.radius[m]=s.kind==="doc"?7.5+Math.min(9,Math.log10(1+(s.node_count||1))*4):1.9+Math.min(3.4,(s.weight||1)*.5);let u=i.get(s.doc_id)||[0,0,0];if(s.kind==="doc")continue;let f=m*2.399963%(Math.PI*2),d=30+(s.depth||1)*34;this.x[m]=u[0]+Math.cos(f)*d,this.y[m]=u[1]+(m*7919%61/61-.5)*d*1.4,this.z[m]=u[2]+Math.sin(f)*d}}get settled(){return this.alpha<.006}tick(){if(this.settled)return!1;let{x:e,y:i,z:a,vx:n,vy:s,vz:m,mass:u,nodes:f}=this,d=f.length,b=this.alpha;for(let r=0;r<d;r+=1)for(let c=r+1;c<d;c+=1){let k=e[c]-e[r],x=i[c]-i[r],z=a[c]-a[r],v=k*k+x*x+z*z;if(v>62500)continue;v<.02&&(k=(r*13-c*7)%11*.05,x=(r*5+c*3)%9*.05,z=(r+c*11)%7*.05,v=.02);let I=1/Math.sqrt(v),S=2600*b/v,B=k*I*S,M=x*I*S,O=z*I*S;n[r]-=B/u[r],s[r]-=M/u[r],m[r]-=O/u[r],n[c]+=B/u[c],s[c]+=M/u[c],m[c]+=O/u[c]}for(let r of this.links){let{a:c,b:k,kind:x}=r,z=this.rest[x]??40,v=e[k]-e[c],I=i[k]-i[c],S=a[k]-a[c],B=Math.sqrt(v*v+I*I+S*S)||.001,M=.055*(B-z)*b*(x==="similar"?r.weight:1),O=v/B*M,j=I/B*M,U=S/B*M;n[c]+=O/u[c],s[c]+=j/u[c],m[c]+=U/u[c],n[k]-=O/u[k],s[k]-=j/u[k],m[k]-=U/u[k]}for(let r=0;r<d;r+=1){let c=f[r];if(c.kind!=="section"||c.parent===void 0)continue;let k=this.index.get(c.parent);if(k===void 0)continue;let x=26+(c.depth||1)*26,z=e[r]-e[k],v=i[r]-i[k],I=a[r]-a[k],S=Math.sqrt(z*z+v*v+I*I)||.001,B=(x-S)*.02*b;n[r]+=z/S*B,s[r]+=v/S*B,m[r]+=I/S*B}for(let r=0;r<d;r+=1)n[r]-=e[r]*.0016*b*u[r],s[r]-=i[r]*.0016*b*u[r],m[r]-=a[r]*.0016*b*u[r],n[r]*=.86,s[r]*=.86,m[r]*=.86,e[r]+=Me(n[r]),i[r]+=Me(s[r]),a[r]+=Me(m[r]);return this.alpha*=.978,!0}reheat(e=.55){this.alpha=Math.max(this.alpha,e)}warm(e=45){for(let i=0;i<e&&!this.settled;i+=1)this.tick()}camera(){return this.cam}resetCamera(){let e=1;for(let i=0;i<this.nodes.length;i+=1){let a=Math.hypot(this.x[i],this.y[i],this.z[i]);a>e&&(e=a)}this.cam={yaw:.6,pitch:.32,distance:e*2.4+120,focal:900,tx:0,ty:0,tz:0,zoom:1},this.span=e}orbit(e,i){this.cam.yaw+=e*.0055,this.cam.pitch=Math.max(-1.5,Math.min(1.5,this.cam.pitch+i*.0055))}zoomBy(e,i){let a=this.cam.distance;if(this.cam.distance=Math.max(60,Math.min(9e3,a/e)),i){let n=a/this.cam.distance-1;this.cam.tx+=i.x*n*.5,this.cam.ty+=i.y*n*.5}}pan(e,i){let a=this.cam.distance/this.cam.focal;this.cam.tx-=e*a,this.cam.ty+=i*a}focus(e){e===void 0||e<0||(this.wantTarget=[this.x[e],this.y[e],this.z[e]],this.cam.distance=Math.max(180,Math.min(this.cam.distance,this.span*1.2+160)))}followCamera(){let e=this.wantTarget;e!==void 0&&(this.cam.tx+=(e[0]-this.cam.tx)*.12,this.cam.ty+=(e[1]-this.cam.ty)*.12,this.cam.tz+=(e[2]-this.cam.tz)*.12,Math.hypot(e[0]-this.cam.tx,e[1]-this.cam.ty,e[2]-this.cam.tz)<1&&(this.wantTarget=void 0))}project(e,i){let{yaw:a,pitch:n,distance:s,focal:m,tx:u,ty:f,tz:d,zoom:b}=this.cam,r=Math.cos(a),c=Math.sin(a),k=Math.cos(n),x=Math.sin(n),z=e/2,v=i/2,I=b*Math.min(e,i)/900;for(let S=0;S<this.nodes.length;S+=1){let B=this.x[S]-u,M=this.y[S]-f,O=this.z[S]-d,j=B*r-O*c,U=B*c+O*r,G=M*k-U*x,W=M*x+U*k,N=Math.max(24,s-W),P=m*I/N;this.sx[S]=z+j*P,this.sy[S]=v-G*P,this.sz[S]=W,this.ss[S]=P}return I}pick(e,i){let a=-1,n=-1/0;for(let s=0;s<this.nodes.length;s+=1){let m=Math.max(6,this.radius[s]*this.ss[s]*.9),u=e-this.sx[s],f=i-this.sy[s];u*u+f*f>m*m||this.sz[s]>n&&(n=this.sz[s],a=s)}return a}unproject(e,i,a,n){let{focal:s,zoom:m,distance:u}=this.cam,f=m*Math.min(a,n)/900,d=s*f/Math.max(24,u);return{x:(e-a/2)/d,y:-(i-n/2)/d}}render(e,i){let{width:a,height:n,palette:s,labels:m=!0}=i,u=i.hovered??-1,f=i.selected??-1,d=i.dpr??1;e.save(),e.setTransform(d,0,0,d,0,0),e.clearRect(0,0,a,n),(this.sorted===void 0||this.sorted.length!==this.nodes.length)&&(this.sorted=this.nodes.map((z,v)=>v));let b=this.sorted,r=this.sz;b.sort((z,v)=>r[z]-r[v]);let c=this.cam.distance-this.span,k=this.cam.distance+this.span,x=z=>Ee(1-(this.sz[z]-c)/Math.max(1,k-c))*.8+.2;this.drawEdges(e,b,s,i,x,u,f),this.drawNodes(e,b,s,i,x,u,f),m&&this.drawLabels(e,b,s,i,x,u,f),e.restore()}drawEdges(e,i,a,n,s,m,u){let f=new Set;for(let b of[m,u])if(!(b<0))for(let r of this.links)(r.a===b||r.b===b)&&f.add(r);let d={containment:{color:a.edge,width:.7,dash:void 0},similar:{color:a.similarEdge,width:1.1,dash:[6,5]}};for(let b of Object.keys(d)){let r=d[b];e.setLineDash(r.dash??[]),e.lineWidth=r.width,e.strokeStyle=r.color;for(let c of this.links)c.kind===b&&(f.size>0&&!f.has(c)||(e.globalAlpha=(b==="containment"?.5:.75)*Math.min(s(c.a),s(c.b)),e.beginPath(),e.moveTo(this.sx[c.a],this.sy[c.a]),e.lineTo(this.sx[c.b],this.sy[c.b]),e.stroke()));if(f.size>0){e.setLineDash([]),e.strokeStyle=a.edgeFaint,e.globalAlpha=.16,e.beginPath();for(let c of this.links)c.kind===b||f.has(c)||(e.moveTo(this.sx[c.a],this.sy[c.a]),e.lineTo(this.sx[c.b],this.sy[c.b]));e.stroke()}}e.setLineDash([]),e.globalAlpha=1}drawNodes(e,i,a,n,s,m,u){for(let f=i.length-1;f>=0;f-=1){let d=i[f],b=this.nodes[d],r=Math.max(1.2,this.radius[d]*this.ss[d]),c=s(d),k=this.colorFor(b,a),x=d===m||d===u;if(r>2.2&&b.kind!=="section"){let z=e.createRadialGradient(this.sx[d],this.sy[d],0,this.sx[d],this.sy[d],r*3.4);z.addColorStop(0,$e(k,.34*c)),z.addColorStop(1,$e(k,0)),e.globalCompositeOperation="lighter",e.fillStyle=z,e.beginPath(),e.arc(this.sx[d],this.sy[d],r*3.4,0,fe),e.fill(),e.globalCompositeOperation="source-over"}e.globalAlpha=c,e.fillStyle=k,e.beginPath(),e.arc(this.sx[d],this.sy[d],r,0,fe),e.fill(),x?(e.globalAlpha=1,e.strokeStyle=a.ring,e.lineWidth=1.4,e.beginPath(),e.arc(this.sx[d],this.sy[d],r+5,0,fe),e.stroke()):b.kind==="doc"&&(e.globalAlpha=c*.8,e.strokeStyle=a.ringSoft,e.lineWidth=.8,e.beginPath(),e.arc(this.sx[d],this.sy[d],r+2.2,0,fe),e.stroke())}e.globalAlpha=1}drawLabels(e,i,a,n,s,m,u){let f=this.nodes.length<=90;e.textAlign="center",e.textBaseline="top";for(let d=i.length-1;d>=0;d-=1){let b=i[d],r=this.nodes[b],c=b===m||b===u;if(!c&&!(f&&r.kind==="doc"))continue;let k=Math.max(1.2,this.radius[b]*this.ss[b]),x=c?12:11;e.font=`${c?600:500} ${x}px ${a.font||"ui-sans-serif, system-ui, sans-serif"}`;let z=r.label.length>34?`${r.label.slice(0,33)}…`:r.label,v=e.measureText(z).width,I=this.sy[b]+k+6;e.globalAlpha=Math.min(1,s(b)+.2),e.fillStyle=a.scrim,st(e,this.sx[b]-v/2-4,I-1,v+8,x+5,3),e.fill(),e.fillStyle=c?a.ink:a.inkSoft,e.fillText(z,this.sx[b],I+1)}e.globalAlpha=1}colorFor(e,i){return e.kind==="section"?e.depth===1?i.sectionTop:i.section:e.status==="error"?i.error:e.status==="indexing"?i.warn:i.docType?.[e.type]??i.doc}},fe=Math.PI*2;function Le(t,e,i){let a=t.fillStyle;try{t.fillStyle=e;let n=typeof t.fillStyle=="string"?t.fillStyle:"";if(/^#/.test(n))return n;if(/^rgba?\(/.test(n)){let s=n.match(/[\d.]+/g)||[],m=f=>Number(f).toString(16).padStart(2,"0"),u=s.length>3?m(Math.round(Number(s[3])*255)):"";return`#${m(s[0])}${m(s[1])}${m(s[2])}${u}`}}catch{}finally{t.fillStyle=a}return i}function Me(t){return t>12?12:t<-12?-12:t}function Ee(t){return t<0?0:t>1?1:t}function st(t,e,i,a,n,s){t.beginPath(),t.moveTo(e+s,i),t.arcTo(e+a,i,e+a,i+n,s),t.arcTo(e+a,i+n,e,i+n,s),t.arcTo(e,i+n,e,i,s),t.arcTo(e,i,e+a,i,s),t.closePath()}function $e(t,e){if(/^#[0-9a-f]{6}$/i.test(t)){let i=Math.round(Ee(e)*255).toString(16).padStart(2,"0");return`${t}${i}`}return t}var ot={doc:"--dsw-alias-brand-primary",section:"--dsw-alias-label-tertiary",sectionTop:"--dsw-alias-label-secondary",error:"--dsw-alias-state-error-primary",warn:"--dsw-alias-state-warn-primary",ok:"--dsw-alias-state-success-primary",business:"--dsw-alias-state-business-primary",ring:"--dsw-alias-brand-primary",ink:"--dsw-alias-label-primary",edge:"--dsw-alias-label-tertiary",similarEdge:"--dsw-alias-state-warn-primary",scrim:"--dsw-alias-bg-layer-1"},lt={pdf:"--dsw-alias-state-error-primary",md:"--dsw-alias-brand-primary",markdown:"--dsw-alias-brand-primary",txt:"--dsw-alias-brand-primary",docx:"--dsw-alias-state-business-primary"};function Be({api:t,t:e,docs:i,focusDocId:a,onOpenDoc:n,onError:s}){let m=(0,h.useRef)(null),u=(0,h.useRef)(null),f=(0,h.useRef)(null),d=(0,h.useRef)(null),b=(0,h.useRef)(0),r=(0,h.useRef)(null),c=(0,h.useRef)(-1),k=(0,h.useRef)({width:0,height:0,dpr:1}),[x,z]=(0,h.useState)(null),[v,I]=(0,h.useState)(!0),[S,B]=(0,h.useState)(-1),[M,O]=(0,h.useState)({depth:2,maxNodes:400,sections:!0,similarity:!0,rotate:!0,labels:!0,docId:a||""}),[j,U]=(0,h.useState)(0),G=(0,h.useCallback)(l=>O(_=>({..._,...l})),[]);(0,h.useEffect)(()=>{a&&G({docId:a})},[a,G]),(0,h.useEffect)(()=>{let l=!1,_=setTimeout(async()=>{I(!0);try{let C=await t("graph",{depth:M.sections?M.depth:1,max_nodes:M.maxNodes,...M.docId?{doc_id:M.docId}:{},similarity:M.similarity});l||z(C)}catch(C){l||s(C)}finally{l||I(!1)}},140);return()=>{l=!0,clearTimeout(_)}},[M.depth,M.maxNodes,M.sections,M.similarity,M.docId,j,t,s]);let W=(0,h.useMemo)(()=>{if(!x?.nodes?.length)return null;let l=new be(x.nodes,x.edges);return l.warm(60),l.resetCamera(),l},[x]);d.current=W,(0,h.useEffect)(()=>B(-1),[W]);let N=(0,h.useMemo)(()=>{let l=m.current,_=document.createElement("canvas").getContext?.("2d")??null,C=(g,y)=>{let T=l&&getComputedStyle(l).getPropertyValue(g).trim()||y;return _?Le(_,T,y):T||y},E={};for(let[g,y]of Object.entries(lt))E[g]=C(y,"#888888");let F={docType:E};for(let[g,y]of Object.entries(ot))F[g]=C(y,"#888888");return F.edgeFaint=F.edge,F.ringSoft=F.section,F.font=l&&getComputedStyle(l).getPropertyValue("--dsw-font-family").trim()||"ui-sans-serif, system-ui, sans-serif",F},[x,j]);(0,h.useEffect)(()=>{let l=()=>U(C=>C+1),_=new MutationObserver(l);return _.observe(document.documentElement,{attributes:!0,attributeFilter:["style","class","data-theme"]}),()=>_.disconnect()},[]),(0,h.useEffect)(()=>{let l=m.current;if(!l)return;let _=()=>{let E=l.getBoundingClientRect(),F=Math.min(2,window.devicePixelRatio||1);k.current={width:Math.max(1,E.width),height:Math.max(1,E.height),dpr:F};let g=u.current;g&&(g.width=Math.round(E.width*F),g.height=Math.round(E.height*F))};_();let C=new ResizeObserver(_);return C.observe(l),()=>C.disconnect()},[]),(0,h.useEffect)(()=>{let l=u.current;if(!l||!W)return;let _=l.getContext?.("2d")??null;if(!_)return;let C=()=>{let{width:E,height:F,dpr:g}=k.current,y=d.current;y&&(y.settled||y.tick(),M.rotate&&!r.current&&y.settled&&(y.cam.yaw+=.0018),y.followCamera(),y.project(E,F),y.render(_,{width:E,height:F,dpr:g,palette:N,labels:M.labels,hovered:c.current,selected:S})),b.current=requestAnimationFrame(C)};return b.current=requestAnimationFrame(C),()=>cancelAnimationFrame(b.current)},[W,N,M.labels,M.rotate,S]);let P=l=>{let _=f.current,C=d.current;if(!_||!C||l<0){_&&(_.style.display="none");return}let E=C.nodes[l];_.style.display="block",_.style.transform="translate(-50%, calc(-100% - 12px))",_.style.left=`${C.sx[l]}px`,_.style.top=`${C.sy[l]-Math.max(2,C.radius[l]*C.ss[l])}px`,_.textContent=E.kind==="doc"?`${E.label} · ${L(E.node_count)} ${e("graph.sections")}`:E.label},H=l=>{u.current.setPointerCapture?.(l.pointerId),r.current={x:l.clientX,y:l.clientY,moved:0,pan:l.shiftKey||l.button===2||l.ctrlKey},m.current.dataset.dragging="true"},ae=l=>{let _=d.current;if(!_)return;let C=u.current.getBoundingClientRect(),E=l.clientX-C.left,F=l.clientY-C.top,g=r.current;if(g){let T=l.clientX-g.x,Y=l.clientY-g.y;g.x=l.clientX,g.y=l.clientY,g.moved+=Math.abs(T)+Math.abs(Y),g.pan?_.pan(T,Y):_.orbit(T,Y),P(-1);return}let y=_.pick(E,F);y!==c.current&&(c.current=y,u.current.style.cursor=y>=0?"pointer":"grab"),P(y)},$=l=>{let _=r.current;r.current=null,delete m.current.dataset.dragging;let C=d.current;if(!C||!_||_.moved>4)return;let E=u.current.getBoundingClientRect(),F=C.pick(l.clientX-E.left,l.clientY-E.top);B(F),F>=0&&C.focus(F)},V=l=>{let _=d.current;if(!_)return;l.preventDefault();let C=u.current.getBoundingClientRect(),E=_.unproject(l.clientX-C.left,l.clientY-C.top,C.width,C.height);_.zoomBy(Math.exp(-l.deltaY*.0014),E)},J=()=>{let l=d.current;if(!l||S<0)return;let _=l.nodes[S],C=l.index.get(`doc:${_.doc_id}`);C!==void 0&&l.focus(C)},Z=x?.meta,ie=W&&S>=0?W.nodes[S]:null,xe=ie?(i||[]).find(l=>l.doc_id===ie.doc_id):null;return(0,h.createElement)("div",{className:"di-graph",ref:m,"data-dragging":r.current?"true":void 0},(0,h.createElement)("canvas",{ref:u,onPointerDown:H,onPointerMove:ae,onPointerUp:$,onPointerLeave:()=>{c.current=-1,P(-1)},onWheel:V,onDoubleClick:J,onContextMenu:l=>l.preventDefault(),role:"img","aria-label":e("tabs.graph")}),(0,h.createElement)("div",{className:"di-float","data-at":"controls"},(0,h.createElement)(ke,{label:e("graph.depth"),hint:e("graph.depthHint"),value:M.depth,min:1,max:6,onChange:l=>G({depth:l})}),(0,h.createElement)(ke,{label:e("graph.max"),value:M.maxNodes,min:100,max:900,step:50,onChange:l=>G({maxNodes:l}),format:l=>L(l)}),(0,h.createElement)("div",{style:{display:"flex",flexDirection:"column",gap:6}},(0,h.createElement)(he,{checked:M.sections,onChange:l=>G({sections:l}),label:e("graph.sections")}),(0,h.createElement)(he,{checked:M.similarity,onChange:l=>G({similarity:l}),label:e("graph.similar")}),(0,h.createElement)(he,{checked:M.labels,onChange:l=>G({labels:l}),label:e("graph.labels")}),(0,h.createElement)(he,{checked:M.rotate,onChange:l=>G({rotate:l}),label:e("graph.rotate")})),(0,h.createElement)(oe,{block:!0,label:e("graph.scope"),value:M.docId,onChange:l=>G({docId:l}),options:[{value:"",label:e("graph.all")},...(i||[]).map(l=>({value:l.doc_id,label:l.doc_name}))]}),(0,h.createElement)("div",{style:{display:"flex",gap:6}},(0,h.createElement)(R,{size:"sm",icon:"refresh",onClick:()=>U(l=>l+1),children:e("toolbar.refresh")}),(0,h.createElement)(R,{size:"sm",kind:"ghost",icon:"target",onClick:()=>d.current?.resetCamera(),children:e("graph.reset")}))),(0,h.createElement)("div",{className:"di-float","data-at":"legend"},(0,h.createElement)("div",{className:"di-legend-row"},(0,h.createElement)("i",{className:"di-legend-swatch",style:{background:N.doc}}),e("graph.legend.doc")),(0,h.createElement)("div",{className:"di-legend-row"},(0,h.createElement)("i",{className:"di-legend-swatch",style:{background:N.section,width:8,height:8}}),e("graph.legend.section")),(0,h.createElement)("div",{className:"di-legend-row"},(0,h.createElement)("i",{className:"di-legend-line"}),e("graph.legend.containment")),(0,h.createElement)("div",{className:"di-legend-row"},(0,h.createElement)("i",{className:"di-legend-line","data-kind":"similar",style:{borderColor:N.similarEdge}}),e("graph.legend.similar"))),(0,h.createElement)("div",{className:"di-float","data-at":"hint"},e("graph.hint")),(0,h.createElement)(dt,{meta:Z,graph:x,node:ie,doc:xe,t:e,onOpenDoc:n,onClear:()=>B(-1)}),(0,h.createElement)("div",{className:"di-tip",ref:f,style:{display:"none"}}),v&&!x?(0,h.createElement)("div",{className:"di-float","data-at":"hint",style:{top:"50%",right:"auto",left:"50%",transform:"translate(-50%,-50%)"}},e("toolbar.refreshing")):null,!v&&(!x||x.nodes.length===0)?(0,h.createElement)(le,{title:e("graph.empty"),body:e("empty.body")}):null)}function dt({meta:t,graph:e,node:i,doc:a,t:n,onOpenDoc:s,onClear:m}){return t?(0,h.createElement)("div",{className:"di-float","data-at":"inspector"},i?(0,h.createElement)("div",null,(0,h.createElement)("div",{className:"di-inspect-kind"},i.kind==="doc"?n("graph.legend.doc"):`${n("graph.legend.section")} · L${i.depth??1}`),(0,h.createElement)("div",{className:"di-inspect-title"},i.label),i.summary?(0,h.createElement)("div",{className:"di-inspect-sum"},i.summary):null,(0,h.createElement)("dl",{className:"di-kv",style:{marginTop:10}},a?[(0,h.createElement)("dt",{key:"n"},n("table.name")),(0,h.createElement)("dd",{key:"nv"},a.doc_name),(0,h.createElement)("dt",{key:"s"},n("table.source")),(0,h.createElement)("dd",{key:"sv"},q(a.source_bytes??0)),(0,h.createElement)("dt",{key:"k"},n("table.footprint")),(0,h.createElement)("dd",{key:"kv"},q(a.kb_bytes)),(0,h.createElement)("dt",{key:"d"},n("table.nodes")),(0,h.createElement)("dd",{key:"dv"},L(a.node_count))]:null),(0,h.createElement)("div",{style:{display:"flex",gap:6,marginTop:12}},(0,h.createElement)(R,{size:"sm",icon:"doc",onClick:()=>s(i.doc_id),children:n("graph.openDoc")}),(0,h.createElement)(te,{icon:"close",label:n("detail.close"),onClick:m}))):(0,h.createElement)("div",null,(0,h.createElement)("div",{className:"di-inspect-kind"},n("graph.counts",{docs:t.document_count,sections:t.section_count,links:e.edges.length})),(0,h.createElement)("div",{className:"di-inspect-sum",style:{marginTop:6}},n("graph.noneSelected"))),t.truncated?(0,h.createElement)("div",{className:"di-note",style:{marginTop:9}},n("graph.truncated",{shown:t.section_count,total:t.section_total})):null):null}var D=require("react");function Fe({api:t,t:e,docs:i,onError:a,onOpenDoc:n}){let[s,m]=(0,D.useState)(""),[u,f]=(0,D.useState)(""),[d,b]=(0,D.useState)(5),[r,c]=(0,D.useState)(null),[k,x]=(0,D.useState)(!1);return(0,D.createElement)("div",{className:"di-scroll",style:{display:"flex",flexDirection:"column"}},(0,D.createElement)("form",{className:"di-search",onSubmit:async v=>{v?.preventDefault?.();let I=s.trim();if(!(I.length===0||k)){x(!0);try{let S=await t("search",{query:I,top_k:d,...u?{doc_ids:[u]}:{}});c(S)}catch(S){a(S)}finally{x(!1)}}}},(0,D.createElement)("div",{style:{display:"flex",gap:8,alignItems:"center"}},(0,D.createElement)(se,{icon:"search"},(0,D.createElement)("input",{value:s,onChange:v=>m(v.target.value),placeholder:e("search.placeholder"),"aria-label":e("search.title"),autoFocus:!0})),(0,D.createElement)(R,{kind:"primary",icon:"play",type:"submit",disabled:k||s.trim().length===0,children:e(k?"search.running":"search.run")})),(0,D.createElement)("div",{style:{display:"flex",gap:12,alignItems:"center"}},(0,D.createElement)(oe,{size:"sm",label:e("search.scope"),value:u,onChange:f,options:[{value:"",label:e("search.allDocs")},...(i||[]).map(v=>({value:v.doc_id,label:v.doc_name}))]}),(0,D.createElement)("label",{className:"di-switch"},(0,D.createElement)("span",{className:"di-note"},"top_k"),(0,D.createElement)("input",{type:"range",min:1,max:20,value:d,onChange:v=>b(Number(v.target.value))}),(0,D.createElement)("b",{className:"di-num"},d)),(0,D.createElement)("div",{className:"di-spacer"}),r?(0,D.createElement)("span",{className:"di-note"},e("search.results",{count:r.passage_count,tokens:r.token_count})):null)),r&&r.passages.length===0?(0,D.createElement)(le,{title:e("search.none"),body:""}):null,r&&r.passages.length>0?(0,D.createElement)("div",{className:"di-hits"},r.passages.map((v,I)=>(0,D.createElement)("article",{key:`${v.doc_id}:${v.node_id}:${I}`,className:"di-hit"},(0,D.createElement)("header",{className:"di-hit-head"},(0,D.createElement)("span",{className:"di-chip"},I+1),(0,D.createElement)("b",{style:{cursor:"pointer"},onClick:()=>n(v.doc_id)},v.doc_name),(0,D.createElement)("span",{className:"di-hit-crumbs"},v.breadcrumbs.join(" › ")||v.title)),(0,D.createElement)("div",{className:"di-hit-body"},v.text.trim()||"(no text)"),(0,D.createElement)("footer",{className:"di-hit-foot"},(0,D.createElement)("span",{className:"di-mono"},v.node_id),v.truncated?(0,D.createElement)("span",null,"… truncated"):null,(0,D.createElement)("div",{className:"di-spacer"}),(0,D.createElement)("button",{type:"button",className:"di-btn","data-size":"sm",onClick:()=>n(v.doc_id)},(0,D.createElement)(K,{name:"doc",size:12}),e("graph.openDoc")))))):null,r?null:(0,D.createElement)("div",{className:"di-hits",style:{opacity:.75}},(0,D.createElement)("p",{className:"di-empty-body",style:{margin:0,textAlign:"left"}},e("search.title")),(0,D.createElement)("p",{className:"di-note"},"BM25 first; the reasoning walk over each document tree only runs when keyword scoring is not decisive.")))}var w=require("react");function Re({api:t,t:e,docId:i,onClose:a,onShowInGraph:n,onDelete:s,onError:m,onChanged:u}){let[f,d]=(0,w.useState)(null),[b,r]=(0,w.useState)(null);if((0,w.useEffect)(()=>{if(!i)return;let k=!0;return d(null),r(null),(async()=>{try{let x=await t("document",{doc_id:i});if(!k)return;d(x);let z=await t("sections",{doc_id:i,depth:6});k&&r(z.sections||[])}catch(x){k&&m(x)}})(),()=>{k=!1}},[i,t,m]),!i)return null;let c=f?.doc;return(0,w.createElement)("aside",{className:"di-drawer","aria-label":e("detail.title")},(0,w.createElement)(ct,{doc:c,t:e,onClose:a}),(0,w.createElement)("div",{className:"di-drawer-body"},c?(0,w.createElement)(pt,{doc:c,t:e}):(0,w.createElement)(He,{rows:5}),c?(0,w.createElement)(ut,{doc:c,t:e,api:t,onError:m,onChanged:u,onShowInGraph:n,onDelete:s}):null,c?(0,w.createElement)(ht,{sections:b,t:e}):null))}function ct({doc:t,t:e,onClose:i}){return(0,w.createElement)("div",{className:"di-drawer-head"},(0,w.createElement)("div",{style:{minWidth:0,flex:1}},(0,w.createElement)("div",{style:{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}},(0,w.createElement)(me,{type:t?.type}),t?(0,w.createElement)("span",{className:"di-status"},(0,w.createElement)(ue,{status:t.status}),e(`status.${t.status}`)):null),(0,w.createElement)("div",{style:{fontWeight:600,marginTop:6,fontSize:14,wordBreak:"break-word"}},t?.doc_name||"…")),(0,w.createElement)(te,{icon:"close",label:e("detail.close"),onClick:i}))}function pt({doc:t,t:e}){let i=t.page_count!==void 0?L(t.page_count):t.line_count!==void 0?`${L(t.line_count)} lines`:"—";return(0,w.createElement)("div",null,(0,w.createElement)("div",{className:"di-section-title"},e("detail.meta")),(0,w.createElement)("dl",{className:"di-kv"},ne(e("table.source"),t.source_bytes===null||t.source_bytes===void 0?"—":`${q(t.source_bytes)}${t.source_exists?"":` · ${e("table.missing")}`}`,t.source_path),ne(e("table.footprint"),q(t.kb_bytes),e("table.footprintHint",{tree:q(t.tree_bytes),pages:q(t.page_bytes),bm25:q(t.bm25_bytes)})),ne(e("table.nodes"),`${L(t.node_count)} · ${L(t.bm25_rows)} BM25`,e("table.nodesHint",{sections:L(t.node_count),bm25:L(t.bm25_rows),depth:t.tree_depth})),ne(e("table.pages"),i),ne(e("table.parser"),t.parser_used||"—"),ne(e("table.cost"),ge(t.ingest_cost)),ne(e("table.updated"),re(t.updated_at,e),de(t.updated_at)),ne("doc_id",t.doc_id,t.doc_id,!0)),t.description&&t.description!==t.doc_name?(0,w.createElement)("div",null,(0,w.createElement)("div",{className:"di-section-title"},e("detail.description")),(0,w.createElement)("div",{className:"di-inspect-sum"},t.description)):null,t.error_message?(0,w.createElement)("div",null,(0,w.createElement)("div",{className:"di-section-title",style:{color:"var(--di-err)"}},e("detail.error")),(0,w.createElement)("div",{className:"di-inspect-sum"},t.error_message)):null)}function ut({doc:t,t:e,api:i,onError:a,onChanged:n,onShowInGraph:s,onDelete:m}){let u=async()=>{try{await i("ingest",{path:t.source_path}),n?.()}catch(f){a(f)}};return(0,w.createElement)("div",{style:{display:"flex",gap:6,marginTop:14,alignItems:"center"}},(0,w.createElement)(R,{size:"sm",icon:"graph",onClick:()=>s(t.doc_id),children:e("table.openGraph")}),(0,w.createElement)(R,{size:"sm",icon:"refresh",disabled:!t.source_path||!t.source_exists,title:t.source_path||e("table.missing"),onClick:u,children:e("detail.reingest")}),(0,w.createElement)("div",{className:"di-spacer"}),(0,w.createElement)(R,{size:"sm",kind:"danger",icon:"trash",onClick:()=>{window.confirm(e("table.deleteConfirm",{name:t.doc_name}))&&m(t.doc_id)},children:e("table.delete")}))}function ht({sections:t,t:e}){return(0,w.createElement)("div",null,(0,w.createElement)("div",{className:"di-section-title"},e("detail.outline"),t?(0,w.createElement)("span",{className:"di-note"},e("detail.sections",{count:L(t.length)})):null),t===null?(0,w.createElement)(He,{rows:6,height:8}):t.length===0?(0,w.createElement)("div",{className:"di-note"},e("detail.noOutline")):(0,w.createElement)("ul",{className:"di-outline"},t.map(i=>(0,w.createElement)("li",{key:i.node_id},(0,w.createElement)("div",{className:"di-outline-row",style:{paddingLeft:`${Math.min(5,(i.depth||1)-1)*12}px`},title:i.summary||i.title},i.depth===1?(0,w.createElement)(K,{name:"layers",size:11}):null,(0,w.createElement)("b",null,String(i.title||"").replace(/^#+\s*/u,"")),i.summary?(0,w.createElement)("span",null,i.summary):null)))))}function He({rows:t,height:e=10}){return(0,w.createElement)("div",null,Array.from({length:t},(i,a)=>(0,w.createElement)("div",{key:a,className:"di-skeleton",style:{marginBottom:8,height:e,width:`${88-a*7}%`}})))}function ne(t,e,i,a){return[(0,w.createElement)("dt",{key:`${t}-k`},t),(0,w.createElement)("dd",{key:`${t}-v`,title:i,className:a?"di-mono":void 0,style:a?{fontSize:11,wordBreak:"break-all"}:void 0},e)]}var mt=4e3,gt=1200;function Ge({api:t,t:e}){let[i,a]=(0,o.useState)(null),[n,s]=(0,o.useState)(null),[m,u]=(0,o.useState)(!0),[f,d]=(0,o.useState)("documents"),[b,r]=(0,o.useState)(null),[c,k]=(0,o.useState)(""),[x,z]=(0,o.useState)([]),[v,I]=(0,o.useState)(""),[S,B]=(0,o.useState)(!0),[M,O]=(0,o.useState)(null),[j,U]=(0,o.useState)(null),[G,W]=(0,o.useState)(null),N=(0,o.useRef)(!1),P=(0,o.useRef)(null),H=(0,o.useCallback)(async(g=!0)=>{if(!N.current){N.current=!0,g||u(!0);try{let y=await t("overview");s(y),O(null)}catch(y){y?.code==="transport/unavailable"?O({reason:"noConnection",message:String(y.message)}):(O(null),g||P.current?.(y))}finally{N.current=!1,u(!1)}}},[t]);(0,o.useEffect)(()=>{H(!1)},[H]);let ae=(n?.activity||[]).some(g=>g.state==="running")||x.length>0;(0,o.useEffect)(()=>{if(!S||M!==null)return;let g=setInterval(()=>{document.visibilityState==="visible"&&H(!0)},ae?gt:mt);return()=>clearInterval(g)},[S,ae,H,M]);let $=n?.stats,V=n?.documents||[],J=(0,o.useCallback)(g=>{let y=g?.message||String(g),T=g?.code==="docindex/no-model"?e("error.noModel"):y,Y=/404|no such (route|endpoint)|not found|unknown (method|endpoint)/iu.test(y)?e("error.noRouteHint"):void 0;a({message:T,hint:Y,code:g?.code})},[e]);P.current=J;let Z=(0,o.useCallback)(g=>{g?.near_duplicate&&W({message:e("dup.similar",{pct:Math.round(g.near_duplicate.similarity*100),other:g.near_duplicate.doc_name}),docId:g.near_duplicate.doc_id})},[e]),ie=(0,o.useCallback)((g,y)=>{if(g?.code==="docindex/duplicate"){let T=g.details??{};return U({message:e("dup.refused",{name:y?.name??"This file",other:T.doc_name??T.doc_id??"another document",pct:Math.round((T.similarity??0)*100)}),retry:y}),!0}return P.current?.(g),!1},[e]),xe=(0,o.useCallback)(async g=>{let y=g.map(T=>({id:`${T.name}-${T.size}-${Math.random().toString(36).slice(2,7)}`,file:T,state:"queued"}));z(T=>[...T,...y]);for(let T of y){z(Y=>Y.map(X=>X.id===T.id?{...X,state:"uploading"}:X));try{let Y=new Uint8Array(await T.file.arrayBuffer()),X=await qe(t,T.file.name,Y);z(ve=>ve.filter(ce=>ce.id!==T.id)),Z(X)}catch(Y){z(ve=>ve.map(ce=>ce.id===T.id?{...ce,state:"error",message:Y.message}:ce));let X=new Uint8Array(await T.file.arrayBuffer());ie(Y,{name:T.file.name,run:()=>qe(t,T.file.name,X,!0)})}await H(!0)}},[t,H,Z,ie]),l=(0,o.useCallback)(async g=>{g?.preventDefault?.();let y=v.trim();if(y.length!==0){I(""),z(T=>[...T,{id:y,file:{name:y},state:"uploading"}]);try{let T=await t("ingest",{path:y});z(Y=>Y.filter(X=>X.id!==y)),Z(T)}catch(T){z(Y=>Y.map(X=>X.id===y?{...X,state:"error",message:T.message}:X)),ie(T,{name:y.split(/[\\/]/u).pop(),run:()=>t("ingest",{path:y,force:!0})})}await H(!0)}},[t,H,Z,ie,v]),_=(0,o.useCallback)(async g=>{try{let y=await t("delete",{doc_id:g});b===g&&r(null),await H(!0),y?.deleted&&s(T=>T)}catch(y){J(y)}},[t,H,J,b]),C=(0,o.useCallback)(g=>{k(g),d("graph")},[]),E=(0,o.useCallback)(g=>{r(g),d("documents")},[]),F=(0,o.useMemo)(()=>{let g=V.map(y=>Date.parse(y.updated_at)).filter(Number.isFinite);return g.length===0?null:new Date(Math.max(...g)).toISOString()},[V]);return M!==null?(0,o.createElement)("div",{className:"di-root"},(0,o.createElement)(Oe,{t:e,stats:null,onRefresh:()=>H(!1),uploading:!1,missingApi:!0}),(0,o.createElement)("div",{className:"di-center",style:{flex:1}},(0,o.createElement)("div",{style:{maxWidth:"62ch"}},(0,o.createElement)("p",{className:"di-empty-title"},e("error.title")),(0,o.createElement)("p",{className:"di-empty-body"},e(`error.${M.reason}`)),(0,o.createElement)("p",{className:"di-note di-mono",style:{marginTop:10,wordBreak:"break-word"}},M.message),(0,o.createElement)("div",{style:{marginTop:14}},(0,o.createElement)(R,{icon:"refresh",onClick:()=>H(!1),children:e("error.retry")}))))):(0,o.createElement)("div",{className:"di-root"},(0,o.createElement)(Oe,{t:e,stats:$,lastChange:F,onRefresh:()=>H(!1),uploading:x.length>0,pathValue:v,setPathValue:I,ingestPath:l,live:S,setLive:B,busy:ae}),i?(0,o.createElement)("div",{className:"di-error",role:"alert"},(0,o.createElement)("b",null,e("error.title")),i.message,i.hint?(0,o.createElement)("div",{className:"di-note",style:{marginTop:6}},i.hint):null,(0,o.createElement)("div",{style:{display:"flex",gap:8,marginTop:9}},(0,o.createElement)(R,{size:"sm",icon:"refresh",onClick:()=>{a(null),H(!1)},children:e("error.retry")}),(0,o.createElement)(R,{size:"sm",kind:"ghost",onClick:()=>a(null),children:e("detail.close")}))):null,j?(0,o.createElement)("div",{className:"di-notice",role:"status"},(0,o.createElement)("b",null,e("dup.refusedTitle")),j.message,(0,o.createElement)("div",{style:{display:"flex",gap:8,marginTop:9}},(0,o.createElement)(R,{size:"sm",kind:"primary",icon:"plus",onClick:async()=>{let g=j.retry;if(U(null),typeof g?.run=="function"){try{Z(await g.run())}catch(y){J(y)}await H(!0)}},children:e("dup.anyway")}),(0,o.createElement)(R,{size:"sm",kind:"ghost",onClick:()=>U(null),children:e("detail.close")}))):null,G?(0,o.createElement)("div",{className:"di-notice",role:"status"},G.message,(0,o.createElement)("div",{style:{display:"flex",gap:8,marginTop:7}},(0,o.createElement)(R,{size:"sm",icon:"doc",onClick:()=>E(G.docId),children:e("graph.openDoc")}),(0,o.createElement)(R,{size:"sm",kind:"ghost",onClick:()=>W(null),children:e("detail.close")}))):null,$?(0,o.createElement)(ft,{t:e,stats:$,docs:V}):null,(0,o.createElement)("div",{className:"di-tabs"},[["documents",e("tabs.documents"),V.length],["graph",e("tabs.graph"),$?$.nodes:0],["search",e("tabs.search"),null]].map(([g,y,T])=>(0,o.createElement)("button",{key:g,className:"di-tab",role:"tab","aria-selected":f===g?"true":"false",onClick:()=>d(g)},(0,o.createElement)(K,{name:g==="documents"?"doc":g==="graph"?"graph":"search",size:13}),y,T!==null?(0,o.createElement)("em",{className:"di-num"},L(T)):null)),(0,o.createElement)("div",{className:"di-tabs-right"},x.length>0?(0,o.createElement)("span",{className:"di-note"},`${x.filter(g=>g.state==="error").length===0?"":`${x.filter(g=>g.state==="error").length} failed · `}${x.length} ${e("queue.title").toLowerCase()}`):null)),(0,o.createElement)("div",{className:"di-body"},f==="documents"?(0,o.createElement)(Pe,{t:e,docs:V,stats:$,activity:[...x.map(g=>({id:g.id,path:g.file.name,state:g.state==="error"?"error":"running",error_message:g.message,started_at:new Date().toISOString(),via:"page"})),...n?.activity||[]],loading:m,selectedId:b,onSelect:r,onShowInGraph:C,onDelete:_,onUpload:xe,onIngestPath:l,busy:ae}):null,f==="graph"?(0,o.createElement)(Be,{api:t,t:e,docs:V,focusDocId:c,onOpenDoc:E,onError:J}):null,f==="search"?(0,o.createElement)(Fe,{api:t,t:e,docs:V,onError:J,onOpenDoc:E}):null,f==="documents"?(0,o.createElement)(Re,{api:t,t:e,docId:b,onClose:()=>r(null),onShowInGraph:C,onDelete:_,onError:J,onChanged:()=>H(!0)}):null))}function Oe({t,stats:e,lastChange:i,onRefresh:a,uploading:n,pathValue:s,setPathValue:m,ingestPath:u,live:f,setLive:d,busy:b,missingApi:r}){return(0,o.createElement)("header",{className:"di-head"},(0,o.createElement)("div",{className:"di-mark"},(0,o.createElement)(K,{name:"database",size:17})),(0,o.createElement)("div",{style:{minWidth:0}},(0,o.createElement)("h1",{className:"di-title"},t("panel")),e?(0,o.createElement)("div",{className:"di-sub"},(0,o.createElement)("span",null,`${t("stats.namespace")} ${e.namespace}`),(0,o.createElement)("code",{title:e.database_path},e.database_path),i?(0,o.createElement)("span",{title:de(i)},`· ${re(i,t)}`):null):null),(0,o.createElement)("div",{className:"di-head-actions"},!r&&m?(0,o.createElement)("form",{onSubmit:u,style:{display:"flex",gap:6,alignItems:"center"}},(0,o.createElement)(se,{icon:"folder"},(0,o.createElement)("input",{value:s,onChange:c=>m(c.target.value),placeholder:t("toolbar.pathPlaceholder"),"aria-label":t("toolbar.addByPath"),style:{width:210},spellCheck:!1})),(0,o.createElement)(R,{type:"submit",icon:"plus",disabled:b||!s.trim(),children:t("toolbar.pathAdd")})):null,d?(0,o.createElement)("label",{className:"di-switch",title:t("toolbar.autorefHint")},(0,o.createElement)("input",{type:"checkbox",checked:f,onChange:c=>d(c.target.checked)}),t("toolbar.autoref")):null,(0,o.createElement)(te,{icon:"refresh",label:t(n?"toolbar.refreshing":"toolbar.refresh"),onClick:()=>a(),disabled:n})))}function ft({t,stats:e}){let i=[{label:t("stats.documents"),value:L(e.documents),hint:`${L(e.indexed)} ${t("status.indexed").toLowerCase()} · ${L(e.errors)} ${t("status.error").toLowerCase()}`},{label:t("stats.sections"),value:L(e.nodes)},{label:t("stats.footprint"),value:q(e.stored_bytes),hint:`${t("stats.onDisk")} ${q(e.database_bytes)}`,tone:null},{label:t("stats.source"),value:q(e.source_bytes)},{label:t("stats.cost"),value:e.total_cost>0?`$${e.total_cost.toFixed(3)}`:"—"}];return(0,o.createElement)("div",{className:"di-stats"},i.map(a=>(0,o.createElement)("div",{key:a.label,className:"di-stat","data-tone":a.tone,title:a.hint},(0,o.createElement)("b",{className:"di-num"},a.value),(0,o.createElement)("span",null,a.label),a.hint?(0,o.createElement)("i",null,a.hint):null)))}async function qe(t,e,i,a){return t("upload",{name:e,data:Te(i),...a?{force:!0}:{}})}var Q=require("react"),ye=class extends Q.Component{constructor(e){super(e),this.state={error:null}}static getDerivedStateFromError(e){return{error:e}}render(){if(this.state.error===null)return this.props.children;let e=String(this.state.error?.message??this.state.error??"");return(0,Q.createElement)("div",{className:"di-root"},(0,Q.createElement)("div",{className:"di-center",style:{flex:1}},(0,Q.createElement)("div",{style:{maxWidth:"58ch",textAlign:"left"}},(0,Q.createElement)("p",{className:"di-empty-title"},"The DocIndex page stopped"),(0,Q.createElement)("p",{className:"di-empty-body",style:{textAlign:"left"}},e),(0,Q.createElement)("div",{style:{display:"flex",gap:8,marginTop:14}},(0,Q.createElement)("button",{className:"di-btn",onClick:()=>this.setState({error:null})},"Try again"),(0,Q.createElement)("button",{className:"di-btn","data-kind":"ghost",onClick:()=>navigator.clipboard?.writeText(e||"")},"Copy error")))))}};var ze="docindex-lite",bt="dsh-docindex-lite",yt=["slots","connection","locale"];function xt(t){t.effect(()=>t.locale.register(pe,Ie),"dsh-docindex-lite: page dictionaries");let e=t.locale.bind(pe),i=Ce(t.connection);t.slots.inject("sidebar.panellist",()=>t.slots.register({name:"sidebar.panellist",id:ze,order:20,locale:pe,label:()=>e("nav.label")},vt)),t.slots.inject("main",()=>t.slots.register({name:"main",key:ze,locale:pe,inject:()=>({api:i})},wt))}function vt({size:t=16,active:e}){return(0,ee.createElement)("svg",{width:t,height:t,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.5,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":!0,focusable:"false",style:{opacity:e?1:.62,display:"block"}},(0,ee.createElement)("path",{d:"M4 4.6h6.2a2 2 0 0 1 2 2V20a2.4 2.4 0 0 0-2-1H4z",opacity:.55}),(0,ee.createElement)("path",{d:"M17.6 6.4h-3.2M17.6 11h-3.2",opacity:.55}),(0,ee.createElement)("circle",{cx:19.4,cy:6.4,r:1.7,fill:"currentColor",stroke:"none"}),(0,ee.createElement)("circle",{cx:19.4,cy:15.6,r:1.7,fill:"currentColor",stroke:"none",opacity:.8}),(0,ee.createElement)("path",{d:"M19.4 8.1v5.8"}))}function wt({api:t,t:e}){return(0,ee.createElement)(ye,null,(0,ee.createElement)("style",null,De),(0,ee.createElement)(Ge,{api:t,t:e}))}
return module.exports}});
//# sourceMappingURL=client.js.map
