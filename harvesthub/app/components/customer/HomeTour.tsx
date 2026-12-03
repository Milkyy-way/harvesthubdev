import { useCallback, useEffect, useState, type RefObject } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radius, fonts } from '../../constants/theme';

// A short guided tour on the real Home screen, for a new customer's first
// visit (2026-12-02; the user picked it with the checklist, tips and a video).
// One thing lit up at a time, a sentence about it, Next or Skip. Four steps.

type Rect = { x: number; y: number; width: number; height: number };

type Step =
  | { kind: 'ref'; ref: RefObject<View | null>; title: string; body: string }
  | { kind: 'tab'; index: number; title: string; body: string };

const PAD = 6;

export function HomeTour({
  visible,
  searchRef,
  categoriesRef,
  tabCount,
  tabBarHeight,
  onDone,
}: {
  visible: boolean;
  searchRef: RefObject<View | null>;
  categoriesRef: RefObject<View | null>;
  tabCount: number;
  tabBarHeight: number;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  const steps: Step[] = [
    { kind: 'ref', ref: searchRef, title: 'Search', body: 'Look for food, like eggs or kale, or a farm by its name.' },
    { kind: 'ref', ref: categoriesRef, title: 'Browse', body: 'Or tap a category to see every farm that has it.' },
    { kind: 'tab', index: 2, title: 'Your orders', body: 'Your orders live here, with your pickup time and the code to show at the farm.' },
    { kind: 'tab', index: 1, title: 'Savings', body: 'What you save by buying direct, and more ways to save: Harvest Pass, group deals and pods.' },
  ];
  const step = steps[index];

  const measure = useCallback(() => {
    if (!step) return;
    if (step.kind === 'tab') {
      const slot = width / tabCount;
      const barTop = height - tabBarHeight;
      setRect({ x: slot * step.index + 4, y: barTop + 2, width: slot - 8, height: tabBarHeight - insets.bottom - 4 });
      return;
    }
    const node = step.ref.current;
    if (!node) {
      setRect(null);
      return;
    }
    node.measureInWindow((x, y, w, h) => setRect(w > 0 && h > 0 ? { x, y, width: w, height: h } : null));
    // index is what changes the step; the rest are stable for a visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, width, height, tabBarHeight, tabCount, insets.bottom]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(measure, 150);
    return () => clearTimeout(timer);
  }, [visible, measure]);

  if (!visible || !step) return null;

  const next = () => {
    if (index + 1 >= steps.length) {
      setIndex(0);
      onDone();
    } else {
      setRect(null);
      setIndex(index + 1);
    }
  };
  const skip = () => {
    setIndex(0);
    onDone();
  };

  const hole = rect
    ? { x: rect.x - PAD, y: rect.y - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : null;
  const below = hole ? hole.y + hole.height / 2 < height / 2 : true;
  const cardTop = hole ? (below ? hole.y + hole.height + spacing.md : undefined) : height / 3;
  const cardBottom = hole && !below ? height - hole.y + spacing.md : undefined;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={skip}>
      <View style={StyleSheet.absoluteFill}>
        {hole ? (
          <>
            <View style={[styles.dim, { left: 0, top: 0, width, height: Math.max(hole.y, 0) }]} />
            <View style={[styles.dim, { left: 0, top: hole.y + hole.height, width, height: Math.max(height - hole.y - hole.height, 0) }]} />
            <View style={[styles.dim, { left: 0, top: hole.y, width: Math.max(hole.x, 0), height: hole.height }]} />
            <View style={[styles.dim, { left: hole.x + hole.width, top: hole.y, width: Math.max(width - hole.x - hole.width, 0), height: hole.height }]} />
            <View pointerEvents="none" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} />
          </>
        ) : (
          <View style={[styles.dim, StyleSheet.absoluteFill]} />
        )}

        <View style={[styles.card, { top: cardTop, bottom: cardBottom }]} accessibilityViewIsModal>
          <Text style={styles.count}>
            {index + 1} of {steps.length}
          </Text>
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>
          <View style={styles.actions}>
            <Pressable onPress={skip} hitSlop={10} accessibilityRole="button">
              <Text style={styles.skip}>Skip tour</Text>
            </Pressable>
            <Pressable style={styles.next} onPress={next} accessibilityRole="button">
              <Text style={styles.nextText}>{index + 1 >= steps.length ? 'Start shopping' : 'Next'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' },
  ring: { position: 'absolute', borderRadius: radius.md, borderWidth: 2, borderColor: colors.white },
  card: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  count: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  title: { fontFamily: fonts.headlineBold, fontSize: 20, color: colors.text, marginTop: 2 },
  body: { fontSize: 14, lineHeight: 20, color: colors.text, marginTop: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  skip: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  next: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 22 },
  nextText: { color: colors.white, fontSize: 14.5, fontWeight: '700' },
});
