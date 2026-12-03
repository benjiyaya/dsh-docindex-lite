/** Number, byte, and time formatting for a page that shows a lot of both. */

/** Human byte size, one decimal where a decimal carries information. */
export function bytes(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = n / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

/** Thousands-separated integer, for counts in a table column. */
export function count(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US');
}

/** Currency for ingest cost, which is usually a fraction of a cent. */
export function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
}

const RELATIVE = [
  [60, 'second', 1],
  [3600, 'minute', 60],
  [86400, 'hour', 3600],
  [604800, 'day', 86400],
  [2629800, 'week', 604800],
  [31557600, 'month', 2629800],
];

/**
 * "3 minutes ago" in the language of the UI.
 *
 * `t` is the page's translate function, passed in so this module stays free of
 * the locale service and remains testable. Keys are per-unit rather than
 * plural-rule driven: the dictionary author decides what each bucket reads like,
 * which is what makes a non-English locale read like it was written, not mapped.
 */
export function ago(iso, t, now = Date.now()) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '—';
  const seconds = Math.round((now - at) / 1000);
  if (Math.abs(seconds) < 10) return t('time.now');
  const direction = seconds < 0 ? 'time.in' : 'time.ago';
  const abs = Math.abs(seconds);
  for (const [limit, unit, divisor] of RELATIVE) {
    if (abs < limit) {
      const value = Math.max(1, Math.round(abs / divisor));
      return t(`${direction}.${unit}`, { value });
    }
  }
  return new Date(at).toLocaleDateString();
}

/** Absolute timestamp for a `title` attribute, so relative dates stay checkable. */
export function exact(iso) {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? new Date(at).toLocaleString() : String(iso ?? '');
}

/** Elapsed milliseconds as `1.2s` / `3m 04s`, for a running ingest. */
export function elapsed(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (n < 1000) return `${n}ms`;
  const seconds = n / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
