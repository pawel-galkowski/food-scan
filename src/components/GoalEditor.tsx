import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import {
  MAX_DAILY_GOAL,
  MAX_MACRO_GOAL,
  MIN_DAILY_GOAL,
  MIN_MACRO_GOAL,
  normalizeDailyGoal,
  normalizeMacroGoal,
  type MacroGoals,
} from '../goals';
import { colors } from '../theme';
import { SheetModal, fieldStyles } from './SheetModal';

type GoalEditorProps = {
  goal: number;
  macroGoals: MacroGoals;
  onCancel: () => void;
  onSave: (goal: number, macroGoals: MacroGoals) => void;
};

/** A macro field as the user left it: null for an empty field (no target) and
 * undefined for a value that is not a usable target. */
const readMacroField = (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  return normalizeMacroGoal(text) ?? undefined;
};

export function GoalEditor({ goal, macroGoals, onCancel, onSave }: GoalEditorProps) {
  const [draft, setDraft] = useState(String(goal));
  const [proteinDraft, setProteinDraft] = useState(macroGoals.protein === null ? '' : String(macroGoals.protein));
  const [carbsDraft, setCarbsDraft] = useState(macroGoals.carbs === null ? '' : String(macroGoals.carbs));
  const [fatDraft, setFatDraft] = useState(macroGoals.fat === null ? '' : String(macroGoals.fat));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const next = normalizeDailyGoal(draft);
    if (next === null) {
      setError(`Enter a whole number from ${MIN_DAILY_GOAL} to ${MAX_DAILY_GOAL.toLocaleString()} kcal.`);
      return;
    }

    // Macro goals are optional: a blank field means no target for that macro.
    const protein = readMacroField(proteinDraft);
    const carbs = readMacroField(carbsDraft);
    const fat = readMacroField(fatDraft);
    if (protein === undefined || carbs === undefined || fat === undefined) {
      setError(`Enter whole grams from ${MIN_MACRO_GOAL} to ${MAX_MACRO_GOAL} for a macro goal, or leave it empty.`);
      return;
    }

    onSave(next, { protein, carbs, fat });
  };

  const macroFields = [
    { label: 'Protein', value: proteinDraft, set: setProteinDraft },
    { label: 'Carbs', value: carbsDraft, set: setCarbsDraft },
    { label: 'Fat', value: fatDraft, set: setFatDraft },
  ];

  return (
    <SheetModal
      eyebrow="DAILY GOAL"
      title="How much do you aim for?"
      description="Drives today's progress and the calendar colours. Macro goals are optional and show as progress on the Scan screen."
      error={error}
      confirmLabel="Save goal"
      onCancel={onCancel}
      onConfirm={save}
    >
      <Text style={fieldStyles.label}>Daily calories</Text>
      <View style={fieldStyles.numberRow}>
        <TextInput
          style={fieldStyles.numberInput}
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            setError(null);
          }}
          keyboardType="number-pad"
          maxLength={5}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={save}
          accessibilityLabel="Daily calorie goal"
        />
        <Text style={fieldStyles.unit}>kcal / day</Text>
      </View>

      <Text style={fieldStyles.label}>Macro goals (grams, optional)</Text>
      <View style={styles.macroRow}>
        {macroFields.map((field) => (
          <View style={styles.macroField} key={field.label}>
            <Text style={styles.macroLabel}>{field.label}</Text>
            <View style={fieldStyles.numberRow}>
              <TextInput
                style={fieldStyles.numberInput}
                value={field.value}
                onChangeText={(text) => {
                  field.set(text);
                  setError(null);
                }}
                keyboardType="number-pad"
                maxLength={4}
                selectTextOnFocus
                accessibilityLabel={`${field.label} goal in grams`}
              />
              <Text style={fieldStyles.unit}>g</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.hint}>Leave a field empty to track that macro without a target.</Text>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  macroRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  macroField: { flex: 1 },
  macroLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', marginBottom: 4, letterSpacing: 0.6 },
  hint: { color: colors.muted, fontSize: 11, fontWeight: '600', lineHeight: 16, marginTop: 8 },
});
