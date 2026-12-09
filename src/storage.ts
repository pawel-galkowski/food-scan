import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_DAILY_GOAL, NO_MACRO_GOALS, normalizeDailyGoal, normalizeMacroGoal, type MacroGoals } from './goals';
import { parseMealLog } from './meal-log';
import type { Meal } from './types';

const MEALS_KEY = 'food-scan:meals:v1';
/** Where a stored value that could not be parsed is copied, so the next save does
 * not destroy the only copy of a log the user may still recover by hand. */
const UNREADABLE_KEY = 'food-scan:meals:v1:unreadable';

export async function loadMeals(): Promise<Meal[]> {
  const raw = await AsyncStorage.getItem(MEALS_KEY);
  if (!raw) return [];

  try {
    return parseMealLog(raw);
  } catch (error) {
    // Rethrow instead of returning []: an unreadable log must not pass for a day
    // on which nothing was eaten.
    await AsyncStorage.setItem(UNREADABLE_KEY, raw).catch((storeError) =>
      console.warn('Could not set aside the unreadable meal log', storeError),
    );
    throw error;
  }
}

export async function saveMeals(meals: Meal[]): Promise<void> {
  await AsyncStorage.setItem(MEALS_KEY, JSON.stringify(meals));
}

const GOAL_KEY = 'food-scan:goal:v1';
const MACRO_GOALS_KEY = 'food-scan:macro-goals:v1';

export async function loadDailyGoal(): Promise<number> {
  const stored = await AsyncStorage.getItem(GOAL_KEY);
  return normalizeDailyGoal(stored) ?? DEFAULT_DAILY_GOAL;
}

export async function saveDailyGoal(goal: number): Promise<void> {
  await AsyncStorage.setItem(GOAL_KEY, String(goal));
}

/** The macro targets, with null for each macro the user left without one. A
 * stored value that cannot be read falls back to "no target" for that macro. */
export async function loadMacroGoals(): Promise<MacroGoals> {
  const raw = await AsyncStorage.getItem(MACRO_GOALS_KEY);
  if (!raw) return NO_MACRO_GOALS;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return NO_MACRO_GOALS;

    const stored = parsed as Record<string, unknown>;
    return {
      protein: normalizeMacroGoal(stored.protein),
      carbs: normalizeMacroGoal(stored.carbs),
      fat: normalizeMacroGoal(stored.fat),
    };
  } catch {
    return NO_MACRO_GOALS;
  }
}

export async function saveMacroGoals(goals: MacroGoals): Promise<void> {
  await AsyncStorage.setItem(MACRO_GOALS_KEY, JSON.stringify(goals));
}
