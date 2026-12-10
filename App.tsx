import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BackupContents } from './src/backup';
import { BackupSheet } from './src/components/BackupSheet';
import { GoalEditor } from './src/components/GoalEditor';
import { MealEditor } from './src/components/MealEditor';
import { toDayKey } from './src/date';
import { DEFAULT_DAILY_GOAL, NO_MACRO_GOALS, type MacroGoals } from './src/goals';
import { apiUrl } from './src/api';
import { normalizeCalories, normalizePortion } from './src/nutrition';
import { APP_VERSION } from './src/version';
import { checkForUpdate } from './src/updateCheck';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import {
  loadDailyGoal,
  loadMacroGoals,
  loadMeals,
  saveDailyGoal,
  saveMacroGoals,
  saveMeals,
} from './src/storage';
import { colors } from './src/theme';
import type { Meal, MealDraft, MealEdit, Tab } from './src/types';

const tabs: { key: Tab; label: string; glyph: string }[] = [
  { key: 'scan', label: 'Scan', glyph: '◎' },
  { key: 'calendar', label: 'Calendar', glyph: '▦' },
];

function Root() {
  const insets = useSafeAreaInsets();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('scan');
  const [dailyGoal, setDailyGoal] = useState(DEFAULT_DAILY_GOAL);
  /** Optional macro targets; null means the user set no target for that macro. */
  const [macroGoals, setMacroGoals] = useState<MacroGoals>(NO_MACRO_GOALS);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  /** The backup sheet: export the log to a file, or restore one. */
  const [isBackingUp, setIsBackingUp] = useState(false);
  /** The meal sheet: 'new' for a typed entry, a saved meal to edit, null when closed. */
  const [mealSheet, setMealSheet] = useState<Meal | 'new' | null>(null);
  /** The name a typed entry starts with: what a failed scan still recognised. */
  const [newMealName, setNewMealName] = useState('');
  /** The stored log could not be read; saying so keeps the empty screen from
   * claiming that nothing was logged. */
  const [logUnreadable, setLogUnreadable] = useState(false);
  const persistedRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    loadMeals()
      .then((stored) => {
        if (!active) return;
        persistedRef.current = JSON.stringify(stored);
        setMeals(stored);
      })
      .catch((error) => {
        if (!active) return;
        // Never let a failed read turn into an empty write that wipes the log,
        // and never let it pass for a log with nothing in it either.
        persistedRef.current = '[]';
        setLogUnreadable(true);
        console.warn('Could not read the meal log', error);
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });

    loadDailyGoal()
      .then((stored) => {
        if (active) setDailyGoal(stored);
      })
      .catch((error) => console.warn('Could not read the daily goal', error));

    loadMacroGoals()
      .then((stored) => {
        if (active) setMacroGoals(stored);
      })
      .catch((error) => console.warn('Could not read the macro goals', error));

    return () => {
      active = false;
    };
  }, []);

  // Tell an older install that a newer APK exists, so the user can update.
  useEffect(() => {
    let active = true;
    checkForUpdate(apiUrl, APP_VERSION).then((update) => {
      if (!active || !update) return;
      Alert.alert(
        'Update available',
        `Version ${update.version} is available. Update to get the latest fixes.`,
        [
          { text: 'Later', style: 'cancel' },
          {
            text: 'Download',
            onPress: () => {
              if (update.downloadUrl) Linking.openURL(update.downloadUrl).catch(() => {});
            },
          },
        ],
      );
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;

    const payload = JSON.stringify(meals);
    if (payload === persistedRef.current) return;

    persistedRef.current = payload;
    saveMeals(meals).catch((error) => {
      persistedRef.current = null;
      console.warn('Could not save the meal log', error);
    });
  }, [isLoaded, meals]);

  const addMeals = (drafts: MealDraft[]) => {
    const now = new Date();
    const usable = drafts.flatMap((draft): Meal[] => {
      // Last line of defence: never store a meal whose calories would poison the totals.
      const calories = normalizeCalories(draft.calories);
      const name = draft.name.trim();
      if (calories === null || name.length === 0) return [];

      return [
        {
          id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
          name,
          calories,
          portion: normalizePortion(draft.portion) ?? 1,
          date: draft.date ?? toDayKey(now),
          createdAt: now.toISOString(),
          protein: draft.protein ?? 0,
          carbs: draft.carbs ?? 0,
          fat: draft.fat ?? 0,
          ingredients: draft.ingredients,
          confidence: draft.confidence,
          // The scanned range is display metadata; the totals only use calories.
          caloriesLow: draft.caloriesLow,
          caloriesHigh: draft.caloriesHigh,
        },
      ];
    });

    if (usable.length === 0) return;
    setMeals((current) => [...current, ...usable]);
  };

  /** A typed meal has no photo range and no model estimate behind its calories.
   * Confidence is only shown for a fresh scan; 1 keeps a typed entry out of any
   * low-confidence filtering later, while the stored record still needs a number. */
  const addMealByHand = (edit: MealEdit) => {
    addMeals([{ ...edit, ingredients: [], confidence: 1, date: edit.date }]);
  };

  const removeMeal = (id: string) => {
    setMeals((current) => current.filter((meal) => meal.id !== id));
  };

  const editMeal = (id: string, edit: MealEdit) => {
    // Same guard as addMeal: an edit must never store a value that breaks totals.
    const calories = normalizeCalories(edit.calories);
    const name = edit.name.trim();
    if (calories === null || name.length === 0) return;

    setMeals((current) =>
      current.map((meal) =>
        meal.id === id
          ? {
              ...meal,
              name,
              calories,
              portion: normalizePortion(edit.portion) ?? meal.portion,
              // A hand-typed calorie count replaces the scanned range instead of sitting inside it.
              caloriesLow: calories === meal.calories ? meal.caloriesLow : undefined,
              caloriesHigh: calories === meal.calories ? meal.caloriesHigh : undefined,
              ...(edit.date ? { date: edit.date } : {}),
              // An emptied field arrives as undefined (see MealEditor); store it as
              // 0 so clearing actually removes the value instead of keeping it.
              protein: edit.protein ?? 0,
              carbs: edit.carbs ?? 0,
              fat: edit.fat ?? 0,
            }
          : meal,
      ),
    );
  };

  const updateGoal = (goal: number, macros: MacroGoals) => {
    setDailyGoal(goal);
    setMacroGoals(macros);
    setIsEditingGoal(false);
    saveDailyGoal(goal).catch((error) => console.warn('Could not save the daily goal', error));
    saveMacroGoals(macros).catch((error) => console.warn('Could not save the macro goals', error));
  };

  /** A restore brings the log and, when the file has one, the goal with it. */
  const restoreLog = ({ meals: restored, goal }: BackupContents) => {
    setMeals(restored);
    if (!goal) return;

    const { calories, ...macros } = goal;
    setDailyGoal(calories);
    setMacroGoals(macros);
    saveDailyGoal(calories).catch((error) => console.warn('Could not save the daily goal', error));
    saveMacroGoals(macros).catch((error) => console.warn('Could not save the macro goals', error));
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.sheet}>
        {isLoaded ? (
          tab === 'scan' ? (
            <ScanScreen
              meals={meals}
              dailyGoal={dailyGoal}
              macroGoals={macroGoals}
              onAddMeals={addMeals}
              onRemoveMeal={removeMeal}
              onEditMeal={setMealSheet}
              onEditGoal={() => setIsEditingGoal(true)}
              onAddManual={(nameHint) => {
                setNewMealName(nameHint ?? '');
                setMealSheet('new');
              }}
              onBackUp={() => setIsBackingUp(true)}
            />
          ) : (
            <CalendarScreen
              meals={meals}
              dailyGoal={dailyGoal}
              onRemoveMeal={removeMeal}
              onEditMeal={setMealSheet}
              onEditGoal={() => setIsEditingGoal(true)}
            />
          )
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.ink} />
            <Text style={styles.loadingText}>Loading your meal log…</Text>
          </View>
        )}

        {isEditingGoal ? (
          <GoalEditor
            goal={dailyGoal}
            macroGoals={macroGoals}
            onCancel={() => setIsEditingGoal(false)}
            onSave={updateGoal}
          />
        ) : null}

        {isBackingUp ? (
          <BackupSheet
            meals={meals}
            goal={{ calories: dailyGoal, ...macroGoals }}
            onRestore={restoreLog}
            onClose={() => setIsBackingUp(false)}
          />
        ) : null}

        {mealSheet ? (
          <MealEditor
            meal={mealSheet === 'new' ? undefined : mealSheet}
            initialName={mealSheet === 'new' ? newMealName : undefined}
            onCancel={() => setMealSheet(null)}
            onSave={(edit) => {
              if (mealSheet === 'new') addMealByHand(edit);
              else editMeal(mealSheet.id, edit);
              setMealSheet(null);
            }}
          />
        ) : null}

        {logUnreadable ? (
          <Text style={styles.logWarning}>
            Your saved meal log could not be read, so earlier meals are not shown. A copy of the unreadable data was
            set aside, and new entries save as usual.
          </Text>
        ) : null}

        <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {tabs.map((item) => {
            const isActive = item.key === tab;
            return (
              <Pressable
                key={item.key}
                style={[styles.tabButton, isActive && styles.tabButtonActive]}
                onPress={() => setTab(item.key)}
              >
                <Text style={[styles.tabGlyph, isActive && styles.tabGlyphActive]}>{item.glyph}</Text>
                <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  sheet: { flex: 1, backgroundColor: colors.cream, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  logWarning: {
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F7E7D6',
    color: '#8A4B22',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    paddingTop: 10,
    paddingHorizontal: 16,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#E6E4DC',
    backgroundColor: colors.cream,
  },
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 14 },
  tabButtonActive: { backgroundColor: '#ECE9E0' },
  tabGlyph: { color: colors.faint, fontSize: 18, lineHeight: 22 },
  tabGlyphActive: { color: colors.ink },
  tabLabel: { color: colors.faint, fontSize: 11, fontWeight: '800', marginTop: 2 },
  tabLabelActive: { color: colors.ink },
});
