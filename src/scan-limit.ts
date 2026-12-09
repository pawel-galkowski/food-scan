/** A refused scan: the alert to show and the wait the server asked for. */
export type ScanLimit = {
  title: string;
  message: string;
  retryAfterSeconds: number;
};

const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;

/** Turns a wait in seconds into words a person can plan around: "in 5 minutes". */
export function waitLabel(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  if (total === 0) return 'in a moment';
  if (total < 60) return `in ${count(total, 'second')}`;
  if (total < 3600) {
    const minutes = Math.ceil(total / 60);
    return minutes === 60 ? 'in 1 hour' : `in ${count(minutes, 'minute')}`;
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.ceil((total - hours * 3600) / 60);
  if (minutes === 60) return `in ${count(hours + 1, 'hour')}`;
  if (minutes === 0) return `in ${count(hours, 'hour')}`;
  return `in ${count(hours, 'hour')} ${count(minutes, 'minute')}`;
}

/** The alert for a 429 from /analyze, read from its body and its Retry-After.
 *
 * The server names the budget that ran out, so a spent day is not reported as
 * scanning too fast; a server that predates that field reads as the short limit.
 */
export function scanLimitFrom(retryAfter: string | null, payload: unknown): ScanLimit {
  const isDaily = (payload as { reason?: unknown } | null)?.reason === 'day';
  const parsed = Number(retryAfter);
  const retryAfterSeconds = Number.isFinite(parsed) ? Math.max(0, Math.ceil(parsed)) : 0;
  const wait = waitLabel(retryAfterSeconds);

  return isDaily
    ? {
        title: 'Daily scan limit reached',
        message: `To make the analysis quota last, scans are limited per day. You can scan again ${wait}.`,
        retryAfterSeconds,
      }
    : {
        title: 'Scanning too fast',
        message: `Scans are briefly limited to keep the analysis quota. You can scan again ${wait}.`,
        retryAfterSeconds,
      };
}
