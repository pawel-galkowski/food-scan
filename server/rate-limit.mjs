/** A sliding-window scan limiter with one budget per client key.
 *
 * Kept in memory: restarting the server clears the counts, which is enough for a
 * single-process dev service. `now` is injectable so the window can be exercised
 * without waiting for real time to pass.
 */
export function createScanLimiter({ windowMs = 60_000, maxRequests = 10, now = Date.now } = {}) {
  const requestsByClient = new Map();

  /** Records a request from this client, or reports how long until it may retry. */
  return function takeScanSlot(client) {
    const at = now();
    const windowStart = at - windowMs;
    const recent = (requestsByClient.get(client) ?? []).filter((time) => time > windowStart);

    if (recent.length >= maxRequests) {
      requestsByClient.set(client, recent);
      const retryAfterMs = recent[0] + windowMs - at;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
    }

    recent.push(at);
    requestsByClient.set(client, recent);

    // Forget clients that have gone quiet, so the map cannot grow without bound.
    if (requestsByClient.size > 500) {
      for (const [other, times] of requestsByClient) {
        if (times.every((time) => time <= windowStart)) requestsByClient.delete(other);
      }
    }

    return { allowed: true };
  };
}
