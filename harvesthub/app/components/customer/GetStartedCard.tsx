import { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { hasSeen, markSeen } from '../../lib/firstRun';

// "Get started" on Home (2026-12-02, replaces the How-it-works card): four
// steps that tick themselves off as the customer really does them, so they
// learn the app by using it. Gone once the first pickup is done, or hidden.

type Props = {
  cartItemCount: number;
  ordersTotal: number;
  ordersCompleted: number;
};

export function GetStartedCard({ cartItemCount, ordersTotal, ordersCompleted }: Props) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [openedFarm, setOpenedFarm] = useState(false);
  const [hidden, setHidden] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([hasSeen('farm_opened', userId), hasSeen('get_started_hidden', userId)]).then(([farm, hide]) => {
      if (!active) return;
      setOpenedFarm(farm);
      setHidden(hide);
    });
    return () => {
      active = false;
    };
  }, [userId, cartItemCount, ordersTotal]);

  const steps = [
    { title: 'Find a farm near you', body: 'Tap a farm below to see what it grows.', done: openedFarm || cartItemCount > 0 || ordersTotal > 0 },
    { title: 'Add something to your cart', body: 'From one farm or several.', done: cartItemCount > 0 || ordersTotal > 0 },
    { title: 'Choose a pickup time and order', body: 'You pick when to collect it before you pay.', done: ordersTotal > 0 },
    { title: 'Pick it up with your code', body: 'Show the 4-digit code at the farm.', done: ordersCompleted > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  if (hidden !== false || ordersCompleted > 0) return null;

  const hide = () => {
    setHidden(true);
    markSeen('get_started_hidden', userId);
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.flex1}>
          <Text style={styles.title}>Get started</Text>
          <Text style={styles.progress}>
            {doneCount} of {steps.length} done
          </Text>
        </View>
        <Pressable onPress={hide} hitSlop={12} accessibilityRole="button" accessibilityLabel="Hide Get started">
          <MaterialIcons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${(doneCount / steps.length) * 100}%` }]} />
      </View>
      {steps.map((s, i) => {
        const current = !s.done && steps.slice(0, i).every((p) => p.done);
        return (
          <View key={s.title} style={styles.step}>
            <MaterialIcons
              name={s.done ? 'check-circle' : 'radio-button-unchecked'}
              size={20}
              color={s.done ? colors.primary : current ? colors.primaryDark : colors.border}
            />
            <View style={styles.flex1}>
              <Text style={[styles.stepTitle, s.done && styles.stepDone]}>{s.title}</Text>
              {current ? <Text style={styles.stepBody}>{s.body}</Text> : null}
            </View>
          </View>
        );
      })}
      <Pressable onPress={() => router.push('/(customer)/help')} hitSlop={8} accessibilityRole="link">
        <Text style={styles.link}>How HarvestHub works</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tint, borderRadius: radius.lg, padding: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  flex1: { flex: 1 },
  title: { fontFamily: fonts.headlineBold, fontSize: 19, color: colors.primaryDark },
  progress: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.white, marginTop: spacing.sm, marginBottom: spacing.xs, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: 6 },
  stepTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  stepDone: { color: colors.textMuted, textDecorationLine: 'line-through', fontWeight: '600' },
  stepBody: { fontSize: 12.5, lineHeight: 17, color: colors.textMuted, marginTop: 1 },
  link: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: spacing.xs },
});
