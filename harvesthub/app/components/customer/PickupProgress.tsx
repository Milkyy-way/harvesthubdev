import { View, Text, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing } from '../../constants/theme';
import type { StoreOrder } from '../../types/orders';

const STEPS = ['Ordered', 'Packing', 'Ready', 'Picked up'];

// Where a pickup order is, as four steps (UX pass 2026-12-01), like the
// trackers in other food apps. Delivery orders have DeliveryTracker instead.
// Only reads the status the order already has.
export function pickupStep(storeOrder: StoreOrder, paysAtPickup: boolean): number | null {
  if (storeOrder.fulfillment_method !== 'pickup') return null;
  switch (storeOrder.status) {
    case 'pending_payment':
      // A pay-at-farm order stays unpaid until pickup, but the farm is packing it.
      return paysAtPickup ? 1 : 0;
    case 'paid':
      return 1;
    case 'ready_for_pickup':
      return 2;
    case 'completed':
      return 3;
    default:
      return null; // cancelled, not picked up: the status says it
  }
}

export function PickupProgress({ step }: { step: number }) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Order progress: ${STEPS[step]}, step ${step + 1} of ${STEPS.length}`}
    >
      {STEPS.map((label, i) => {
        const done = i < step || step === STEPS.length - 1;
        const current = i === step;
        const reached = i <= step;
        return (
          <View key={label} style={styles.col}>
            <View style={styles.track}>
              {i > 0 ? <View style={[styles.line, styles.lineLeft, reached && styles.lineOn]} /> : null}
              {i < STEPS.length - 1 ? <View style={[styles.line, styles.lineRight, i < step && styles.lineOn]} /> : null}
              <View style={[styles.dot, reached && styles.dotOn, current && !done && styles.dotCurrent]}>
                {done ? <MaterialIcons name="check" size={11} color={colors.white} /> : null}
              </View>
            </View>
            <Text style={[styles.label, reached && styles.labelOn, current && styles.labelCurrent]} numberOfLines={1}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const DOT = 18;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginTop: spacing.md, marginBottom: spacing.xs },
  col: { flex: 1, alignItems: 'center' },
  track: { width: '100%', height: DOT, alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', top: DOT / 2 - 1.5, height: 3, backgroundColor: colors.border },
  lineLeft: { left: 0, right: '50%' },
  lineRight: { left: '50%', right: 0 },
  lineOn: { backgroundColor: colors.primaryMid },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.background,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOn: { backgroundColor: colors.primaryMid, borderColor: colors.primaryMid },
  dotCurrent: { backgroundColor: colors.background, borderColor: colors.primary, borderWidth: 5 },
  label: { fontSize: 11.5, color: colors.textMuted, marginTop: 5 },
  labelOn: { color: colors.text },
  labelCurrent: { fontWeight: '800', color: colors.primaryDark },
});
