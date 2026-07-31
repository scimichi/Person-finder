/** Formatting helpers shared by the list and map screens. */

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'No location yet';

  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));

  if (seconds < 45) return 'Just now';
  if (seconds < 90) return '1 min ago';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 7200) return '1 hr ago';
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hrs ago`;
  if (seconds < 172800) return 'Yesterday';
  return `${Math.round(seconds / 86400)} days ago`;
}

/**
 * A fix older than this means the phone is off, offline, or sharing is paused —
 * the UI greys the person out rather than implying the stale dot is live.
 */
export const STALE_AFTER_MS = 15 * 60 * 1000;

export function isStale(iso: string | null | undefined): boolean {
  if (!iso) return true;
  return Date.now() - new Date(iso).getTime() > STALE_AFTER_MS;
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Renders a Finder ID as "ABC-D234" — easier to read out over the phone. */
export function prettyFinderId(id: string | null | undefined): string {
  if (!id) return '·······';
  return `${id.slice(0, 3)}-${id.slice(3)}`;
}

export function formatSpeed(metersPerSecond: number | null | undefined): string | null {
  if (metersPerSecond == null || metersPerSecond < 0.7) return null;
  const kmh = Math.round(metersPerSecond * 3.6);
  if (kmh < 2) return null;
  return `${kmh} km/h`;
}

export function formatAccuracy(meters: number | null | undefined): string | null {
  if (meters == null) return null;
  return `±${Math.round(meters)} m`;
}
