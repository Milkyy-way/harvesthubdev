import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../../constants/theme';
import type { RunSummary } from '../../../types/delivery';

type Props = {
  runs: RunSummary[];
  onOpenRun: (run: RunSummary) => void;
  onOpenAll: () => void;
};

function status(run: RunSummary): { text: string; live: boolean } {
  if (run.status === 'in_progress') return { text: `On the road · ${run.delivered_count} of ${run.stop_count} delivered`, live: true };
  if (run.can_start) return { text: 'Ready to start', live: false };
  return { text: 'Scheduled', live: false };
}

// The farmer's coming delivery runs, as a strip across the top of Home
// (2026-11-28). Tap one for its stops; the last card opens Deliveries.
export function DeliveryStrip({ runs, onOpenRun, onOpenAll }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {runs.map((run) => {
        const s = status(run);
        return (
          <Pressable
            key={run.id}
            style={({ pressed }) => [styles.card, s.live && styles.cardLive, pressed && styles.pressed]}
            onPress={() => onOpenRun(run)}
            accessibilityRole="button"
            accessibilityLabel={`Delivery ${run.label}, ${run.stop_count} stops, ${s.text}`}
          >
            <View style={styles.head}>
              <MaterialIcons name="local-shipping" size={18} color={s.live ? colors.white : colors.primary} />
              <Text style={[styles.stops, s.live && styles.textLive]}>
                {run.stop_count} stop{run.stop_count === 1 ? '' : 's'}
              </Text>
            </View>
            <Text style={[styles.label, s.live && styles.textLive]} numberOfLines={2}>
              {run.label}
            </Text>
            <Text style={[styles.status, s.live && styles.textLive]} numberOfLines={1}>
              {s.text}
            </Text>
          </Pressable>
        );
      })}
      <Pressable style={({ pressed }) => [styles.card, styles.cardAll, pressed && styles.pressed]} onPress={onOpenAll} accessibilityRole="button">
        <MaterialIcons name="calendar-month" size={20} color={colors.primary} />
        <Text style={styles.allText}>{runs.length ? 'All deliveries' : 'No deliveries coming up'}</Text>
        {runs.length ? null : <Text style={styles.status}>Times and fee in Deliveries</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { gap: spacing.sm, paddingRight: spacing.lg },
  card: { width: 176, padding: spacing.md - 2, borderRadius: radius.lg, backgroundColor: colors.tint, gap: 4 },
  cardLive: { backgroundColor: colors.primary },
  cardAll: { width: 132, alignItems: 'flex-start', justifyContent: 'center', gap: spacing.xs },
  pressed: { opacity: 0.75 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stops: { fontSize: 12.5, fontWeight: '700', color: colors.primaryDark },
  label: { fontSize: 14, fontWeight: '700', color: colors.text },
  status: { fontSize: 12, color: colors.textMuted },
  textLive: { color: colors.white },
  allText: { fontSize: 13, fontWeight: '700', color: colors.primary },
});
