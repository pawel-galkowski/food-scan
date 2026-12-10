import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { apiUrl } from '../api';
import { toDayKey } from '../date';
import type { MacroGoals } from '../goals';
import { MAX_MEAL_CALORIES, guessedNameHint, normalizeEstimate, scaleEstimate, stepPortion } from '../nutrition';
import { scanLimitFrom } from '../scan-limit';
import { colors } from '../theme';
import { macrosByDay } from '../stats';
import type { Meal, MealDraft } from '../types';

const greetingFor = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

const ANALYZE_TIMEOUT_MS = 25_000;

/** Below this, the estimate is a guess: the card says so before the user saves it. */
const LOW_CONFIDENCE = 0.6;

/** Protein first: it is the macro most people track against a target. */
const MACRO_ROWS = [
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fat', label: 'Fat' },
] as const;

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** The scanned estimate as a "from - to" range, scaled to the chosen portions —
 * the exact bounds the saved entry keeps, so the card cannot promise a range the
 * log will not show. A portion too large to store keeps its raw numbers, which is
 * what the warning on "Add" explains. */
const rangeLabel = (item: MealDraft, portion: number) => {
  const scaled = scaleEstimate(item, portion);
  const low = scaled?.caloriesLow ?? Math.round((item.caloriesLow ?? item.calories) * portion);
  const high = scaled?.caloriesHigh ?? Math.round((item.caloriesHigh ?? item.calories) * portion);
  return `${low.toLocaleString()}–${high.toLocaleString()} kcal`;
};

type ScanScreenProps = {
  meals: Meal[];
  dailyGoal: number;
  macroGoals: MacroGoals;
  onAddMeals: (drafts: MealDraft[]) => void;
  onRemoveMeal: (id: string) => void;
  onEditMeal: (meal: Meal) => void;
  onEditGoal: () => void;
  /** Opens the typed entry. `nameHint` fills the name field with what a failed scan
   * still recognised, so the user does not start from an empty box. */
  onAddManual: (nameHint?: string) => void;
  onBackUp: () => void;
};

