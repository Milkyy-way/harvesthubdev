import { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChangeCheck } from '../../lib/useChangeCheck';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { apiClient } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiError';
import { WeeklyHoursEditor, hoursRange } from '../../components/farmer/WeeklyHoursEditor';
import type { PickupSettings, WeeklyHours } from '../../types/pickup';

// When customers can collect orders (2026-12-02). Customers pick a 3-hour
// block inside these hours at checkout, up to a week ahead, starting once the
// farm has had its packing time. No hours = no pickup orders.
// See harvesthub-backend/app/pickup/hours.py.

const PRESETS = [
  { label: 'Weekdays 9–5', hours: hoursRange([0, 1, 2, 3, 4], 9, 17) },
  { label: 'Every day 9–5', hours: hoursRange([0, 1, 2, 3, 4, 5, 6], 9, 17) },
  { label: 'Saturday mornings', hours: hoursRange([5], 9, 13) },
];

const PREP = [
  { hours: 1, label: '1 hour' },
  { hours: 2, label: '2 hours' },
  { hours: 4, label: '4 hours' },
  { hours: 24, label: 'A day' },
];

export default function PickupSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [hours, setHours] = useState<WeeklyHours[] | null>(null);
  const [prep, setPrep] = useState(2);
  const [saving, setSaving] = useState(false);
  // Save stays grey until something changes (2026-12-08).
  const { changed, saved } = useChangeCheck(hours ? { hours, prep } : null, hours !== null);

  useFocusEffect(
    useCallback(() => {
      apiClient.get<PickupSettings>('/farmers/me/pickup/settings').then(
        (res) => {
          setHours(res.data.hours);
          setPrep(res.data.prep_hours);
        },
        (err) => Alert.alert("Couldn't load your pickup hours", apiErrorMessage(err, 'Please try again.'))
      );
    }, [])
  );

  const save = async () => {
    if (!hours) return;
    setSaving(true);
    try {
      const res = await apiClient.put<PickupSettings>('/farmers/me/pickup/settings', { hours, prep_hours: prep });
      setHours(res.data.hours);
      saved();
      Alert.alert(
        'Saved',
        res.data.summary
          ? `Customers can choose a pickup time: ${res.data.summary}.`
          : 'With no hours, customers can’t order pickup from you.'
      );
    } catch (err) {
      Alert.alert("Couldn't save", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmSave = () => {
    if (hours && hours.length === 0) {
      Alert.alert('No pickup hours?', 'Customers won’t be able to order pickup from you until you add some.', [
        { text: 'Go back', style: 'cancel' },
        { text: 'Save anyway', style: 'destructive', onPress: save },
      ]);
      return;
    }
    save();
  };

  if (!hours) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Pickup hours</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}>
        <Text style={styles.intro}>
          When customers order, they choose a pickup time inside these hours, so they know exactly when to come and you know
          when to have it packed.
        </Text>

        <Text style={styles.sectionTitle}>When customers can pick up</Text>
        <WeeklyHoursEditor value={hours} onChange={setHours} presets={PRESETS} defaultStart={9} defaultEnd={17} noun="pickup" />

        <Text style={styles.sectionTitle}>Time you need to pack an order</Text>
        <View style={styles.chips}>
          {PREP.map((p) => (
            <Pressable
              key={p.hours}
              style={[styles.chip, prep === p.hours && styles.chipSelected]}
              onPress={() => setPrep(p.hours)}
              accessibilityRole="button"
              accessibilityState={{ selected: prep === p.hours }}
            >
              <Text style={[styles.chipText, prep === p.hours && styles.chipTextSelected]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.caption}>
          The earliest time a customer can choose is this long after they order.
        </Text>

        <View style={styles.note}>
          <MaterialIcons name="info-outline" size={17} color={colors.primaryDark} />
          <Text style={styles.noteText}>
            Customers choose a block of up to 3 hours, up to a week ahead. Have each order packed and marked ready before the
            customer&apos;s pickup time starts. If it isn&apos;t, they can cancel for a full refund, and the payment processing
            fee (2.9% + 30¢) comes off your payout.
          </Text>
        </View>

        <Pressable
          style={[styles.save, (saving || !changed) && styles.disabled]}
          onPress={confirmSave}
          disabled={saving || !changed}
          accessibilityState={{ disabled: saving || !changed }}
        >
          {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.saveText}>Save</Text>}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.text },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  intro: { fontSize: 14, lineHeight: 20, color: colors.text },
  sectionTitle: { fontFamily: fonts.headline, fontSize: 19, color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextSelected: { color: colors.white },
  caption: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.xs },
  note: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
  },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.primaryDark },
  save: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center', marginTop: spacing.lg },
  saveText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
