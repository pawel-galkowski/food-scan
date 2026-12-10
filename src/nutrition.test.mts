/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

import type { MealDraft } from './types';

// The URL form is what Node's type stripping accepts for a .ts source; the cast keeps it typed.
const { guessedNameHint, normalizeMacro, scaleEstimate } = (await import(
  new URL('./nutrition.ts', import.meta.url).href
)) as typeof import('./nutrition');

/** One scanned item as the app holds it: 500–700 kcal, midpoint 600, one portion. */
const burger: MealDraft = {
  name: 'Cheeseburger',
  calories: 600,
  caloriesLow: 500,
  caloriesHigh: 700,
  portion: 1,
  ingredients: ['bun', 'beef'],
  confidence: 0.8,
};

const numbers = (item: MealDraft | null) =>
  item && [item.calories, item.caloriesLow, item.caloriesHigh, item.portion];

test('joins the names a failed scan recognised into one field', () => {
  assert.equal(guessedNameHint(['Iced coffee', ' Whiskey ']), 'Iced coffee, Whiskey');
  assert.equal(guessedNameHint(['Coffee', '', 42, null]), 'Coffee');
  assert.equal(guessedNameHint([]), '');
  assert.equal(guessedNameHint(undefined), '');
  assert.equal(guessedNameHint('Coffee'), '');
});

test('scales the range and the midpoint together', () => {
  const doubled = scaleEstimate(burger, 2);

  // A 2x entry that keeps 500–700 would claim two portions at one portion's range.
  assert.deepEqual(numbers(doubled), [1200, 1000, 1400, 2]);
  assert.equal(doubled?.name, 'Cheeseburger');
  assert.deepEqual(doubled?.ingredients, ['bun', 'beef']);
});

test('scales a half portion the same way', () => {
  assert.deepEqual(numbers(scaleEstimate(burger, 0.5)), [300, 250, 350, 0.5]);
});

test('falls back to the midpoint when the item has no range', () => {
  const noRange: MealDraft = { ...burger, caloriesLow: undefined, caloriesHigh: undefined };

  assert.deepEqual(numbers(scaleEstimate(noRange, 0.5)), [300, 300, 300, 0.5]);
});

test('holds the high end at the ceiling instead of dropping it', () => {
  const big: MealDraft = { ...burger, calories: 2400, caloriesLow: 2200, caloriesHigh: 2600 };

  // Only the high end (5,200) passes 5,000, so the entry saves with a clipped range.
  assert.deepEqual(numbers(scaleEstimate(big, 2)), [4800, 4400, 5000, 2]);
});

test('refuses a portion that would break the per-entry limit', () => {
  const platter: MealDraft = { ...burger, calories: 4000, caloriesLow: 3800, caloriesHigh: 4200 };

  assert.equal(scaleEstimate(platter, 2), null);
  // The limit applies to the scaled number, not the scanned one.
  assert.deepEqual(numbers(scaleEstimate(platter, 1)), [4000, 3800, 4200, 1]);
});

test('normalizes a macro to a non-negative whole gram', () => {
  assert.equal(normalizeMacro(3.6), 4);
  assert.equal(normalizeMacro('2'), 2);
  assert.equal(normalizeMacro(0), 0);
  assert.equal(normalizeMacro(-1), null);
  assert.equal(normalizeMacro('abc'), null);
  assert.equal(normalizeMacro(Number.POSITIVE_INFINITY), null);
  assert.equal(normalizeMacro(null), null);
});

test('scales macros with the chosen portion', () => {
  const item: MealDraft = {
    ...burger,
    protein: 20,
    carbs: 30,
    fat: 10,
  };

  const scaled = scaleEstimate(item, 2);
  assert.deepEqual([scaled?.protein, scaled?.carbs, scaled?.fat], [40, 60, 20]);
  assert.deepEqual([scaleEstimate(item, 0.5)?.protein, scaleEstimate(item, 0.5)?.carbs, scaleEstimate(item, 0.5)?.fat], [10, 15, 5]);
});

test('keeps a missing macro at zero when scaling', () => {
  const item: MealDraft = { ...burger };
  const scaled = scaleEstimate(item, 2);
  assert.deepEqual([scaled?.protein, scaled?.carbs, scaled?.fat], [0, 0, 0]);
});
