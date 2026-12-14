const compactFmt = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const intFmt = new Intl.NumberFormat('en-US');

export function compact(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  return compactFmt.format(value);
}

export function int(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  return intFmt.format(value);
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function toDate(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Snapshot dates are calendar dates, not instants: '2026-03-17' and the
 * midnight-UTC ISO the tenure pass emits both mean "17 Mar" everywhere.
 * Formatting those in local time would shift them a day early in the
 * Americas, so date-only values are pinned to UTC.
 */
function isCalendarDate(iso) {
  return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}(T00:00:00(\.\d{3})?Z)?$/.test(iso);
}

function dateOptions(iso, extra) {
  return isCalendarDate(iso) ? { ...extra, timeZone: 'UTC' } : extra;
}

/** "just now" / "4m ago" / "3h ago" / "2d ago" / "5w ago" / "3mo ago" / "1y ago" */
export function timeAgo(iso, nowMs = Date.now()) {
  const date = toDate(iso);
  if (!date) return '';
  const seconds = Math.floor((nowMs - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** "17 Mar 2026" */
export function fmtDate(iso) {
  const date = toDate(iso);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-US', dateOptions(iso, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })).format(date);
}

/** "17 Mar" */
export function fmtDateShort(iso) {
  const date = toDate(iso);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-US', dateOptions(iso, {
    day: 'numeric',
    month: 'short',
  })).format(date);
}

/** Repo age label: "6y on GitHub", "8mo on GitHub", "3w on GitHub", "5d on GitHub" */
export function repoAge(createdAt, nowMs = Date.now()) {
  const date = toDate(createdAt);
  if (!date) return '';
  const days = Math.floor((nowMs - date.getTime()) / 86400000);
  if (days < 1) return 'created today';
  if (days < 7) return `${days}d on GitHub`;
  if (days < 30) return `${Math.floor(days / 7)}w on GitHub`;
  if (days < 365) return `${Math.floor(days / 30)}mo on GitHub`;
  const years = days / 365;
  return `${years >= 10 ? Math.round(years) : years.toFixed(1).replace(/\.0$/, '')}y on GitHub`;
}

/** GitHub API reports repo size in KB. */
export function fmtSizeKb(sizeKb) {
  if (sizeKb === null || sizeKb === undefined) return '';
  if (sizeKb < 1024) return `${int(sizeKb)} KB`;
  return `${compact(sizeKb / 1024)} MB`;
}
