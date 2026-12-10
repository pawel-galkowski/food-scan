import { createRequire } from 'node:module';

// Shared with the app at shared/limits.json so the two cannot drift apart.
const require = createRequire(import.meta.url);
const { minMealCalories, maxMealCalories, maxItemsPerScan } = require('../shared/limits.json');

// Matched against a dish's head word, so "Soy Sauce" and "Sour Cream" count.
const CONDIMENT_NAMES = new Set([
  'aioli',
  'butter',
  'cream',
  'dip',
  'dressing',
  'honey',
  'jam',
  'ketchup',
  'mayo',
  'mayonnaise',
  'mustard',
  'oil',
  'relish',
  'salsa',
  'sauce',
  'sriracha',
  'syrup',
  'vinegar',
]);

// Words that say nothing about what a dish is.
const NAME_FILLER = new Set(['a', 'an', 'the', 'of', 'some', 'side']);

// Words that introduce a dish's trimmings: in "Cheeseburger with French Fries" the
// fries are served with the dish, they do not name it.
const NAME_TRIMMINGS = new Set(['with', 'and', 'plus', 'on', 'in', 'served', 'topped']);

/** A calorie bound clamped into the shared per-meal range, or null. */
const clampCalories = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(Math.min(Math.max(numeric, minMealCalories), maxMealCalories));
};

/** A macro amount in grams: a finite, non-negative whole number, or 0 when the
 * model did not report one. Macros are reported as single values, not ranges. */
const clampMacro = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.round(numeric));
};

/** Drops an item the app could not store: no name, or a missing calorie range. */
function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null;

  const name = typeof value.name === 'string' ? value.name.trim().slice(0, 120) : '';
  const low = clampCalories(value.minCalories);
  const high = clampCalories(value.maxCalories);
  if (!name || low === null || high === null) return null;

  const ingredients = Array.isArray(value.ingredients)
    ? value.ingredients.filter((item) => typeof item === 'string').slice(0, 8)
    : [];
  const confidenceValue = Number(value.confidence);

  return {
    name,
    minCalories: Math.min(low, high),
    maxCalories: Math.max(low, high),
    protein: clampMacro(value.protein),
    carbs: clampMacro(value.carbs),
    fat: clampMacro(value.fat),
    ingredients,
    confidence: Number.isFinite(confidenceValue) ? Math.min(Math.max(confidenceValue, 0), 1) : 0,
  };
}

/** The words that name a dish, cut where its trimmings start: "Cheeseburger with
 * French Fries" -> [cheeseburger], "Caesar salad, chicken" -> [caesar, salad]. */
function dishWords(name) {
  const words = name
    .split(/[,;]/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const core = [];
  for (const word of words) {
    if (NAME_TRIMMINGS.has(word)) break;
    if (word.length > 1 && !NAME_FILLER.has(word)) {
      core.push(word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word);
    }
  }
  return core;
}

/** Two names are one dish when one adds nothing the other lacks: "Grilled Chicken"
 * starts "Grilled Chicken Breast", and "Bacon Cheeseburger" shares the head word of
 * "Cheeseburger". "French Fries" shares nothing, so it stays its own dish beside
 * "Cheeseburger with French Fries" instead of widening that dish's range. */
function isSameDish(left, right) {
  const [shorter, longer] = [dishWords(left.name), dishWords(right.name)].sort((a, b) => a.length - b.length);
  if (shorter.length === 0) return false;

  const startsSame = shorter.every((word, index) => longer[index] === word);
  const sameHead = shorter.at(-1) === longer.at(-1) && shorter.every((word) => longer.includes(word));
  return startsSame || sameHead;
}

/** Collapses several names for the same food into one item, so a dish the model
 * described twice cannot add its calories to the plate twice. The ranges are
 * unioned rather than summed: one burger stays one burger, however it is named. */
function mergeDuplicates(items) {
  const merged = [];

  for (const item of items) {
    const twin = merged.find((other) => isSameDish(other, item));
    if (!twin) {
      merged.push({ ...item });
      continue;
    }

    if (item.name.length > twin.name.length) twin.name = item.name;
    twin.minCalories = Math.min(twin.minCalories, item.minCalories);
    twin.maxCalories = Math.max(twin.maxCalories, item.maxCalories);
    twin.ingredients = [...new Set([...twin.ingredients, ...item.ingredients])].slice(0, 8);
    twin.confidence = Math.max(twin.confidence, item.confidence);
    // Keep the larger macro estimate so a value reported by either description
    // is not dropped when two names for the same dish are merged.
    twin.protein = Math.max(twin.protein ?? 0, item.protein ?? 0);
    twin.carbs = Math.max(twin.carbs ?? 0, item.carbs ?? 0);
    twin.fat = Math.max(twin.fat ?? 0, item.fat ?? 0);
  }

  return merged;
}

/** A small side like ketchup belongs to a dish, not to a log entry of its own. The
 * condiment has to be what the item is, so "Ketchup" folds but "Ketchup Chips" and
 * "Chips with Ketchup" stay dishes; so does anything big enough to be a dish. */
const isCondiment = (item) => item.maxCalories <= 100 && CONDIMENT_NAMES.has(dishWords(item.name).at(-1));

/** Folds condiment calories into the largest dish, so a smear of ketchup never
 * arrives in the app as its own entry but its calories still count. */
function foldCondiments(items) {
  const condiments = items.filter(isCondiment);
  const dishes = items.filter((item) => !isCondiment(item));
  if (condiments.length === 0 || dishes.length === 0) return items;

  const extraMin = condiments.reduce((total, item) => total + item.minCalories, 0);
  const extraMax = condiments.reduce((total, item) => total + item.maxCalories, 0);
  const extraProtein = condiments.reduce((total, item) => total + (item.protein ?? 0), 0);
  const extraCarbs = condiments.reduce((total, item) => total + (item.carbs ?? 0), 0);
  const extraFat = condiments.reduce((total, item) => total + (item.fat ?? 0), 0);
  const largest = dishes.reduce((first, item) => (item.maxCalories > first.maxCalories ? item : first));

  return dishes.map((item) =>
    item === largest
      ? {
          ...item,
          minCalories: Math.min(item.minCalories + extraMin, maxMealCalories),
          maxCalories: Math.min(item.maxCalories + extraMax, maxMealCalories),
          protein: (item.protein ?? 0) + extraProtein,
          carbs: (item.carbs ?? 0) + extraCarbs,
          fat: (item.fat ?? 0) + extraFat,
        }
      : item,
  );
}

/** The names the model reported, even when their calorie ranges were unusable. A
 * drink the estimate could not size is still worth naming: the app opens a typed
 * entry with that name instead of a blank field. */
export function guessedNames(rawItems) {
  const seen = new Set();
  const names = [];

  for (const value of Array.isArray(rawItems) ? rawItems : []) {
    if (!value || typeof value !== 'object') continue;
    const name = typeof value.name === 'string' ? value.name.trim().slice(0, 120) : '';
    if (!name || seen.has(name.toLowerCase())) continue;

    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length === maxItemsPerScan) break;
  }

  return names;
}

/** Turns the model's raw items into what the app offers: a few distinct foods,
 * with duplicate names merged and condiments folded into the dish they came with. */
export function normalizeItems(rawItems) {
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .map(normalizeItem)
    .filter(Boolean)
    .slice(0, maxItemsPerScan);

  return foldCondiments(mergeDuplicates(items));
}
