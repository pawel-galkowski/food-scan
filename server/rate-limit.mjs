const DAY_MS = 24 * 60 * 60 * 1000;

/** How long until the oldest slot leaves its window, in whole seconds. */
const waitFor = (oldest, windowMs, at) => Math.max(1, Math.ceil((oldest + windowMs - at) / 1000));

/** A scan limiter with two budgets per client: a short burst window and a day cap.
 *
 * The day cap is what stops a slow burn: ten scans a minute forever is still a
 * drained quota, while fifty in a rolling day is a realistic ceiling for one
 * person's meal log. Kept in memory: restarting the server clears the counts,
 * which is enough for a single-process dev service. `now` is injectable so both
 * windows can be exercised without waiting for real time to pass.
 */
export function createScanLimiter({
  windowMs = 60_000,
  maxRequests = 10,
  dayMs = DAY_MS,
  maxRequestsPerDay = 50,
  now = Date.now,
} = {}) {
  const requestsByClient = new Map();

  /** Records a request from this client, or reports which budget refused it. */
  return function takeScanSlot(client) {
    const at = now();
    const dayStart = at - dayMs;
    const history = (requestsByClient.get(client) ?? []).filter((time) => time > dayStart);

    const withinWindow = history.filter((time) => time > at - windowMs);
    if (withinWindow.length >= maxRequests) {
      requestsByClient.set(client, history);
      return { allowed: false, reason: 'window', retryAfterSeconds: waitFor(withinWindow[0], windowMs, at) };
    }

    if (history.length >= maxRequestsPerDay) {
      requestsByClient.set(client, history);
      return { allowed: false, reason: 'day', retryAfterSeconds: waitFor(history[0], dayMs, at) };
    }

    history.push(at);
    requestsByClient.set(client, history);

    // Forget clients that have gone quiet, so the map cannot grow without bound.
    if (requestsByClient.size > 500) {
      for (const [other, times] of requestsByClient) {
        if (times.every((time) => time <= dayStart)) requestsByClient.delete(other);
      }
    }

    return { allowed: true };
  };
}
