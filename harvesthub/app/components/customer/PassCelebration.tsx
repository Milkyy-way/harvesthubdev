import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, fonts, radius, spacing } from '../../constants/theme';
import { formatLongDate } from '../../lib/harvestPass';
import { useReduceMotion } from '../tour/Demos';
import type { MembershipOverview } from '../../types/membership';

// The moment a customer gets Harvest Pass (owner, 2026-12-08: it used to just
// switch on, with no word). Vegetables fly across the screen, then what the
// Pass gives them and until when. "Continue" closes it and leaves them where
// they were; the Harvest Pass screen goes back to the page that sent them
// there (a pod, a deal, an invite link, checkout).
//
// Any screen calls celebratePass(overview) after the Pass turns on; the host,
// mounted once in the customer layout, shows it.

type Celebration = { overview: MembershipOverview; onDone?: () => void };

let show: ((c: Celebration) => void) | null = null;

/** Show the celebration. `delayMs`: wait for another sheet to finish closing first (iOS shows one at a time). */
export function celebratePass(overview: MembershipOverview, onDone?: () => void, delayMs = 0) {
  const go = () => (show ? show({ overview, onDone }) : onDone?.());
  if (delayMs > 0) setTimeout(go, delayMs);
  else go();
}

export function PassCelebrationHost() {
  const [current, setCurrent] = useState<Celebration | null>(null);
  useEffect(() => {
    show = setCurrent;
    return () => {
      if (show === setCurrent) show = null;
    };
  }, []);
  if (!current) return null;
  const close = () => {
    setCurrent(null);
    current.onDone?.();
  };
  return <CelebrationModal overview={current.overview} onClose={close} />;
}

/** "Renews on …" for a plan, "Free until …" for the free month. */
function untilLine(overview: MembershipOverview): string | null {
  const m = overview.membership;
  if (m?.renews_at) return `Renews on ${formatLongDate(m.renews_at)}`;
  if (m?.ends_at) return `Active until ${formatLongDate(m.ends_at)}`;
  if (overview.free_period_active && overview.free_period_ends_at) return `Free until ${formatLongDate(overview.free_period_ends_at)}`;
  return null;
}

function CelebrationModal({ overview, onClose }: { overview: MembershipOverview; onClose: () => void }) {
  const reduce = useReduceMotion();
  const until = untilLine(overview);
  const min = `$${overview.free_service_fee_min_subtotal.toFixed(0)}`;

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, []);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.badge}>
            <MaterialIcons name="celebration" size={34} color={colors.primary} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Congratulations!
          </Text>
          <Text style={styles.subtitle}>You&apos;re a Harvest Pass member.</Text>

          <View style={styles.perks}>
            <Perk icon="bolt" text="Group deals a day early" />
            <Perk icon="money-off" text={`No service fee on orders of ${min} or more`} />
            <Perk icon="groups" text="Start or join a neighborhood pod" />
          </View>

          {until ? (
            <View style={styles.until}>
              <MaterialIcons name="event" size={16} color={colors.textMuted} />
              <Text style={styles.untilText}>{until}</Text>
            </View>
          ) : null}

          <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={onClose} accessibilityRole="button">
            <Text style={styles.buttonText}>Continue</Text>
          </Pressable>
        </View>
        {reduce ? null : <FlyingVegetables />}
      </View>
    </Modal>
  );
}

function Perk({ icon, text }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; text: string }) {
  return (
    <View style={styles.perk}>
      <View style={styles.perkIcon}>
        <MaterialIcons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.perkText}>{text}</Text>
    </View>
  );
}

// --- The vegetables ----------------------------------------------------------------------------

const FOODS = ['🥕', '🥦', '🍅', '🌽', '🥬', '🍓', '🍎', '🫑', '🥒', '🍆', '🍐', '🍋', '🧅', '🍇'];
const PIECES = 28;
// Points along each piece's flight: thrown up from the middle, then falling off the bottom.
const STEPS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

function FlyingVegetables() {
  const { width, height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: PIECES }, (_, i) => (
        <Piece key={i} food={FOODS[i % FOODS.length]} width={width} height={height} />
      ))}
    </View>
  );
}

function Piece({ food, width, height }: { food: string; width: number; height: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  // Each piece gets its own throw: how far up and sideways, how fast it spins.
  const flight = useMemo(() => {
    const up = height * (1.7 + Math.random() * 0.6);
    const fall = height * 2.6;
    const side = (Math.random() - 0.5) * width * 1.1;
    return {
      xs: STEPS.map((t) => side * t),
      ys: STEPS.map((t) => -up * t + fall * t * t),
      spin: `${Math.round((Math.random() - 0.5) * 720)}deg`,
      size: 26 + Math.round(Math.random() * 14),
      delay: Math.round(Math.random() * 500),
      duration: 1900 + Math.round(Math.random() * 700),
    };
  }, [width, height]);

  useEffect(() => {
    const run = Animated.timing(progress, {
      toValue: 1,
      duration: flight.duration,
      delay: flight.delay,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [progress, flight]);

  return (
    <Animated.Text
      style={[
        styles.piece,
        {
          left: width / 2 - flight.size / 2,
          top: height * 0.62,
          fontSize: flight.size,
          opacity: progress.interpolate({ inputRange: [0, 0.05, 0.8, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateX: progress.interpolate({ inputRange: STEPS, outputRange: flight.xs }) },
            { translateY: progress.interpolate({ inputRange: STEPS, outputRange: flight.ys }) },
            { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', flight.spin] }) },
          ],
        },
      ]}
    >
      {food}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: spacing.lg },
  card: { backgroundColor: colors.background, borderRadius: radius.lg, padding: spacing.lg, alignItems: 'center' },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: { fontFamily: fonts.headlineBold, fontSize: 26, color: colors.primaryDark, textAlign: 'center' },
  subtitle: { fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 2, textAlign: 'center' },
  perks: { alignSelf: 'stretch', marginTop: spacing.md, gap: spacing.sm },
  perk: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  perkIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkText: { flex: 1, fontSize: 14.5, lineHeight: 20, color: colors.text },
  until: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  untilText: { fontSize: 13.5, fontWeight: '600', color: colors.textMuted },
  button: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  pressed: { opacity: 0.85 },
  buttonText: { color: colors.white, fontSize: 15.5, fontWeight: '700' },
  piece: { position: 'absolute' },
});
