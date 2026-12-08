import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { MAX_DAILY_GOAL, MIN_DAILY_GOAL, normalizeDailyGoal } from '../storage';
import { SheetModal, fieldStyles } from './SheetModal';

type GoalEditorProps = {
  goal: number;
  onCancel: () => void;
  onSave: (goal: number) => void;
};

export function GoalEditor({ goal, onCancel, onSave }: GoalEditorProps) {
  const [draft, setDraft] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const next = normalizeDailyGoal(draft);
    if (next === null) {
      setError(`Enter a whole number from ${MIN_DAILY_GOAL} to ${MAX_DAILY_GOAL.toLocaleString()} kcal.`);
      return;
    }
    onSave(next);
  };

  return (
    <SheetModal
      eyebrow="DAILY GOAL"
      title="How much do you aim for?"
      description="Drives today's progress and the calendar colours. You can change it whenever you like."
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
    </SheetModal>
  );
}
