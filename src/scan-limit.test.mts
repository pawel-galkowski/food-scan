/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

// The URL form is what Node's type stripping accepts for a .ts source; the cast keeps it typed.
const { scanLimitFrom, waitLabel } = (await import(new URL('./scan-limit.ts', import.meta.url).href)) as typeof import('./scan-limit');

test('names a wait under a minute in seconds', () => {
  assert.equal(waitLabel(0), 'in a moment');
  assert.equal(waitLabel(1), 'in 1 second');
  assert.equal(waitLabel(45), 'in 45 seconds');
  // A negative wait is clock skew, not a reason to say "-3 seconds".
  assert.equal(waitLabel(-3), 'in a moment');
});

test('rounds the wait up to the minute that covers it', () => {
  // 100 ms left is still a wait, so it must not round down to "in a moment".
  assert.equal(waitLabel(59.6), 'in 1 minute');
  assert.equal(waitLabel(60), 'in 1 minute');
  assert.equal(waitLabel(90), 'in 2 minutes');
});

test('promotes a nearly full hour to the next hour', () => {
  assert.equal(waitLabel(3599), 'in 1 hour');
  assert.equal(waitLabel(3600), 'in 1 hour');
  assert.equal(waitLabel(3660), 'in 1 hour 1 minute');
  assert.equal(waitLabel(5400), 'in 1 hour 30 minutes');
});

test('reads a full day as hours', () => {
  assert.equal(waitLabel(86400), 'in 24 hours');
});

test('words a spent day as the daily limit', () => {
  const limit = scanLimitFrom('86400', { error: 'ignored', reason: 'day' });

  assert.equal(limit.title, 'Daily scan limit reached');
  assert.equal(limit.retryAfterSeconds, 86400);
  assert.match(limit.message, /in 24 hours\.$/);
});

test('words a burst limit with its own seconds', () => {
  const limit = scanLimitFrom('45', { error: 'ignored', reason: 'window' });

  assert.equal(limit.title, 'Scanning too fast');
  assert.equal(limit.retryAfterSeconds, 45);
  assert.match(limit.message, /in 45 seconds\.$/);
});

test('treats a body without a reason as the short limit', () => {
  // An older server sends only prose, which is exactly what the app must not show.
  const limit = scanLimitFrom('45', { error: 'Too many scans from this device.' });

  assert.equal(limit.title, 'Scanning too fast');
});

test('falls back when Retry-After is missing or unreadable', () => {
  assert.deepEqual(scanLimitFrom(null, null), {
    title: 'Scanning too fast',
    message: 'Scans are briefly limited to keep the analysis quota. You can scan again in a moment.',
    retryAfterSeconds: 0,
  });
  assert.equal(scanLimitFrom('soon', { reason: 'day' }).retryAfterSeconds, 0);
});
