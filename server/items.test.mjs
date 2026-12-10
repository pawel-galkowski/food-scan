import assert from 'node:assert/strict';
import test from 'node:test';

import { guessedNames, normalizeItems } from './items.mjs';

// What the model hands us, minus whatever the case under test does not care about.
const item = (name, minCalories, maxCalories, extra = {}) => ({
  name,
  minCalories,
  maxCalories,
  ingredients: [],
  confidence: 0.8,
  ...extra,
});

// Reads as "name low-high", so a wrong merge or fold is visible in the failure.
const shape = (items) => items.map(({ name, minCalories, maxCalories }) => `${name} ${minCalories}-${maxCalories}`);

test('names what the model saw even when the calories were unusable', () => {
  // A coffee and a small pour of spirits have tiny ranges, so the estimate can come
  // back with names but nothing storable. The app still needs those names.
  assert.deepEqual(
    guessedNames([item('Iced coffee', undefined, undefined), { name: 'Whiskey' }, { name: '   ' }, null, 'rice']),
    ['Iced coffee', 'Whiskey'],
  );
  assert.deepEqual(guessedNames('not an array'), []);
  assert.deepEqual(guessedNames([{ name: 'Whiskey' }, { name: 'whiskey' }, { name: 'Coffee' }]), [
    'Whiskey',
    'Coffee',
  ]);
});

test('rejects items the app could not store', () => {
  assert.deepEqual(shape(normalizeItems([null, {}, 'rice', item('', 100, 200), item('Rice', undefined, 200)])), []);
  assert.deepEqual(shape(normalizeItems('not an array')), []);
});

test('keeps at most maxItemsPerScan items', () => {
  const plate = ['Apple', 'Banana', 'Carrot', 'Donut', 'Egg', 'Fig', 'Grape'].map((name) => item(name, 100, 200));
  assert.equal(normalizeItems(plate).length, 6);
});

test('unions the range of one dish the model described twice', () => {
  const merged = normalizeItems([
    item('Cheeseburger', 500, 700, { ingredients: ['bun', 'beef'], confidence: 0.6 }),
    item('Cheeseburger', 520, 720, { ingredients: ['cheese'], confidence: 0.9 }),
  ]);

  assert.deepEqual(shape(merged), ['Cheeseburger 500-720']);
  assert.deepEqual(merged[0].ingredients, ['bun', 'beef', 'cheese']);
  assert.equal(merged[0].confidence, 0.9);
});

test('keeps a side dish out of the dish it is served with', () => {
  // The bug the merge rule was rewritten for: "French Fries" must not be swallowed
  // by "Cheeseburger with French Fries" into one 300-900 kcal entry.
  assert.deepEqual(shape(normalizeItems([item('French Fries', 250, 400), item('Cheeseburger with French Fries', 600, 900)])), [
    'French Fries 250-400',
    'Cheeseburger with French Fries 600-900',
  ]);
});

test('merges a dish repeated with its side', () => {
  assert.deepEqual(shape(normalizeItems([item('Cheeseburger', 500, 700), item('Cheeseburger with French Fries', 600, 900)])), [
    'Cheeseburger with French Fries 500-900',
  ]);
});

test('merges a name the model extended with one descriptor', () => {
  assert.deepEqual(shape(normalizeItems([item('Grilled Chicken', 160, 240), item('Grilled Chicken Breast', 200, 300)])), [
    'Grilled Chicken Breast 160-300',
  ]);
  assert.deepEqual(shape(normalizeItems([item('Cheeseburger', 500, 700), item('Bacon Cheeseburger', 560, 780)])), [
    'Bacon Cheeseburger 500-780',
  ]);
});

test('merges a dish whose trimmings were listed after a comma', () => {
  assert.deepEqual(shape(normalizeItems([item('Caesar Salad', 200, 300), item('Caesar salad, chicken', 350, 450)])), [
    'Caesar salad, chicken 200-450',
  ]);
});

test('leaves different foods apart', () => {
  const plate = [item('Cheeseburger', 500, 700), item('French Fries', 250, 400), item('White Rice', 130, 200), item('Brown Rice', 140, 210)];

  assert.deepEqual(shape(normalizeItems(plate)), [
    'Cheeseburger 500-700',
    'French Fries 250-400',
    'White Rice 130-200',
    'Brown Rice 140-210',
  ]);
});

