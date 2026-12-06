import { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { apiClient } from '../../lib/apiClient';
import { apiErrorMessage } from '../../lib/apiError';
import type { MoveOptions, Order, StoreOrder } from '../../types/orders';
import type { PickupSlot } from '../../types/pickup';

type Props = {
  orderId: string;
  storeOrder: StoreOrder | null; // null = closed
  onClose: () => void;
  onMoved: (order: Order) => void;
};

// A new pickup time for an order the farm packed late (2026-12-05): one of
// the farm's pickup times in the next few days, once. Just the choice, no
// rules spelled out (the user's choice, 2026-12-06).
export function PickupTimeSheet({ orderId, storeOrder, onClose, onMoved }: Props) {
  const insets = useSafeAreaInsets();
  const [slots, setSlots] = useState<PickupSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const storeOrderId = storeOrder?.id ?? null;

  useEffect(() => {
    if (!storeOrderId) return;
    let live = true;
    setSlots(null);
    setError(null);
    setChosen(null);
    apiClient
      .get<MoveOptions>(`/orders/${orderId}/store/${storeOrderId}/pickup-times`)
      .then((res) => {
        if (!live) return;
        setSlots(res.data.slots);
        setDay(res.data.slots[0]?.day ?? null);
      })
      .catch((err) => live && setError(apiErrorMessage(err, "Couldn't load the pickup times. Please try again.")));
    return () => {
      live = false;
    };
  }, [orderId, storeOrderId]);

  const days = useMemo(() => [...new Set((slots ?? []).map((s) => s.day))], [slots]);
  const times = (slots ?? []).filter((s) => s.day === day);

  const save = async () => {
    if (!storeOrderId || !chosen) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiClient.post<Order>(`/orders/${orderId}/store/${storeOrderId}/pickup-time`, { starts_at: chosen });
      onMoved(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't change the time. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!storeOrder} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.flex1} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
          <ScrollView>
            <Text style={styles.title} accessibilityRole="header">
              Choose a new pickup time
            </Text>
            <Text style={styles.body}>You can change it once.</Text>

            {slots === null && !error ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}
            {slots !== null && slots.length === 0 ? (
              <Text style={styles.body}>The farm has no pickup times in the next few days.</Text>
            ) : null}

            {days.length > 0 ? (
              <>
                <Text style={styles.label}>Day</Text>
                <View style={styles.chips}>
                  {days.map((d) => (
                    <Pressable
                      key={d}
                      style={[styles.chip, day === d && styles.chipOn]}
                      onPress={() => {
                        setDay(d);
                        setChosen(null);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: day === d }}
                    >
                      <Text style={[styles.chipText, day === d && styles.chipTextOn]}>{d}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>Time</Text>
                <View style={styles.chips}>
                  {times.map((s) => (
                    <Pressable
                      key={s.starts_at}
                      style={[styles.chip, chosen === s.starts_at && styles.chipOn]}
                      onPress={() => setChosen(s.starts_at)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: chosen === s.starts_at }}
                      accessibilityLabel={`Pick up ${s.day}, ${s.time}`}
                    >
                      <Text style={[styles.chipText, chosen === s.starts_at && styles.chipTextOn]}>{s.time}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <Pressable style={styles.keepButton} onPress={onClose} disabled={saving} accessibilityRole="button">
                <Text style={styles.keepText}>Not now</Text>
              </Pressable>
              <Pressable
                style={[styles.confirmButton, !chosen && styles.disabled]}
                onPress={save}
                disabled={!chosen || saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: !chosen || saving }}
              >
                {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.confirmText}>Save time</Text>}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    maxHeight: '88%',
  },
  title: { fontFamily: fonts.headlineBold, fontSize: 22, color: colors.text, marginBottom: spacing.xs },
  body: { fontSize: 13.5, lineHeight: 20, color: colors.text, marginBottom: spacing.sm },
  loading: { marginVertical: spacing.lg },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 13,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  chipTextOn: { color: colors.white },
  error: { fontSize: 13, color: colors.danger, marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  keepButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  keepText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  confirmButton: { flex: 1, backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  confirmText: { color: colors.white, fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.4 },
});
