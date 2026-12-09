/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

// The URL form is what Node's type stripping accepts for a .ts source; the cast keeps it typed.
const { isDefaultGoal, goalAfterRestore, normalizeDailyGoal, normalizeMacroGoal } = (await import(
  new URL('./goals.ts', import.meta.url).href
)) as typeof import('./goals');

test('a daily goal is a whole number inside the supported range', () => {
  assert.equal(normalizeDailyGoal('2200'), 2200);
  assert.equal(normalizeDailyGoal(' 2400 '), 2400);
  assert.equal(normalizeDailyGoal(2199.6), 2200);
  assert.equal(normalizeDailyGoal(499), null);
  assert.equal(normalizeDailyGoal(10001), null);
  assert.equal(normalizeDailyGoal('abc'), null);
  assert.equal(normalizeDailyGoal(null), null);
});

test('a macro goal is a whole number of grams inside the supported range', () => {
  assert.equal(normalizeMacroGoal('120'), 120);
  assert.equal(normalizeMacroGoal(119.6), 120);
  assert.equal(normalizeMacroGoal(0), null);
  assert.equal(normalizeMacroGoal(1001), null);
  assert.equal(normalizeMacroGoal(''), null);
  assert.equal(normalizeMacroGoal(undefined), null);
  assert.equal(normalizeMacroGoal(Number.NaN), null);
});

const defaultGoal = { calories: 2200, protein: null, carbs: null, fat: null };

const phoneGoal = { calories: 1800, protein: 120, carbs: 200, fat: 60 };

const fileGoal = { calories: 2500, protein: 150, carbs: 280, fat: 80 };

test('the default goal is the goal a phone starts with', () => {
  assert.equal(isDefaultGoal(defaultGoal), true);
  // One field the user changed is enough to make the goal their own.
  assert.equal(isDefaultGoal({ ...defaultGoal, protein: 120 }), false);
  assert.equal(isDefaultGoal({ ...defaultGoal, calories: 1800 }), false);
});

test('a phone on the default goal takes the goal from the file', () => {
  assert.deepEqual(goalAfterRestore(defaultGoal, fileGoal), fileGoal);
});

test('a phone with its own goal keeps it through a restore', () => {
  assert.equal(goalAfterRestore(phoneGoal, fileGoal), null);
});

test('a file without a goal leaves the phone goal alone', () => {
  assert.equal(goalAfterRestore(defaultGoal, null), null);
  assert.equal(goalAfterRestore(phoneGoal, null), null);
});
