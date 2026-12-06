import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { getTourTarget } from '../../lib/tourTargets';
import { DealDemo, PodDemo } from './Demos';

// A guided tour across the tabs (2026-12-05). It replaces the Home-only tour
// of 2026-12-02, which guessed where the tab buttons were and was off on
// Android. Each step lights up one real thing on screen (see
// lib/tourTargets.ts), moving to another tab first if needed, and says what
// it's for. Steps can carry a small moving example (components/tour/Demos.tsx).
//
// The provider lives in a (tabs) layout so the tour keeps going while it
// switches tabs; a screen starts it with useTour().start({...}).

export type TourStep = {
  /** A name from lib/tourTargets.ts. None, or not found in time: the card sits in the middle. */
  target?: string;
  /** Go to this screen first. */
  screen?: Href;
  title: string;
  body: string;
  demo?: 'deal' | 'pod';
};

export type TourRun = {
  steps: TourStep[];
  /** The last step's button, e.g. "Start shopping". */
  finishLabel: string;
  /** Where to go when the tour ends, finished or skipped. */
  returnTo?: Href;
  onDone?: () => void;
};

type Rect = { x: number; y: number; width: number; height: number };

const TourContext = createContext<{ start: (run: TourRun) => void; running: boolean }>({
  start: () => {},
  running: false,
});

export const useTour = () => useContext(TourContext);

export function TourProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [run, setRun] = useState<{ id: number; run: TourRun } | null>(null);
  const current = useRef<TourRun | null>(null);

  const start = useCallback((next: TourRun) => {
    current.current = next;
    setRun((prev) => ({ id: (prev?.id ?? 0) + 1, run: next }));
  }, []);

  const finish = useCallback(() => {
    const done = current.current;
    current.current = null;
    setRun(null);
    if (done?.returnTo) router.navigate(done.returnTo);
    done?.onDone?.();
  }, [router]);

  const value = useMemo(() => ({ start, running: run !== null }), [start, run]);

  return (
    <TourContext.Provider value={value}>
      {children}
      {run ? <TourOverlay key={run.id} run={run.run} onDone={finish} /> : null}
    </TourContext.Provider>
  );
}

const PAD = 6;
const POLL_MS = 150;
const GIVE_UP_MS = 4000;

const same = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

function TourOverlay({ run, onDone }: { run: TourRun; onDone: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // The modal's real size: on Android it covers the system bars too, which
  // the window size leaves out.
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const step = run.steps[index];

  // Each step: go to its screen, scroll the thing into view, then measure it
  // until it stops moving (or give up and show the card in the middle).
  useEffect(() => {
    if (!step) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let revealed = false;
    let last: Rect | null = null;
    const startedAt = Date.now();
    setReady(false);
    if (step.screen) router.navigate(step.screen);

    const settle = (found: Rect | null) => {
      setRect(found);
      setReady(true);
    };
    const poll = () => {
      if (cancelled) return;
      if (!step.target) return settle(null);
      if (Date.now() - startedAt > GIVE_UP_MS) return settle(last);
      const target = getTourTarget(step.target);
      const node = target?.ref.current;
      if (!target || !node) {
        timer = setTimeout(poll, POLL_MS);
        return;
      }
      node.measureInWindow((x, y, width, height) => {
        if (cancelled) return;
        const found = width > 0 && height > 0 ? { x, y, width, height } : null;
        // Laid out now, so the screen knows where it is: scroll it into view
        // once, then measure again until it stops moving.
        if (found && !revealed) {
          revealed = true;
          target.reveal?.();
          last = null;
        } else if (found && last && same(found, last)) {
          return settle(found);
        } else {
          last = found;
        }
        timer = setTimeout(poll, POLL_MS);
      });
    };
    timer = setTimeout(poll, step.screen ? 350 : 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // The step is what changes; router is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (!step) return null;
  const isLast = index + 1 >= run.steps.length;
  const next = () => (isLast ? onDone() : setIndex(index + 1));

  const { width: W, height: H } = size;
  const hole = ready && rect ? { x: rect.x - PAD, y: rect.y - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 } : null;

  // The card goes below the lit-up thing when that's in the top half, above
  // it otherwise; if it fits neither way it sits at the bottom of the screen.
  const minTop = insets.top + spacing.sm;
  const maxBottom = H - insets.bottom - spacing.sm;
  let cardTop = Math.max(minTop, (H - cardHeight) / 2);
  if (hole) {
    const belowTop = hole.y + hole.height + spacing.md;
    const aboveTop = hole.y - spacing.md - cardHeight;
    const fitsBelow = belowTop + cardHeight <= maxBottom;
    const fitsAbove = aboveTop >= minTop;
    const preferBelow = hole.y + hole.height / 2 < H / 2;
    if (preferBelow ? fitsBelow : !fitsAbove && fitsBelow) cardTop = belowTop;
    else if (fitsAbove) cardTop = aboveTop;
    else cardTop = Math.max(minTop, maxBottom - cardHeight);
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onDone}>
      <View
        style={StyleSheet.absoluteFill}
        onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
      >
        {hole ? (
          <>
            <View style={[styles.dim, { left: 0, right: 0, top: 0, height: Math.max(hole.y, 0) }]} />
            <View style={[styles.dim, { left: 0, right: 0, top: hole.y + hole.height, bottom: 0 }]} />
            <View style={[styles.dim, { left: 0, top: hole.y, width: Math.max(hole.x, 0), height: hole.height }]} />
            <View style={[styles.dim, { left: hole.x + hole.width, width: Math.max(W - hole.x - hole.width, 0), top: hole.y, height: hole.height }]} />
            <View pointerEvents="none" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} />
          </>
        ) : (
          <View style={[styles.dim, StyleSheet.absoluteFill]} />
        )}

        {ready ? (
          <View
            style={[styles.card, { top: cardTop, opacity: cardHeight ? 1 : 0 }]}
            onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
            accessibilityViewIsModal
          >
            <Text style={styles.count}>
              {index + 1} of {run.steps.length}
            </Text>
            <Text style={styles.title} accessibilityRole="header">
              {step.title}
            </Text>
            <Text style={styles.body}>{step.body}</Text>
            {step.demo === 'deal' ? <DealDemo /> : step.demo === 'pod' ? <PodDemo /> : null}
            <View style={styles.actions}>
              {isLast ? (
                <View />
              ) : (
                <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button">
                  <Text style={styles.skip}>Skip tour</Text>
                </Pressable>
              )}
              <Pressable style={styles.next} onPress={next} accessibilityRole="button">
                <Text style={styles.nextText}>{isLast ? run.finishLabel : 'Next'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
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
