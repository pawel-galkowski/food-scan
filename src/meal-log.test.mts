/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

// The URL form is what Node's type stripping accepts for a .ts source; the cast keeps it typed.
const { parseMealLog, MealLogUnreadableError } = (await import(
  new URL('./meal-log.ts', import.meta.url).href
)) as typeof import('./meal-log');

/** A stored record as the app writes it, shaped as raw JSON. */
const stored = {
  id: 'a',
  name: 'Oatmeal',
  calories: 380,
  portion: 1,
  date: '2026-12-08',
  createdAt: '2026-12-08T07:10:00.000Z',
  ingredients: ['oats', 'milk'],
  confidence: 0.9,
};

test('reads a list back, sorted by the time it was logged', () => {
  const later = { ...stored, id: 'b', name: 'Soup', createdAt: '2026-12-08T12:30:00.000Z' };

  assert.deepEqual(
    parseMealLog(JSON.stringify([later, stored])).map((meal) => meal.name),
    ['Oatmeal', 'Soup'],
  );
});

test('defaults the portion a meal stored before portions existed', () => {
  const { portion, ...withoutPortion } = stored;

  assert.deepEqual(
    parseMealLog(JSON.stringify([withoutPortion])).map((meal) => meal.portion),
    [1],
  );
  assert.deepEqual(
    parseMealLog(JSON.stringify([{ ...stored, portion: 0.5 }])).map((meal) => meal.portion),
    [0.5],
  );
});

test('throws on a value that is not JSON, rather than looking like an empty log', () => {
  assert.throws(() => parseMealLog('[{ "id": '), MealLogUnreadableError);
});

test('throws when the stored value is JSON but not a meal list', () => {
  assert.throws(() => parseMealLog('{"meals": []}'), MealLogUnreadableError);
  assert.throws(() => parseMealLog('null'), MealLogUnreadableError);
});

test('drops records that would break the totals and keeps the good ones', () => {
  const impossibleDay = { ...stored, id: 'c', date: '2026-02-31', createdAt: '2026-02-01T08:00:00.000Z' };
  const zeroCalories = { ...stored, id: 'd', calories: 0, createdAt: '2026-02-02T08:00:00.000Z' };
  const noName = { ...stored, id: 'e', name: '  ', createdAt: '2026-02-03T08:00:00.000Z' };

  assert.deepEqual(
    parseMealLog(JSON.stringify([impossibleDay, zeroCalories, noName, stored])).map((meal) => meal.id),
    ['a'],
  );
});

test('defaults macros for entries stored before macros existed', () => {
  const { protein, carbs, fat, ...withoutMacros } = stored as { protein?: number; carbs?: number; fat?: number; [key: string]: unknown };

  const [meal] = parseMealLog(JSON.stringify([withoutMacros]));
  assert.deepEqual([meal.protein, meal.carbs, meal.fat], [0, 0, 0]);
});

test('normalizes stored macros and drops unusable values to zero', () => {
  const [meal] = parseMealLog(JSON.stringify([{ ...stored, protein: 12.4, carbs: -3, fat: 'abc' }]));
  assert.deepEqual([meal.protein, meal.carbs, meal.fat], [12, 0, 0]);
});
