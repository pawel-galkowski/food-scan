export type Meal = {
  id: string;
  name: string;
  /** Total calories for the entry, not per portion. */
  calories: number;
  /** Macros for the entry, in grams. Optional: older entries and hand-typed
   * ones may not carry them, and they default to 0 in totals. */
  protein?: number;
  carbs?: number;
  fat?: number;
  /** How many portions the entry covers, in half steps. */
  portion: number;
  /** Low and high end of the scanned estimate; dropped once calories are edited by hand. */
  caloriesLow?: number;
  caloriesHigh?: number;
  /** Local calendar day, formatted as YYYY-MM-DD. */
  date: string;
  /** ISO timestamp of when the meal was logged. */
  createdAt: string;
  ingredients: string[];
  confidence: number;
};

export type MealDraft = Omit<Meal, 'id' | 'createdAt' | 'date'> & { date?: string };

/** The fields a saved meal can be edited without scanning it again. */
export type MealEdit = Pick<Meal, 'name' | 'calories' | 'portion'> & {
  date?: string;
  protein?: number;
  carbs?: number;
  fat?: number;
};

export type Tab = 'scan' | 'calendar';
