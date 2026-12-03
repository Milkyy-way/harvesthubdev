import { useState } from 'react';
import { View, Text, Pressable, Switch, Modal, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import type { WeeklyHours } from '../../types/pickup';

// A week of hours, set like shop hours in Google Maps (2026-12-02): each day
// on or off with its times, "+ another time" for a second set, "Copy to all
// days", and a few presets. Used for delivery windows and pickup hours, which
// are saved the same way (weekday, "HH:MM" start and end).

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 6 AM … 10 PM

export type HoursPreset = { label: string; hours: WeeklyHours[] };

export function hoursRange(days: number[], start: number, end: number): WeeklyHours[] {
  return days.map((weekday) => ({ weekday, start_time: pad(start), end_time: pad(end) }));
}

const pad = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const hourOf = (t: string) => Number(t.slice(0, 2));

function hourLabel(hour: number, withPeriod = true): string {
  const h = hour % 12 || 12;
  return withPeriod ? `${h} ${hour < 12 ? 'AM' : 'PM'}` : String(h);
}

export function rangeLabel(start: string, end: string): string {
  const a = hourOf(start);
  const b = hourOf(end);
  return `${hourLabel(a, a < 12 !== b < 12)}–${hourLabel(b)}`;
}

function sorted(list: WeeklyHours[]): WeeklyHours[] {
  return [...list].sort((x, y) => x.weekday - y.weekday || x.start_time.localeCompare(y.start_time));
}

type Editing = { weekday: number; index: number | null; start: number; end: number };

export function WeeklyHoursEditor({
  value,
  onChange,
  presets,
  defaultStart,
  defaultEnd,
  noun,
}: {
  value: WeeklyHours[];
  onChange: (next: WeeklyHours[]) => void;
  presets: HoursPreset[];
  defaultStart: number;
  defaultEnd: number;
  noun: string; // "delivery" / "pickup", for screen readers
}) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const rangesOf = (weekday: number) => sorted(value.filter((h) => h.weekday === weekday));
  const firstOn = [0, 1, 2, 3, 4, 5, 6].find((d) => rangesOf(d).length > 0);

  const toggleDay = (weekday: number, on: boolean) => {
    if (!on) {
      onChange(value.filter((h) => h.weekday !== weekday));
      return;
    }
    // A new day starts with the same times as the first day that's on.
    const template = firstOn !== undefined ? rangesOf(firstOn) : hoursRange([weekday], defaultStart, defaultEnd);
    onChange(sorted([...value, ...template.map((h) => ({ ...h, weekday }))]));
  };

  const copyToAll = () => {
    if (firstOn === undefined) return;
    const template = rangesOf(firstOn);
    onChange(sorted([0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => template.map((h) => ({ ...h, weekday })))));
  };

  const removeRange = (weekday: number, index: number) => {
    const ranges = rangesOf(weekday);
    const gone = ranges[index];
    onChange(value.filter((h) => h !== gone && !(h.weekday === gone.weekday && h.start_time === gone.start_time)));
  };

  const openNew = (weekday: number) => {
    const ranges = rangesOf(weekday);
    const after = ranges.length ? hourOf(ranges[ranges.length - 1].end_time) : defaultStart;
    const start = Math.min(after, 21);
    setProblem(null);
    setEditing({ weekday, index: null, start, end: Math.min(start + 2, 22) });
  };

  const openEdit = (weekday: number, index: number) => {
    const r = rangesOf(weekday)[index];
    setProblem(null);
    setEditing({ weekday, index, start: hourOf(r.start_time), end: hourOf(r.end_time) });
  };

  const saveEditing = () => {
    if (!editing) return;
    if (editing.end <= editing.start) {
      setProblem('The end has to be after the start.');
      return;
    }
    const others = rangesOf(editing.weekday).filter((_, i) => i !== editing.index);
    if (others.some((r) => editing.start < hourOf(r.end_time) && hourOf(r.start_time) < editing.end)) {
      setProblem('That overlaps another time on this day.');
      return;
    }
    const replaced = editing.index === null ? null : rangesOf(editing.weekday)[editing.index];
    const kept = replaced
      ? value.filter((h) => !(h.weekday === replaced.weekday && h.start_time === replaced.start_time))
      : value;
    onChange(sorted([...kept, { weekday: editing.weekday, start_time: pad(editing.start), end_time: pad(editing.end) }]));
    setEditing(null);
  };

  return (
    <View>
      {presets.length ? (
        <View style={styles.presets}>
          {presets.map((p) => (
            <Pressable key={p.label} style={styles.preset} onPress={() => onChange(sorted(p.hours))} accessibilityRole="button">
              <Text style={styles.presetText}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.week}>
        {DAYS.map((name, weekday) => {
          const ranges = rangesOf(weekday);
          const on = ranges.length > 0;
          return (
            <View key={name} style={[styles.day, weekday > 0 && styles.dayBorder]}>
              <View style={styles.dayTop}>
                <Text style={[styles.dayName, !on && styles.dayOff]}>{name.slice(0, 3)}</Text>
                <View style={styles.ranges}>
                  {on ? (
                    ranges.map((r, i) => (
                      <View key={r.start_time} style={styles.rangeRow}>
                        <Pressable
                          style={styles.range}
                          onPress={() => openEdit(weekday, i)}
                          accessibilityRole="button"
                          accessibilityLabel={`${name} ${noun} ${rangeLabel(r.start_time, r.end_time)}. Change`}
                        >
                          <Text style={styles.rangeText}>{rangeLabel(r.start_time, r.end_time)}</Text>
                          <MaterialIcons name="edit" size={14} color={colors.primary} />
                        </Pressable>
                        {ranges.length > 1 ? (
                          <Pressable onPress={() => removeRange(weekday, i)} hitSlop={10} accessibilityLabel={`Remove ${name} ${rangeLabel(r.start_time, r.end_time)}`}>
                            <MaterialIcons name="close" size={18} color={colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                    ))
                  ) : (
                    <Text style={styles.closed}>Closed</Text>
                  )}
                  {on && ranges.length < 3 ? (
                    <Pressable onPress={() => openNew(weekday)} hitSlop={6} accessibilityRole="button">
                      <Text style={styles.another}>+ another time</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Switch
                  value={on}
                  onValueChange={(v) => toggleDay(weekday, v)}
                  trackColor={{ false: colors.border, true: colors.primaryMid }}
                  thumbColor={colors.white}
                  accessibilityLabel={`${name} ${noun}`}
                />
              </View>
            </View>
          );
        })}
      </View>

      {firstOn !== undefined ? (
        <Pressable style={styles.copy} onPress={copyToAll} accessibilityRole="button">
          <MaterialIcons name="content-copy" size={16} color={colors.primary} />
          <Text style={styles.copyText}>Copy {DAYS[firstOn]}&apos;s hours to every day</Text>
        </Pressable>
      ) : null}

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={styles.backdrop}>
          <Pressable style={styles.flex1} onPress={() => setEditing(null)} accessibilityLabel="Close" />
          {editing ? (
            <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
              <Text style={styles.sheetTitle}>{DAYS[editing.weekday]}</Text>
              <Text style={styles.sheetLabel}>From</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {HOURS.slice(0, -1).map((h) => (
                  <Chip
                    key={h}
                    label={hourLabel(h)}
                    selected={editing.start === h}
                    onPress={() => setEditing({ ...editing, start: h, end: editing.end <= h ? Math.min(h + 2, 22) : editing.end })}
                  />
                ))}
              </ScrollView>
              <Text style={styles.sheetLabel}>Until</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {HOURS.filter((h) => h > editing.start).map((h) => (
                  <Chip key={h} label={hourLabel(h)} selected={editing.end === h} onPress={() => setEditing({ ...editing, end: h })} />
                ))}
              </ScrollView>
              {problem ? <Text style={styles.problem}>{problem}</Text> : null}
              <Pressable style={styles.done} onPress={saveEditing} accessibilityRole="button">
                <Text style={styles.doneText}>
                  Done · {rangeLabel(pad(editing.start), pad(editing.end))}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  preset: {
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    backgroundColor: colors.tint,
  },
  presetText: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },
  week: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  day: { paddingVertical: spacing.sm },
  dayBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  dayName: { width: 40, fontSize: 14, fontWeight: '700', color: colors.text, paddingTop: 6 },
  dayOff: { color: colors.textMuted },
  ranges: { flex: 1, gap: 4 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  range: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.tint,
  },
  rangeText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryDark },
  closed: { fontSize: 13.5, color: colors.textMuted, paddingTop: 6 },
  another: { fontSize: 12.5, fontWeight: '700', color: colors.primary, paddingVertical: 2 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: spacing.sm },
  copyText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sheetTitle: { fontFamily: fonts.headline, fontSize: 20, color: colors.text },
  sheetLabel: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
  chips: { gap: spacing.xs, paddingRight: spacing.md },
  chip: {
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12.5, fontWeight: '600', color: colors.text },
  chipTextSelected: { color: colors.white },
  problem: { fontSize: 13, color: colors.danger, marginTop: spacing.sm },
  done: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center', marginTop: spacing.lg },
  doneText: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
