import { useEffect, useRef } from 'react';
import { View, Text, Animated, AccessibilityInfo, StyleSheet } from 'react-native';
import { colors, spacing, radius } from '../../constants/theme';

export const ALMOST_THERE = 0.8;

// Customers toward the minimum, then toward the maximum (2026-12-05: the
// maximum counts customers). Before the minimum it can move backward when
// someone leaves: the spec wants that shown honestly.
export function DealProgressBar({
  households,
  goal,
  capacity,
  ended,
  podHouseholds,
}: {
  households: number;
  goal: number;
  capacity: number;
  ended?: 'missed' | 'muted';
  podHouseholds?: number; // their pod's part of the count, highlighted
}) {
  const metGoal = households >= goal;
  const fraction = Math.min(metGoal ? households / Math.max(capacity, 1) : households / Math.max(goal, 1), 1);
  const almost = !metGoal && !ended && households / Math.max(goal, 1) >= ALMOST_THERE;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!almost) return;
    let loop: Animated.CompositeAnimation | null = null;
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced || !active) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        ])
      );
      loop.start();
    });
    return () => {
      active = false;
      loop?.stop();
      pulse.setValue(1);
    };
  }, [almost, pulse]);

  const fill = ended === 'muted' ? colors.textMuted : metGoal || almost ? colors.accent : colors.primary;
  const label = metGoal ? `${households} / ${capacity} spots filled` : `${households} / ${goal} customers`;

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ now: Math.round(fraction * 100), min: 0, max: 100 }}>
      <View style={[styles.track, ended === 'missed' && styles.trackMissed]}>
        <Animated.View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: ended === 'missed' ? colors.berry : fill, opacity: pulse }]} />
        {(podHouseholds ?? 0) > 0 && !metGoal && !ended ? (
          <View style={[styles.podSegment, { width: `${Math.min((podHouseholds ?? 0) / Math.max(goal, 1), 1) * 100}%` }]} />
        ) : null}
        {!metGoal ? <View style={styles.tick} /> : null}
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.label}>{metGoal ? 'The deal is on' : `${goal} needed for the deal price`}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' },
  trackMissed: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.berry },
  fill: { height: '100%', borderRadius: radius.pill },
  podSegment: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.primaryDark, borderRadius: radius.pill },
  // The halfway mark.
  tick: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, backgroundColor: colors.background },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.xs },
  label: { fontSize: 12, color: colors.textMuted },
});
