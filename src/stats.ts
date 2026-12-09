import type { Meal } from './types';

export type PeriodStats = {
  /** Calories logged inside the period up to today. */
  total: number;
  /** Days of the period that have already started (today included). */
  countedDays: number;
  loggedDays: number;
  averagePerDay: number;
};

export function caloriesByDay(meals: Meal[]): Record<string, number> {
  return meals.reduce<Record<string, number>>((totals, meal) => {
    // Defensive: an unusable value must never poison a day, week or month total.
    if (!Number.isFinite(meal.calories) || meal.calories <= 0) return totals;

    totals[meal.date] = (totals[meal.date] ?? 0) + meal.calories;
    return totals;
  }, {});
}

export type Macros = { protein: number; carbs: number; fat: number };

/** Grams of each macro logged per day, defaulting missing values to 0. */
export function macrosByDay(meals: Meal[]): Record<string, Macros> {
  return meals.reduce<Record<string, Macros>>((totals, meal) => {
    // Defensive: a non-finite macro must never poison a day total.
    const safe = (value: number | undefined) => (Number.isFinite(value) ? Math.max(0, value as number) : 0);
    const entry = totals[meal.date] ?? { protein: 0, carbs: 0, fat: 0 };
    entry.protein += safe(meal.protein);
    entry.carbs += safe(meal.carbs);
    entry.fat += safe(meal.fat);
    totals[meal.date] = entry;
    return totals;
  }, {});
}

export function periodStats(byDay: Record<string, number>, days: string[], todayKey: string): PeriodStats {
  const counted = days.filter((day) => day <= todayKey);
  const total = counted.reduce((sum, day) => sum + (byDay[day] ?? 0), 0);
  const loggedDays = counted.filter((day) => (byDay[day] ?? 0) > 0).length;

  return {
    total,
    countedDays: counted.length,
    loggedDays,
    averagePerDay: counted.length > 0 ? Math.round(total / counted.length) : 0,
  };
}