test('does not merge an ingredient into a dish that carries it as a side', () => {
  const plate = normalizeItems([
    item('Rice', 130, 200),
    item('Chicken with rice and beans and salsa', 300, 450),
    item('Chicken', 200, 280),
  ]);

  assert.deepEqual(shape(plate), ['Rice 130-200', 'Chicken with rice and beans and salsa 200-450']);
});

test('folds a condiment into its dish and keeps its calories', () => {
  assert.deepEqual(shape(normalizeItems([item('Cheeseburger', 500, 700), item('Ketchup', 15, 30)])), ['Cheeseburger 515-730']);
});

test('folds several condiments into the largest dish only', () => {
  const plate = normalizeItems([
    item('Grilled Salmon', 300, 400),
    item('Cheeseburger', 500, 700),
    item('Ketchup', 15, 30),
    item('Mayonnaise', 40, 60),
  ]);

  assert.deepEqual(shape(plate), ['Grilled Salmon 300-400', 'Cheeseburger 555-790']);
});

test('folds a dollop named after what it is made of', () => {
  const plate = normalizeItems([item('Baked Potato', 300, 400), item('Sour Cream', 30, 50), item('Sriracha', 10, 20)]);

  assert.deepEqual(shape(plate), ['Baked Potato 340-470']);
});

test('does not fold a dish that only mentions a condiment', () => {
  const plate = normalizeItems([
    item('Cheeseburger', 500, 700),
    item('Ketchup Chips', 80, 95),
    item('French Fries with Ketchup', 70, 90),
  ]);

  assert.deepEqual(shape(plate), ['Cheeseburger 500-700', 'Ketchup Chips 80-95', 'French Fries with Ketchup 70-90']);
});

test('leaves a small side that is not a condiment alone', () => {
  assert.deepEqual(shape(normalizeItems([item('Cheeseburger', 500, 700), item('Side Salad', 40, 60)])), [
    'Cheeseburger 500-700',
    'Side Salad 40-60',
  ]);
});

test('keeps a condiment when it is the only item', () => {
  assert.deepEqual(shape(normalizeItems([item('Ketchup', 15, 30)])), ['Ketchup 15-30']);
});

test('does not fold a condiment that is not small', () => {
  assert.deepEqual(shape(normalizeItems([item('Cheeseburger', 500, 700), item('Cheese Sauce', 150, 220)])), [
    'Cheeseburger 500-700',
    'Cheese Sauce 150-220',
  ]);
});

test('keeps calories inside the shared per-meal ceiling', () => {
  assert.deepEqual(shape(normalizeItems([item('Family Platter', 4950, 4990), item('Ketchup', 60, 80)])), [
    'Family Platter 5000-5000',
  ]);
});

test('keeps macros as non-negative whole grams', () => {
  const [entry] = normalizeItems([item('Rice', 100, 200, { protein: 3.6, carbs: -2, fat: 'abc' })]);
  assert.deepEqual([entry.protein, entry.carbs, entry.fat], [4, 0, 0]);
});

test('keeps the larger macro when merging duplicate dishes', () => {
  const [merged] = normalizeItems([
    item('Cheeseburger', 500, 700, { protein: 20, carbs: 30, fat: 10 }),
    item('Cheeseburger', 520, 720, { protein: 24, carbs: 28, fat: 12 }),
  ]);
  assert.deepEqual([merged.protein, merged.carbs, merged.fat], [24, 30, 12]);
});

test('folds condiment macros into the largest dish', () => {
  const plate = normalizeItems([
    item('Grilled Salmon', 300, 400, { protein: 30, carbs: 0, fat: 12 }),
    item('Cheeseburger', 500, 700, { protein: 25, carbs: 40, fat: 20 }),
    item('Ketchup', 15, 30, { protein: 0, carbs: 3, fat: 0 }),
  ]);
  const burger = plate.find((entry) => entry.name === 'Cheeseburger');
  assert.deepEqual([burger.protein, burger.carbs, burger.fat], [25, 43, 20]);
});
