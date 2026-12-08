import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  WEEKDAY_SHORT,
  buildMonthGrid,
  dayLabel,
  dayKeysOfMonth,
  fromDayKey,
  monthLabel,
  shortDayLabel,
  toDayKey,
  weekDayKeys,
} from '../date';
import { caloriesByDay, macrosByDay, periodStats } from '../stats';
import { colors } from '../theme';
import type { Meal } from '../types';

const BAR_MAX_HEIGHT = 66;

const formatNumber = (value: number) => value.toLocaleString('en-US');

const cellBackground = (calories: number, goal: number) => {
  if (calories <= 0) return colors.surface;
  const ratio = calories / goal;
  if (ratio < 0.35) return '#F1E7D8';
  if (ratio < 0.7) return '#EBCF9F';
  if (ratio <= 1) return colors.amber;
  return colors.amberDeep;
};

type CalendarScreenProps = {
  meals: Meal[];
  dailyGoal: number;
  onRemoveMeal: (id: string) => void;
  onEditMeal: (meal: Meal) => void;
  onEditGoal: () => void;
};

export function CalendarScreen({ meals, dailyGoal, onRemoveMeal, onEditMeal, onEditGoal }: CalendarScreenProps) {
  const today = new Date();
  const todayKey = toDayKey(today);
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const byDay = useMemo(() => caloriesByDay(meals), [meals]);
  const macrosByDayMap = useMemo(() => macrosByDay(meals), [meals]);
  const monthDays = useMemo(() => dayKeysOfMonth(visibleMonth.getFullYear(), visibleMonth.getMonth()), [visibleMonth]);
  const monthStats = useMemo(() => periodStats(byDay, monthDays, todayKey), [byDay, monthDays, todayKey]);
  const monthWeeks = useMemo(() => buildMonthGrid(visibleMonth.getFullYear(), visibleMonth.getMonth()), [visibleMonth]);

  const weekDays = useMemo(() => weekDayKeys(fromDayKey(selectedDay)), [selectedDay]);
  const weekStats = useMemo(() => periodStats(byDay, weekDays, todayKey), [byDay, weekDays, todayKey]);
  const weekMax = Math.max(dailyGoal, ...weekDays.map((day) => byDay[day] ?? 0));

  const selectedDate = fromDayKey(selectedDay);
  const selectedMeals = useMemo(
    () => meals.filter((meal) => meal.date === selectedDay).sort((first, second) => first.createdAt.localeCompare(second.createdAt)),
    [meals, selectedDay],
  );
  const selectedTotal = byDay[selectedDay] ?? 0;
  const selectedMacros = macrosByDayMap[selectedDay] ?? { protein: 0, carbs: 0, fat: 0 };

  const shiftMonth = (offset: number) => {
    const next = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + offset, 1);
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    setVisibleMonth(next);
    setSelectedDay(toDayKey(new Date(next.getFullYear(), next.getMonth(), Math.min(selectedDate.getDate(), lastDay))));
  };

  const goToToday = () => {
    setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDay(todayKey);
  };

  const confirmRemove = (meal: Meal) => {
    Alert.alert(
      'Remove this meal?',
      `${meal.name} · ${meal.calories.toLocaleString()} kcal will be removed from ${dayLabel(meal.date)}.`,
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
          <Text style={styles.eyebrow}>CALORIE CALENDAR</Text>
          <Text style={styles.title}>{monthLabel(visibleMonth)}</Text>
        </View>
        <View style={styles.monthNav}>
          <Pressable style={styles.navButton} onPress={() => shiftMonth(-1)}>
            <Text style={styles.navGlyph}>‹</Text>
          </Pressable>
          <Pressable style={[styles.navButton, styles.navButtonWide]} onPress={goToToday}>
            <Text style={styles.navToday}>Today</Text>
          </Pressable>
          <Pressable style={styles.navButton} onPress={() => shiftMonth(1)}>
            <Text style={styles.navGlyph}>›</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.monthCard}>
        <View style={styles.monthCardTop}>
          <View>
            <Text style={styles.cardLabel}>MONTH TOTAL</Text>
            <Text style={styles.bigNumber}>
              {formatNumber(monthStats.total)} <Text style={styles.bigUnit}>kcal</Text>
            </Text>
          </View>
          <View style={styles.averagePill}>
            <Text style={styles.averagePillText}>{formatNumber(monthStats.averagePerDay)} avg/day</Text>
          </View>
        </View>
        <View style={styles.monthMeta}>
          <Text style={styles.metaText}>
            {monthStats.countedDays === 0
              ? 'This month has not started yet'
              : `${monthStats.loggedDays} of ${monthStats.countedDays} days logged`}
          </Text>
          <Pressable onPress={onEditGoal} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit daily goal">
            <Text style={styles.metaLink}>Goal {formatNumber(dailyGoal)} kcal/day · Edit</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.gridCard}>
        <View style={styles.weekdayRow}>
          {WEEKDAY_SHORT.map((label) => (
            <Text key={label} style={styles.weekdayCell}>
              {label.charAt(0)}
            </Text>
          ))}
        </View>
        {monthWeeks.map((week, weekIndex) => (
          <View style={styles.weekRow} key={`week-${weekIndex}`}>
            {week.map((day, dayIndex) => {
              if (!day) return <View style={styles.dayCellWrap} key={`empty-${weekIndex}-${dayIndex}`} />;
              const calories = byDay[day] ?? 0;
              const isSelected = day === selectedDay;
              const isToday = day === todayKey;
              const isStrong = calories > dailyGoal;

              return (
                <Pressable style={styles.dayCellWrap} key={day} onPress={() => setSelectedDay(day)}>
                  <View
                    style={[
                      styles.dayCell,
                      { backgroundColor: cellBackground(calories, dailyGoal) },
                      isSelected && styles.dayCellSelected,
                      !isSelected && isToday && styles.dayCellToday,
                    ]}
                  >
                    <Text style={[styles.dayNumber, isStrong && styles.textOnStrong]}>{fromDayKey(day).getDate()}</Text>
                    <Text style={[styles.dayCalories, isStrong && styles.textOnStrong]}>
                      {calories > 0 ? formatNumber(calories) : '–'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.weekCard}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionLabel}>SELECTED WEEK</Text>
            <Text style={styles.weekRange}>
              {shortDayLabel(fromDayKey(weekDays[0]))} – {shortDayLabel(fromDayKey(weekDays[6]))}
            </Text>
          </View>
          <View>
            <Text style={styles.weekTotal}>{formatNumber(weekStats.total)} kcal</Text>
            <Text style={styles.weekAverage}>
              {weekStats.countedDays === 0
                ? 'No days started yet'
                : `${formatNumber(weekStats.averagePerDay)} avg/day · ${weekStats.countedDays} days`}
            </Text>
          </View>
        </View>

        <View style={styles.bars}>
          {weekDays.map((day, index) => {
            const calories = byDay[day] ?? 0;
            const height = calories > 0 ? Math.max(8, Math.round((calories / weekMax) * BAR_MAX_HEIGHT)) : 3;
            const isSelected = day === selectedDay;

            return (
              <Pressable style={styles.barColumn} key={day} onPress={() => setSelectedDay(day)}>
                <Text style={[styles.barValue, isSelected && styles.barValueActive]} numberOfLines={1}>
                  {calories > 0 ? formatNumber(calories) : '–'}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { height },
                      calories === 0 && styles.barFillEmpty,
                      calories > dailyGoal && styles.barFillOver,
                      isSelected && styles.barFillActive,
                    ]}
                  />
                </View>
                <Text style={[styles.barDay, isSelected && styles.barDayActive]}>{WEEKDAY_SHORT[index].charAt(0)}</Text>
                <Text style={styles.barDate}>{fromDayKey(day).getDate()}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.dayCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{dayLabel(selectedDay)}</Text>
          <Text style={styles.dayTotal}>{formatNumber(selectedTotal)} kcal</Text>
        </View>
        {(selectedMacros.protein + selectedMacros.carbs + selectedMacros.fat) > 0 ? (
          <Text style={styles.dayMacros}>
            {selectedMacros.protein}g protein · {selectedMacros.carbs}g carbs · {selectedMacros.fat}g fat
          </Text>
        ) : null}
        {selectedMeals.length === 0 ? (
          <Text style={styles.emptyDay}>No meals logged on this day.</Text>
        ) : (
          selectedMeals.map((meal, index) => (
            <Pressable
              style={[styles.mealRow, index === selectedMeals.length - 1 && styles.mealRowLast]}
              key={meal.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${meal.name}`}
              onPress={() => onEditMeal(meal)}
            >
              <View style={styles.mealIcon}>
                <Text style={styles.mealInitial}>{meal.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.mealCopy}>
                <Text style={styles.mealName} numberOfLines={1}>
                  {meal.name}
                </Text>
                <Text style={styles.mealTime}>
                  {new Date(meal.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                  {meal.portion === 1 ? '' : ` · ${meal.portion}x`}
                </Text>
              </View>
              <Text style={styles.mealCalories}>
                {meal.calories.toLocaleString()} <Text style={styles.mealKcal}>kcal</Text>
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
          ))
        )}
      </View>

      <Text style={styles.caption}>
        Averages cover the days that have already started. Days above your goal are highlighted in dark orange.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 22, paddingBottom: 28 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  headerCopy: { flex: 1, paddingRight: 8 },
  eyebrow: { color: colors.muted, fontSize: 11, letterSpacing: 1.4, fontWeight: '700', marginBottom: 6 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  navButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  navButtonWide: { width: 54 },
  navGlyph: { color: colors.green, fontSize: 18, fontWeight: '700', lineHeight: 20 },
  navToday: { color: colors.green, fontSize: 11, fontWeight: '800' },
  monthCard: { backgroundColor: colors.ink, borderRadius: 20, padding: 20, marginBottom: 16 },
  monthCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardLabel: { color: '#9FB8A8', fontSize: 10, letterSpacing: 1.4, fontWeight: '800' },
  bigNumber: { color: '#FFFFFF', fontSize: 32, fontWeight: '800', marginTop: 5 },
  bigUnit: { color: '#9FB8A8', fontSize: 14, fontWeight: '600' },
  averagePill: { backgroundColor: colors.inkSoft, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7, maxWidth: 130 },
  averagePillText: { color: '#D8E7D7', fontSize: 11, fontWeight: '700' },
  monthMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, borderTopWidth: 1, borderTopColor: '#2A4A40', paddingTop: 12 },
  metaText: { color: '#9FB8A8', fontSize: 11, fontWeight: '600' },
  metaLink: { color: '#D8E7D7', fontSize: 11, fontWeight: '700', textDecorationLine: 'underline' },
  gridCard: { backgroundColor: colors.surface, borderRadius: 18, padding: 12, marginBottom: 16 },
  weekdayRow: { flexDirection: 'row', marginBottom: 6 },
  weekdayCell: { width: '14.2857%', textAlign: 'center', color: colors.faint, fontSize: 10, fontWeight: '800' },
  weekRow: { flexDirection: 'row' },
  dayCellWrap: { width: '14.2857%', padding: 2 },
  dayCell: { height: 48, borderRadius: 10, padding: 5, justifyContent: 'space-between', borderWidth: 1.5, borderColor: 'transparent' },
  dayCellSelected: { borderColor: colors.ink },
  dayCellToday: { borderColor: colors.amber },
  dayNumber: { color: colors.green, fontSize: 10, fontWeight: '800' },
  dayCalories: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  textOnStrong: { color: '#FFFFFF' },
  weekCard: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  sectionLabel: { color: colors.faint, fontSize: 10, letterSpacing: 1.2, fontWeight: '800', marginBottom: 4 },
  weekRange: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  weekTotal: { color: colors.ink, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  weekAverage: { color: colors.faint, fontSize: 10, fontWeight: '600', textAlign: 'right', marginTop: 3, maxWidth: 150 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  barColumn: { flex: 1, alignItems: 'center' },
  barValue: { color: colors.faint, fontSize: 9, fontWeight: '700', marginBottom: 5 },
  barValueActive: { color: colors.amberDeep, fontWeight: '800' },
  barTrack: { height: BAR_MAX_HEIGHT, width: '62%', justifyContent: 'flex-end', backgroundColor: '#F4F4F0', borderRadius: 6 },
  barFill: { backgroundColor: colors.amber, borderRadius: 6, width: '100%' },
  barFillEmpty: { backgroundColor: '#E4E2DA' },
  barFillActive: { backgroundColor: colors.ink },
  barFillOver: { backgroundColor: colors.amberDeep },
  barDay: { color: colors.faint, fontSize: 10, fontWeight: '800', marginTop: 6 },
  barDayActive: { color: colors.ink },
  barDate: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  dayCard: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, marginBottom: 8 },
  sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', flex: 1, paddingRight: 8 },
  dayTotal: { color: colors.amberDeep, fontSize: 15, fontWeight: '800' },
  dayMacros: { color: colors.muted, fontSize: 11, fontWeight: '600', marginBottom: 10 },
  emptyDay: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  mealRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.line },
  mealRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  mealIcon: { width: 33, height: 33, borderRadius: 10, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  mealInitial: { color: colors.green, fontWeight: '800', fontSize: 13 },
  mealCopy: { flex: 1, paddingRight: 8 },
  mealName: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  mealTime: { color: colors.faint, fontSize: 10, marginTop: 2 },
  mealCalories: { color: colors.green, fontWeight: '800', fontSize: 13 },
  mealKcal: { color: colors.faint, fontSize: 10, fontWeight: '600' },
  removeButton: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#F4F1EA', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  removeGlyph: { color: '#9AA39D', fontSize: 11, fontWeight: '800' },
  caption: { color: '#9AA39D', fontSize: 10, lineHeight: 15, textAlign: 'center', paddingHorizontal: 12, marginTop: 6 },
});
