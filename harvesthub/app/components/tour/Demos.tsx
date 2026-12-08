import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, View, Text, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../constants/theme';

// Two small moving examples (2026-12-05) for the tour and the "How it works"
// pages: a group deal filling up until the price drops, and a pod sharing one
// delivery fee. They say "Example" because the numbers are made up; with
// "reduce motion" on they show the end state and don't move.

const GOAL = 3;
const REGULAR = 6;
const DEAL = 4.5;
const FEE = 6;
const NEIGHBORS = 3;

const money = (n: number) => `$${n.toFixed(2)}`;

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => alive && setReduce(on));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Counts from `from` up to `to`, holds there, then starts again. */
function useCount(from: number, to: number, reduce: boolean): number {
  const [n, setN] = useState(from);
  useEffect(() => {
    if (reduce) return;
    let current = from;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      current = current >= to ? from : current + 1;
      setN(current);
      timer = setTimeout(tick, current >= to ? 2800 : 1000);
    };
    timer = setTimeout(tick, 1000);
    return () => clearTimeout(timer);
  }, [from, to, reduce]);
  return reduce ? to : n;
}

/** A circle that pops in when it's filled. */
function Dot({ icon, filled, reduce }: { icon: 'person' | 'home'; filled: boolean; reduce: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!filled || reduce) return;
    scale.setValue(0.6);
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [filled, reduce, scale]);
  return (
    <Animated.View style={[styles.dot, filled ? styles.dotFilled : styles.dotEmpty, { transform: [{ scale }] }]}>
      <MaterialIcons name={icon} size={18} color={filled ? colors.white : colors.textMuted} />
    </Animated.View>
  );
}

export function DealDemo() {
  const reduce = useReduceMotion();
  const joined = useCount(0, GOAL, reduce);
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fill, { toValue: joined / GOAL, duration: reduce ? 0 : 450, useNativeDriver: false }).start();
  }, [joined, reduce, fill]);
  const on = joined >= GOAL;

  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={`Example: once ${GOAL} customers join, the price drops from ${money(REGULAR)} to ${money(DEAL)} for everyone.`}
    >
      <Text style={styles.example}>EXAMPLE</Text>
      <View style={styles.row}>
        <View style={styles.dots}>
          {Array.from({ length: GOAL }, (_, i) => (
            <Dot key={i} icon="person" filled={i < joined} reduce={reduce} />
          ))}
        </View>
        <View style={styles.prices}>
          <Text style={[styles.oldPrice, on && styles.struck]}>{money(REGULAR)}</Text>
          <Text style={[styles.newPrice, !on && styles.faded]}>{money(DEAL)}</Text>
        </View>
      </View>
      <View style={styles.track}>
        <Animated.View
          style={[styles.fill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
        />
      </View>
      <Text style={[styles.caption, on && styles.captionOn]}>
        {on ? `The deal is on! Everyone pays ${money(DEAL)}` : `${joined} of ${GOAL} joined · ${money(DEAL)} once ${GOAL} join`}
      </Text>
    </View>
  );
}

export function PodDemo() {
  const reduce = useReduceMotion();
  const ordering = useCount(1, NEIGHBORS, reduce);
  const each = FEE / ordering;

  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={`Example: one ${money(FEE)} delivery to the pod's drop point, shared by ${NEIGHBORS} neighbors, is ${money(FEE / NEIGHBORS)} each.`}
    >
      <Text style={styles.example}>EXAMPLE</Text>
      <View style={styles.row}>
        <View style={styles.dots}>
          {Array.from({ length: NEIGHBORS }, (_, i) => (
            <Dot key={i} icon="home" filled={i < ordering} reduce={reduce} />
          ))}
        </View>
        <MaterialIcons name="arrow-forward" size={18} color={colors.textMuted} />
        <View style={styles.drop}>
          <MaterialIcons name="place" size={20} color={colors.primary} />
          <Text style={styles.dropText}>One drop point</Text>
        </View>
      </View>
      <Text style={styles.caption}>
        One {money(FEE)} delivery · {ordering} {ordering === 1 ? 'neighbor orders' : 'neighbors order'}
      </Text>
      <Text style={[styles.split, ordering >= NEIGHBORS && styles.captionOn]}>{money(each)} each</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.tint,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  example: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.sm },
  dots: { flexDirection: 'row', gap: spacing.sm },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dotFilled: { backgroundColor: colors.primary },
  dotEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.textMuted },
  prices: { alignItems: 'flex-end' },
  oldPrice: { fontSize: 15, fontWeight: '700', color: colors.text },
  struck: { color: colors.textMuted, fontWeight: '400', textDecorationLine: 'line-through' },
  newPrice: { fontSize: 20, fontWeight: '800', color: colors.primaryDark },
  faded: { opacity: 0.35 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.white, marginTop: spacing.md, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
  caption: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: spacing.sm },
  captionOn: { color: colors.primaryDark, fontWeight: '800' },
  drop: { alignItems: 'center' },
  dropText: { fontSize: 11, fontWeight: '700', color: colors.primaryDark },
  split: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 2 },
});
