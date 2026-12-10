import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';

import { fromDayKey, toDayKey } from '../date';
import { MAX_MEAL_CALORIES, normalizeCalories, normalizeMacro, stepPortion } from '../nutrition';
import { colors } from '../theme';
import type { Meal, MealEdit } from '../types';
import { SheetModal, fieldStyles } from './SheetModal';

type MealEditorProps = {
  /** The saved entry being changed; omit it to log a meal typed by hand. */
  meal?: Meal;
  /** A name to start a typed entry with, such as what a failed scan recognised. */
  initialName?: string;
  onCancel: () => void;
  onSave: (edit: MealEdit) => void;
};

/** Renames a saved meal, fixes its calories and records how many portions it
 * covered, without scanning the photo again. With no meal supplied it is the
 * way to log a meal at all: a spent scan limit or an unreachable server should
 * not cost the day's entry. */
export function MealEditor({ meal, initialName, onCancel, onSave }: MealEditorProps) {
  const isNew = meal === undefined;
  const [name, setName] = useState(meal?.name ?? initialName ?? '');
  const [calorieDraft, setCalorieDraft] = useState(meal ? String(meal.calories) : '');
  const [portion, setPortion] = useState(meal?.portion ?? 1);
  const [proteinDraft, setProteinDraft] = useState(meal?.protein != null ? String(meal.protein) : '');
  const [carbsDraft, setCarbsDraft] = useState(meal?.carbs != null ? String(meal.carbs) : '');
  const [fatDraft, setFatDraft] = useState(meal?.fat != null ? String(meal.fat) : '');
  const [date, setDate] = useState(meal ? fromDayKey(meal.date) : new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calories = normalizeCalories(calorieDraft);
  const perPortion = calories === null ? null : Math.round(calories / portion);
  const scannedLow = meal?.caloriesLow;
  const scannedHigh = meal?.caloriesHigh;

  const copy = isNew
    ? {
        eyebrow: 'MANUAL ENTRY',
        title: 'Add a meal by hand',
        description: "No photo needed: name the meal, type the calories and pick the day. It joins your log like a scan.",
        confirmLabel: 'Add to log',
      }
    : {
        eyebrow: 'EDIT MEAL',
        title: 'Change this entry',
        description: 'Calories are the total for this entry; the portion count just records how much you ate.',
        confirmLabel: 'Save changes',
      };

  const save = () => {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setError('Enter a name for this meal.');
      return;
    }
    if (calories === null) {
      setError(`Enter a whole number from 1 to ${MAX_MEAL_CALORIES.toLocaleString()} kcal.`);
      return;
    }

    // Macros are optional extras: a blank field stays unset so a scanned meal
    // keeps its estimate, while a typed 0 is stored as 0.
    const protein = proteinDraft.trim() === '' ? undefined : normalizeMacro(proteinDraft);
    const carbs = carbsDraft.trim() === '' ? undefined : normalizeMacro(carbsDraft);
    const fat = fatDraft.trim() === '' ? undefined : normalizeMacro(fatDraft);
    if (protein === null || carbs === null || fat === null) {
      setError('Enter whole grams (0 or more) for macros, or leave them blank.');
      return;
    }

    onSave({
      name: trimmed,
      calories,
      portion,
      protein,
      carbs,
      fat,
      ...(isNew ? { date: toDayKey(date) } : {}),
    });
  };

  return (
    <SheetModal
      {...copy}
      error={error}
      onCancel={onCancel}
      onConfirm={save}
    >
      <Text style={fieldStyles.label}>Meal name</Text>
      <TextInput
        style={fieldStyles.textInput}
        value={name}
        onChangeText={(text) => {
          setName(text);
          setError(null);
        }}
        maxLength={120}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Meal name"
      />

      <Text style={fieldStyles.label}>Total calories</Text>
      <View style={fieldStyles.numberRow}>
        <TextInput
          style={fieldStyles.numberInput}
          value={calorieDraft}
          onChangeText={(text) => {
            setCalorieDraft(text);
            setError(null);
          }}
          keyboardType="number-pad"
          maxLength={5}
          selectTextOnFocus
          accessibilityLabel="Total calories"
        />
        <Text style={fieldStyles.unit}>kcal</Text>
      </View>
      {scannedLow !== undefined && scannedHigh !== undefined ? (
        <Text style={styles.rangeHint}>
          Photo estimate: {scannedLow.toLocaleString()}–{scannedHigh.toLocaleString()} kcal. The
          saved total is the middle of that range.
        </Text>
      ) : null}

      <Text style={fieldStyles.label}>Macros (grams, optional)</Text>
      <View style={styles.macroRow}>
        <View style={styles.macroField}>
          <Text style={styles.macroLabel}>Protein</Text>
          <View style={fieldStyles.numberRow}>
            <TextInput
              style={fieldStyles.numberInput}
              value={proteinDraft}
              onChangeText={(text) => {
                setProteinDraft(text);
                setError(null);
              }}
              keyboardType="number-pad"
              maxLength={4}
              selectTextOnFocus
              accessibilityLabel="Protein grams"
            />
            <Text style={fieldStyles.unit}>g</Text>
          </View>
        </View>
        <View style={styles.macroField}>
          <Text style={styles.macroLabel}>Carbs</Text>
          <View style={fieldStyles.numberRow}>
            <TextInput
              style={fieldStyles.numberInput}
              value={carbsDraft}
              onChangeText={(text) => {
                setCarbsDraft(text);
                setError(null);
              }}
              keyboardType="number-pad"
              maxLength={4}
              selectTextOnFocus
              accessibilityLabel="Carbs grams"
            />
            <Text style={fieldStyles.unit}>g</Text>
          </View>
        </View>
        <View style={styles.macroField}>
          <Text style={styles.macroLabel}>Fat</Text>
          <View style={fieldStyles.numberRow}>
            <TextInput
              style={fieldStyles.numberInput}
              value={fatDraft}
              onChangeText={(text) => {
                setFatDraft(text);
                setError(null);
              }}
              keyboardType="number-pad"
              maxLength={4}
              selectTextOnFocus
              accessibilityLabel="Fat grams"
            />
            <Text style={fieldStyles.unit}>g</Text>
          </View>
        </View>
      </View>

      {isNew ? (
        <>
          <Text style={fieldStyles.label}>Date</Text>
          <Pressable
            style={styles.dateButton}
            onPress={() => setShowDatePicker(true)}
            accessibilityRole="button"
            accessibilityLabel="Choose date"
          >
            <Text style={styles.dateText}>
              {date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
            </Text>
          </Pressable>
          {showDatePicker ? (
            <DateTimePicker
              value={date}
              mode="date"
              display="default"
              maximumDate={new Date()}
              onValueChange={(event, selected) => {
                if (selected) setDate(selected);
                if (Platform.OS !== 'ios') setShowDatePicker(false);
              }}
              onDismiss={() => setShowDatePicker(false)}
            />
          ) : null}
          {showDatePicker && Platform.OS === 'ios' ? (
            <Pressable style={styles.doneButton} onPress={() => setShowDatePicker(false)}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      <Text style={fieldStyles.label}>Portions</Text>
      <View style={styles.portionRow}>
        <Text style={styles.portionHint}>
          {perPortion !== null && portion !== 1 ? `≈ ${perPortion.toLocaleString()} kcal per portion` : ''}
        </Text>
        <View style={styles.stepper}>
          <Pressable
            style={styles.stepButton}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Fewer portions"
            onPress={() => setPortion(stepPortion(portion, -0.5))}
          >
            <Text style={styles.stepGlyph}>-</Text>
          </Pressable>
          <Text style={styles.portionValue}>{portion}x</Text>
          <Pressable
            style={styles.stepButton}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="More portions"
            onPress={() => setPortion(stepPortion(portion, 0.5))}
          >
            <Text style={styles.stepGlyph}>+</Text>
          </Pressable>
        </View>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  dateButton: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dateText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  doneButton: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12 },
  doneText: { color: colors.green, fontSize: 13, fontWeight: '800' },
  portionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  portionHint: { flex: 1, color: colors.muted, fontSize: 11, fontWeight: '600', paddingRight: 10 },
  macroRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  macroField: { flex: 1 },
  macroLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', marginBottom: 4, letterSpacing: 0.6 },
  rangeHint: { color: colors.muted, fontSize: 11, fontWeight: '600', lineHeight: 16, marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F3EE', alignItems: 'center', justifyContent: 'center' },
  stepGlyph: { color: colors.green, fontSize: 18, fontWeight: '700', lineHeight: 20 },
  portionValue: { color: colors.ink, fontWeight: '800', fontSize: 15, minWidth: 30, textAlign: 'center' },
});
