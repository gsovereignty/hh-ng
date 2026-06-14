// src/lib/time.ts
// Relative timestamp formatter for channel row timestamps.
// Returns compact human-readable strings from a Date to the present.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * Format a Date as a compact relative-time string.
 *
 * Examples:
 *   < 60s   → "now"
 *   1–59m   → "5m"
 *   1–23h   → "2h"
 *   1–6d    → "3d"
 *   7+ days → "1w" (weeks)
 *   > 4 weeks → absolute date "Jun 14"
 */
export function formatRelativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();

  if (diff < MINUTE) {
    return 'now';
  }

  if (diff < HOUR) {
    const minutes = Math.floor(diff / MINUTE);
    return `${minutes}m`;
  }

  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR);
    return `${hours}h`;
  }

  if (diff < WEEK * 4) {
    const days = Math.floor(diff / DAY);
    if (days < 7) {
      return `${days}d`;
    }
    const weeks = Math.floor(diff / WEEK);
    return `${weeks}w`;
  }

  // Older than 4 weeks: show short date
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
