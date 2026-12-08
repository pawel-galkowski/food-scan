import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { MAX_MEAL_CALORIES, normalizeCalories, stepPortion } from '../nutrition';
import { colors } from '../theme';
import type { Meal, MealEdit } from '../types';
import { SheetModal, fieldStyles } from './SheetModal';

type MealEditorProps = {
  meal: Meal;
  onCancel: () => void;
  onSave: (edit: MealEdit) => void;
};

/** Renames a saved meal, fixes its calories and records how many portions it
 * covered, without scanning the photo again. */
export function MealEditor({ meal, onCancel, onSave }: MealEditorProps) {
  const [name, setName] = useState(meal.name);
  const [calorieDraft, setCalorieDraft] = useState(String(meal.calories));
  const [portion, setPortion] = useState(meal.portion);
  const [error, setError] = useState<string | null>(null);

  const calories = normalizeCalories(calorieDraft);
  const perPortion = calories === null ? null : Math.round(calories / portion);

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
    onSave({ name: trimmed, calories, portion });
  };

  return (
    <SheetModal
      eyebrow="EDIT MEAL"
      title="Change this entry"
      description="Calories are the total for this entry; the portion count just records how much you ate."
      error={error}
      confirmLabel="Save changes"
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
      {meal.caloriesLow !== undefined && meal.caloriesHigh !== undefined ? (
        <Text style={styles.rangeHint}>
          Photo estimate: {meal.caloriesLow.toLocaleString()}–{meal.caloriesHigh.toLocaleString()} kcal. The
          saved total is the middle of that range.
        </Text>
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
  portionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  portionHint: { flex: 1, color: colors.muted, fontSize: 11, fontWeight: '600', paddingRight: 10 },
  rangeHint: { color: colors.muted, fontSize: 11, fontWeight: '600', lineHeight: 16, marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F3EE', alignItems: 'center', justifyContent: 'center' },
  stepGlyph: { color: colors.green, fontSize: 18, fontWeight: '700', lineHeight: 20 },
  portionValue: { color: colors.ink, fontWeight: '800', fontSize: 15, minWidth: 30, textAlign: 'center' },
});
