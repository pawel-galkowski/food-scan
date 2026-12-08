/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import { createScanLimiter } from './rate-limit.mjs';

/** A limiter whose clock the test controls, in seconds. */
function limiterAt(startSeconds = 0, options = {}) {
  let clock = startSeconds * 1000;
  const take = createScanLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    now: () => clock,
    ...options,
  });

  return {
    take: (client = '10.0.2.2') => take(client),
    at: (seconds) => {
      clock = seconds * 1000;
    },
  };
}

test('allows the configured number of scans, then refuses', () => {
  const limiter = limiterAt();

  assert.equal(limiter.take().allowed, true);
  assert.equal(limiter.take().allowed, true);
  assert.equal(limiter.take().allowed, false);
});

test('reports when the oldest scan leaves the window', () => {
  const limiter = limiterAt();

  limiter.take(); // t = 0
  limiter.at(20);
  limiter.take(); // t = 20

  // The refusal waits for the t = 0 scan, not for the newest one.
  limiter.at(25);
  assert.deepEqual(limiter.take(), { allowed: false, retryAfterSeconds: 35 });
});

test('slides the window instead of resetting it in blocks', () => {
  const limiter = limiterAt();

  limiter.take(); // t = 0
  limiter.at(30);
  limiter.take(); // t = 30

  // At t = 61 only the t = 0 scan has expired, so one more scan fits.
  limiter.at(61);
  assert.equal(limiter.take().allowed, true);

  assert.equal(limiter.take().allowed, false);
});

test('counts each client separately', () => {
  const limiter = limiterAt();

  limiter.take('192.168.1.20');
  limiter.take('192.168.1.20');

  assert.equal(limiter.take('192.168.1.20').allowed, false);
  assert.equal(limiter.take('192.168.1.21').allowed, true);
});

test('never asks for a fraction of a second', () => {
  const limiter = limiterAt(0, { maxRequests: 1 });
  limiter.take(); // t = 0

  // 100 ms left rounds up to one second rather than to zero.
  limiter.at(59.9);
  assert.deepEqual(limiter.take(), { allowed: false, retryAfterSeconds: 1 });
});
