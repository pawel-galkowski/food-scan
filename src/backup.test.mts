/// <reference types="node" />

import assert from 'node:assert/strict';
import test from 'node:test';

// The URL form is what Node's type stripping accepts for a .ts source; the cast keeps it typed.
const { buildBackup, parseBackup, mergeMeals, backupFileName, BackupUnreadableError } = (await import(
  new URL('./backup.ts', import.meta.url).href
)) as typeof import('./backup');

/** A saved meal as the app writes it. */
const meal = {
  id: 'a',
  name: 'Oatmeal',
  calories: 380,
  protein: 14,
  carbs: 58,
  fat: 9,
  portion: 1,
  date: '2026-12-08',
  createdAt: '2026-12-08T07:10:00.000Z',
  ingredients: ['oats', 'milk'],
  confidence: 0.9,
};

const later = { ...meal, id: 'b', name: 'Soup', createdAt: '2026-12-08T12:30:00.000Z' };

const goal = { calories: 2200, protein: 120, carbs: 250, fat: 70 };

const exportedAt = new Date('2026-12-09T08:00:00.000Z');

test('a backup reads back as the same meals, macros included', () => {
  const restored = parseBackup(buildBackup([meal, later], goal, exportedAt)).meals;

  assert.deepEqual(
    restored.map((item) => [item.id, item.name, item.calories, item.protein]),
    [
      ['a', 'Oatmeal', 380, 14],
      ['b', 'Soup', 380, 14],
    ],
  );
});

test('the goal travels with the log', () => {
  assert.deepEqual(parseBackup(buildBackup([meal], goal, exportedAt)).goal, goal);
});

test('a file without a goal restores no goal', () => {
  assert.equal(parseBackup(JSON.stringify([meal])).goal, null);
});

test('an unusable calorie goal is dropped, not half-read', () => {
  const file = JSON.stringify({ format: 'food-scan-log', version: 1, goal: { calories: 10 }, meals: [meal] });

  assert.equal(parseBackup(file).goal, null);
});

test('a macro goal out of range is dropped and the rest of the goal is kept', () => {
  const file = JSON.stringify({
    format: 'food-scan-log',
    version: 1,
    goal: { calories: 2200, protein: 5000, carbs: 250, fat: 70 },
    meals: [meal],
  });

  assert.deepEqual(parseBackup(file).goal, { calories: 2200, protein: null, carbs: 250, fat: 70 });
});

test('a bare list of meals reads as a backup', () => {
  assert.deepEqual(parseBackup(JSON.stringify([meal])).meals.map((item) => item.id), ['a']);
});

test('a file that is not JSON is refused', () => {
  assert.throws(() => parseBackup('not json at all'), BackupUnreadableError);
});

test('a file from a newer app version is refused, not half-read', () => {
  const newer = JSON.stringify({ format: 'food-scan-log', version: 2, meals: [meal] });

  assert.throws(
    () => parseBackup(newer),
    (error: unknown) => error instanceof BackupUnreadableError && /newer version/.test(error.message),
  );
});

test("another app's JSON is refused", () => {
  const foreign = JSON.stringify({ format: 'other-app', meals: [meal] });

  assert.throws(() => parseBackup(foreign), BackupUnreadableError);
});

test('a file without a meal list is refused', () => {
  assert.throws(() => parseBackup(JSON.stringify({ hello: 'world' })), BackupUnreadableError);
});

test('a broken record is dropped and the good ones are kept', () => {
  const broken = { ...meal, id: 'c', calories: 0 };
  const restored = parseBackup(JSON.stringify([meal, broken])).meals;

  assert.deepEqual(restored.map((item) => item.id), ['a']);
});

test('restore adds only the meals the log does not have', () => {
  const edited = { ...meal, name: 'Oatmeal with berries' };
  const { meals, added, skipped } = mergeMeals([edited], [meal, later]);

  assert.equal(added, 1);
  assert.equal(skipped, 1);
  // The log wins: a restore must not undo an edit made after the backup.
  assert.deepEqual(meals.map((item) => item.name), ['Oatmeal with berries', 'Soup']);
});

test('restore keeps the log in the order the meals were logged', () => {
  const { meals } = mergeMeals([later], [meal]);

  assert.deepEqual(meals.map((item) => item.id), ['a', 'b']);
});

test('the file name names the day of the export', () => {
  assert.equal(backupFileName(new Date(2026, 11, 9)), 'food-scan-log-2026-12-09.json');
});