export function ScanScreen({
  meals,
  dailyGoal,
  macroGoals,
  onAddMeals,
  onRemoveMeal,
  onEditMeal,
  onEditGoal,
  onAddManual,
  onBackUp,
}: ScanScreenProps) {
  const now = new Date();
  const todayKey = toDayKey(now);
  const todayMeals = meals.filter((meal) => meal.date === todayKey);
  const caloriesToday = todayMeals.reduce((total, meal) => total + meal.calories, 0);
  const todayMacros = macrosByDay(meals)[todayKey] ?? { protein: 0, carbs: 0, fat: 0 };
  const remaining = Math.max(dailyGoal - caloriesToday, 0);
  const progress = Math.min(caloriesToday / dailyGoal, 1);

  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [portion, setPortion] = useState(1);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<MealDraft[] | null>(null);

  const analyzePhoto = async (uri: string) => {
    setSelectedPhoto(uri);
    setIsAnalyzing(true);
    setAnalysis(null);
    // Give up instead of leaving the screen on "Estimating calories..." when the server is unreachable.
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);
    // Stays undefined when fetch itself throws, which is how we tell a network
    // failure apart from a response carrying a (readable) error message.
    let response: Response | undefined;
    // What the server says the photo may show when it cannot size it.
    let nameHint = '';
    try {
      const formData = new FormData();
      formData.append('photo', new File(uri));
      response = await fetch(`${apiUrl}/analyze`, { method: 'POST', body: formData, signal: controller.signal });
      const payload: unknown = await response!.json();
      // A scan limit is not a failure to explain away: say which limit it was
      // and how long the wait is, in words rather than raw seconds.
      if (response!.status === 429) {
        setSelectedPhoto(null);
        const limit = scanLimitFrom(response!.headers.get('Retry-After'), payload);
        Alert.alert(limit.title, limit.message);
        return;
      }
      if (!response!.ok) {
        const { error: message, guesses } = payload as { error?: string; guesses?: unknown };
        nameHint = guessedNameHint(guesses);
        throw new Error(message || 'The food analysis failed.');
      }

      const items = normalizeEstimate(payload);
      if (!items) throw new Error('The estimate came back without a usable calorie value. Try another photo.');
      setAnalysis(items);
    } catch (error) {
      // Keep the photo so the user can retry the same shot instead of starting over.
      // A failed scan ends at a dead end otherwise; the typed entry is the way
      // out, so it sits in the alert instead of only on the panel behind it.
      const message =
        controller.signal.aborted
          ? `The analysis server did not respond within ${ANALYZE_TIMEOUT_MS / 1000} seconds. Check that it is running and try again.`
          : response === undefined
            ? 'The analysis server could not be reached. Check that it is running and try again.'
            : error instanceof Error
              ? error.message
              : 'Check that the analysis server is running.';
      // A drink the estimate could not size still has a name; carry it into the
      // typed entry so the user only adds the calories.
      Alert.alert('Could not analyze photo', message, [
        { text: 'Cancel', style: 'cancel', onPress: () => setSelectedPhoto(null) },
        {
          text: nameHint ? 'Name it by hand' : 'Add by hand',
          onPress: () => {
            setSelectedPhoto(null);
            onAddManual(nameHint || undefined);
          },
        },
        { text: 'Retry', onPress: () => analyzePhoto(uri) },
      ]);
    } finally {
      clearTimeout(timeoutId);
      setIsAnalyzing(false);
    }
  };

  const pickPhoto = async (useCamera: boolean) => {
    const permission = useCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to scan a meal.');
      return;
    }
    const result = useCamera
      ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [4, 3], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [4, 3], quality: 0.8 });
    if (!result.canceled) await analyzePhoto(result.assets[0].uri);
  };

  /** Logs every food on the plate as its own entry, so one meal is not one
   * blended number. */
  const addMeals = () => {
    if (!analysis) return;

    const drafts: MealDraft[] = [];
    for (const item of analysis) {
      const draft = scaleEstimate(item, portion);
      if (!draft) {
        Alert.alert(
          'Calorie value out of range',
          `${item.name} at ${portion}x would be about ${Math.round(item.calories * portion)} kcal, above the ${MAX_MEAL_CALORIES.toLocaleString()} kcal limit for one entry. Pick a smaller portion.`,
        );
        return;
      }

      drafts.push(draft);
    }

    onAddMeals(drafts);
    setSelectedPhoto(null);
    setPortion(1);
    setAnalysis(null);
  };

  const confirmRemove = (meal: Meal) => {
    Alert.alert(
      'Remove this meal?',
      `${meal.name} · ${meal.calories.toLocaleString()} kcal will be removed from your log and totals.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => onRemoveMeal(meal.id) },
      ],
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>
            {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}
          </Text>
          <Text style={styles.title}>{greetingFor(now.getHours())}</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{Math.round(progress * 100)}%</Text>
        </View>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View>
            <Text style={styles.cardLabel}>TODAY&apos;S INTAKE</Text>
            <Text style={styles.calorieNumber}>
              {caloriesToday.toLocaleString()} <Text style={styles.kcal}>kcal</Text>
            </Text>
          </View>
          <View style={styles.goalPill}>
            <Text style={styles.goalText}>{remaining.toLocaleString()} left</Text>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
        <View style={styles.progressLabels}>
          <Text style={styles.progressText}>0</Text>
          <Pressable onPress={onEditGoal} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit daily goal">
            <Text style={styles.goalLink}>Goal {dailyGoal.toLocaleString()} kcal · Edit</Text>
          </Pressable>
        </View>
        <View style={styles.macroRows}>
          {MACRO_ROWS.map(({ key, label }) => {
            const amount = todayMacros[key];
            const goal = macroGoals[key];
            return (
              <View key={key}>
                <View style={styles.macroTop}>
                  <Text style={styles.macroLabel}>{label}</Text>
                  <Text style={styles.macroValue}>{goal === null ? `${amount} g` : `${amount} / ${goal} g`}</Text>
                </View>
                {goal === null ? null : (
                  <View style={styles.macroTrack}>
                    <View style={[styles.macroFill, { width: `${Math.min(amount / goal, 1) * 100}%` }]} />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>

      <Text style={styles.sectionTitle}>Scan a meal</Text>
      <View style={styles.scanPanel}>
        {selectedPhoto ? (
          <Image source={{ uri: selectedPhoto }} style={styles.photoPreview} />
        ) : (
          <View style={styles.cameraMark}>
            <Text style={styles.cameraIcon}>+</Text>
          </View>
        )}
        <View style={styles.scanCopy}>
          <Text style={styles.scanTitle}>{selectedPhoto ? 'Photo ready' : 'What are you eating?'}</Text>
          <Text style={styles.scanDescription}>
            {isAnalyzing ? 'Estimating calories...' : 'Take a photo or choose one from your library.'}
          </Text>
        </View>
        <View style={styles.actionRow}>
          <Pressable style={styles.primaryButton} onPress={() => pickPhoto(true)}>
            <Text style={styles.primaryButtonText}>Take photo</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => pickPhoto(false)}>
            <Text style={styles.secondaryButtonText}>Choose photo</Text>
          </Pressable>
        </View>
        {/* The log stays reachable when a scan is not: limit spent, server down, no camera. */}
        <Pressable style={styles.manualButton} onPress={() => onAddManual()} accessibilityRole="button">
          <Text style={styles.manualButtonText}>Add without a photo</Text>
        </Pressable>
      </View>

      {analysis && !isAnalyzing && (
        <View style={styles.resultCard}>
          <Text style={styles.cardLabel}>
            {analysis.length === 1 ? 'LIVE ESTIMATE' : `LIVE ESTIMATE · ${analysis.length} FOODS`}
          </Text>
          {analysis.map((item, index) => {
            const scaled = scaleEstimate(item, portion);
            return (
            <View style={styles.resultItem} key={`${item.name}-${index}`}>
              <View style={styles.resultHeading}>
                <View style={styles.resultNameWrap}>
                  <Text style={styles.resultName}>{item.name}</Text>
                </View>
                <Text style={styles.resultRange}>{rangeLabel(item, portion)}</Text>
              </View>
              <Text style={styles.confidence}>
                {Math.round(item.confidence * 100)}% confidence
                {item.ingredients.length > 0 ? ` · ${item.ingredients.join(', ')}` : ''}
              </Text>
              {item.confidence < LOW_CONFIDENCE ? (
                <Text style={styles.lowConfidence}>
                  Not sure about this one. Check the name and the calories, and edit the entry after you add it.
                </Text>
              ) : null}
              <Text style={styles.resultMacros}>
                {(scaled?.protein ?? item.protein ?? 0)}g protein ·{' '}
                {(scaled?.carbs ?? item.carbs ?? 0)}g carbs ·{' '}
                {(scaled?.fat ?? item.fat ?? 0)}g fat
              </Text>
            </View>
            );
          })}
          <View style={styles.portionRow}>
            <Text style={styles.portionLabel}>Portions</Text>
            <View style={styles.stepper}>
              <Pressable onPress={() => setPortion(stepPortion(portion, -0.5))}>
                <Text style={styles.stepperButton}>-</Text>
              </Pressable>
              <Text style={styles.portionValue}>{portion}x</Text>
              <Pressable onPress={() => setPortion(stepPortion(portion, 0.5))}>
                <Text style={styles.stepperButton}>+</Text>
              </Pressable>
            </View>
          </View>
          <Pressable style={styles.addButton} onPress={addMeals}>
            <Text style={styles.addButtonText}>
              {analysis.length === 1 ? "Add to today's log" : `Add ${analysis.length} items to today's log`}
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.logHeader}>
        <Text style={styles.sectionTitle}>Today&apos;s log</Text>
        <Text style={styles.entryCount}>
          {todayMeals.length === 1 ? '1 item' : `${todayMeals.length} items`}
        </Text>
      </View>

      {todayMeals.length === 0 ? (
        <View style={styles.logEmpty}>
          <Text style={styles.logEmptyText}>Nothing logged today yet. Scan a meal, or add one without a photo, to start your daily total.</Text>
        </View>
      ) : (
        <View style={styles.logList}>
          {todayMeals.map((meal) => (
            <Pressable
              style={styles.entry}
              key={meal.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${meal.name}`}
              onPress={() => onEditMeal(meal)}
            >
              <View style={styles.entryIcon}>
                <Text style={styles.entryInitial}>{meal.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.entryCopy}>
                <Text style={styles.entryName} numberOfLines={1}>
                  {meal.name}
                </Text>
                <Text style={styles.entryDetail}>
                  {meal.portion === 1 ? timeLabel(meal.createdAt) : `${timeLabel(meal.createdAt)} · ${meal.portion}x`}
                  {(meal.protein ?? 0) + (meal.carbs ?? 0) + (meal.fat ?? 0) > 0
                    ? ` · ${meal.protein ?? 0}p ${meal.carbs ?? 0}c ${meal.fat ?? 0}f`
                    : ''}
                </Text>
              </View>
              <Text style={styles.entryCalories}>
                {meal.calories.toLocaleString()} <Text style={styles.entryKcal}>kcal</Text>
              </Text>
              <Pressable
                style={styles.removeButton}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${meal.name}`}
                onPress={() => confirmRemove(meal)}
              >
                <Text style={styles.removeGlyph}>✕</Text>
              </Pressable>
            </Pressable>
          ))}
        </View>
      )}

      {/* The log lives on this phone only; this is the way out of that limit. */}
      <Pressable
        style={styles.backupButton}
        onPress={onBackUp}
        accessibilityRole="button"
        accessibilityLabel="Back up or restore your meal log"
      >
        <Text style={styles.backupButtonText}>Back up or restore your log</Text>
      </Pressable>

      <Text style={styles.disclaimer}>Calorie estimates are approximate. Check ingredients and portions for accuracy.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 22, paddingBottom: 28 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  headerCopy: { flex: 1, paddingRight: 12 },
  eyebrow: { color: colors.muted, fontSize: 11, letterSpacing: 1.4, fontWeight: '700', marginBottom: 6 },
  title: { color: colors.ink, fontSize: 25, fontWeight: '800' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.ink, fontWeight: '800', fontSize: 12 },
  summaryCard: { backgroundColor: colors.ink, borderRadius: 20, padding: 20, marginBottom: 26 },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardLabel: { color: '#9FB8A8', fontSize: 10, letterSpacing: 1.4, fontWeight: '800' },
  calorieNumber: { color: '#FFFFFF', fontSize: 34, fontWeight: '800', marginTop: 5 },
  kcal: { color: '#9FB8A8', fontSize: 15, fontWeight: '600' },
  goalPill: { backgroundColor: colors.inkSoft, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  goalText: { color: '#D8E7D7', fontSize: 12, fontWeight: '700' },
  progressTrack: { height: 8, backgroundColor: colors.track, borderRadius: 8, marginTop: 22, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.amber, borderRadius: 8 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  progressText: { color: '#9FB8A8', fontSize: 11, fontWeight: '600' },
  goalLink: { color: '#D8E7D7', fontSize: 11, fontWeight: '700', textDecorationLine: 'underline' },
  macroRows: { marginTop: 14, gap: 9 },
  macroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  macroLabel: { color: '#D8E7D7', fontSize: 11, fontWeight: '700' },
  macroValue: { color: '#D8E7D7', fontSize: 11, fontWeight: '700' },
  macroTrack: { height: 4, backgroundColor: colors.track, borderRadius: 4, marginTop: 5, overflow: 'hidden' },
  macroFill: { height: '100%', backgroundColor: colors.amber, borderRadius: 4 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '800', marginBottom: 12 },
  scanPanel: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, marginBottom: 14 },
  cameraMark: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  cameraIcon: { color: '#4D795C', fontSize: 28, fontWeight: '300' },
  photoPreview: { width: '100%', height: 126, borderRadius: 12, marginBottom: 12 },
  scanCopy: { marginBottom: 14 },
  scanTitle: { color: colors.ink, fontSize: 17, fontWeight: '800', marginBottom: 4 },
  scanDescription: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  actionRow: { flexDirection: 'row', gap: 9 },
  primaryButton: { backgroundColor: colors.amber, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 11, flex: 1, alignItems: 'center' },
  primaryButtonText: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  secondaryButton: { backgroundColor: '#F1F3EE', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 11, flex: 1, alignItems: 'center' },
  secondaryButtonText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  manualButton: { marginTop: 9, paddingVertical: 12, alignItems: 'center', borderRadius: 11, borderWidth: 1, borderColor: '#DDE3D9' },
  manualButtonText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  resultCard: { backgroundColor: colors.mint, borderRadius: 18, padding: 17, marginBottom: 26 },
  resultHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  resultNameWrap: { flex: 1, paddingRight: 10 },
  resultItem: { marginTop: 13 },
  resultName: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  resultRange: { color: colors.amberDeep, fontSize: 16, fontWeight: '800' },
  confidence: { color: colors.muted, fontSize: 12, marginTop: 6 },
  lowConfidence: { color: colors.amberDeep, fontSize: 11, fontWeight: '700', marginTop: 6, lineHeight: 16 },
  resultMacros: { color: colors.muted, fontSize: 11, marginTop: 4, fontWeight: '600' },
  portionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 17, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#D5E1D3' },
  portionLabel: { color: colors.green, fontSize: 13, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepperButton: { color: colors.green, fontSize: 22, fontWeight: '500' },
  portionValue: { color: colors.ink, fontWeight: '800', fontSize: 15 },
  addButton: { backgroundColor: colors.ink, borderRadius: 11, alignItems: 'center', padding: 13, marginTop: 15 },
  addButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  entryCount: { color: colors.faint, fontSize: 12, fontWeight: '700', marginBottom: 12 },
  logList: { backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 15 },
  logEmpty: { backgroundColor: colors.surface, borderRadius: 18, padding: 20 },
  logEmptyText: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  entry: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  entryIcon: { width: 39, height: 39, borderRadius: 12, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  entryInitial: { color: colors.green, fontWeight: '800', fontSize: 16 },
  entryCopy: { flex: 1, paddingRight: 8 },
  entryName: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  entryDetail: { color: colors.faint, fontSize: 11, marginTop: 3 },
  entryCalories: { color: colors.green, fontWeight: '800', fontSize: 14 },
  entryKcal: { color: colors.faint, fontSize: 10, fontWeight: '600' },
  removeButton: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#F4F1EA', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  removeGlyph: { color: '#9AA39D', fontSize: 11, fontWeight: '800' },
  backupButton: {
    marginTop: 18,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DDE3D9',
  },
  backupButtonText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  disclaimer: { color: '#9AA39D', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 20, paddingHorizontal: 20 },
});
