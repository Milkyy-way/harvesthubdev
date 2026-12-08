import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet, useWindowDimensions } from 'react-native';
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
//
// Fixed 2026-12-06 after testing on a OnePlus 7T:
// - Positions are measured from the top corner of the tabs (`origin` below),
//   not taken as they come. On older Android versions measureInWindow counts
//   from below the status bar, while the tour's dim layer starts at the top of
//   the screen, so every highlight sat one status bar too high.
// - The card always stays on screen, its text scrolls if it's too tall, and
//   Next / Skip are always visible. Before, a group deals card could end up
//   below the screen with no way out but closing the app.
// - The highlight follows its target while the screen finishes loading, and
//   scrolls it back into view if loading pushed it off screen.
// - A slow screen shows a spinner and "Skip tour" instead of a dim screen.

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
  // The top corner of the tabs, which is the top of the screen: everything
  // the tour points at is measured against it.
  const origin = useRef<View>(null);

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
      <View ref={origin} style={styles.root} collapsable={false}>
        {children}
      </View>
      {run ? <TourOverlay key={run.id} run={run.run} origin={origin} onDone={finish} /> : null}
    </TourContext.Provider>
  );
}

const PAD = 6;
const POLL_MS = 150;
/** Once the card is up: how often to check the lit-up thing hasn't moved. */
const FOLLOW_MS = 300;
/** Not found or still moving by then: show the card anyway. */
const GIVE_UP_MS = 3000;
/** Show a spinner and "Skip tour" if a step takes longer than this. */
const SLOW_MS = 500;
/** Scroll-into-view tries per step, and the gap between them. */
const MAX_REVEALS = 3;
const REVEAL_GAP_MS = 700;

const same = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (!!a &&
    !!b &&
    Math.abs(a.x - b.x) < 1 &&
    Math.abs(a.y - b.y) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1);

/** Where a view is in the window, or null if it isn't laid out (or doesn't answer). */
function measure(node: View | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    const late = setTimeout(() => resolve(null), 500);
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(late);
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
  });
}

function TourOverlay({ run, origin, onDone }: { run: TourRun; origin: RefObject<View | null>; onDone: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // The modal's real size: on Android it covers the system bars too, which
  // the window size leaves out.
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const step = run.steps[index];

  const { width: W, height: H } = size;
  const minTop = insets.top + spacing.sm;
  const maxBottom = H - insets.bottom - spacing.sm;
  // The measuring loop runs across renders; it reads the latest screen edges here.
  const edges = useRef({ minTop, maxBottom });
  edges.current = { minTop, maxBottom };

  // Each step: go to its screen, scroll the thing into view, measure it until
  // it stops moving, then show the card (or show it without a highlight if
  // the thing doesn't turn up in time). After that, keep following it.
  useEffect(() => {
    if (!step) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    let shown = false;
    let shownRect: Rect | null = null;
    let last: Rect | null = null;
    let reveals = 0;
    let revealedAt = 0;
    setReady(false);
    setRect(null);
    setSlow(false);
    setCardHeight(0);
    const slowTimer = setTimeout(() => !cancelled && setSlow(true), SLOW_MS);
    if (step.screen) router.navigate(step.screen);

    // On screen enough to point at: some of it between the status bar and the
    // bottom edge.
    const onScreen = (r: Rect) => r.y + r.height > edges.current.minTop + 24 && r.y < edges.current.maxBottom - 24;

    const show = (found: Rect | null) => {
      shown = true;
      shownRect = found;
      clearTimeout(slowTimer);
      setRect(found);
      setReady(true);
    };
    const later = () => {
      if (!cancelled) timer = setTimeout(tick, shown ? FOLLOW_MS : POLL_MS);
    };

    const tick = async () => {
      if (cancelled) return;
      if (!step.target) return show(null);
      const target = getTourTarget(step.target);
      const [base, found] = await Promise.all([measure(origin.current), measure(target?.ref.current)]);
      if (cancelled) return;
      const now = Date.now();
      const late = now - startedAt > GIVE_UP_MS;
      const r = found ? { x: found.x - (base?.x ?? 0), y: found.y - (base?.y ?? 0), width: found.width, height: found.height } : null;

      if (!r) {
        // Not there (yet): the screen may still be loading.
        if (!shown && late) show(null);
        return later();
      }
      // Scroll it into view: once to start with, and again if loading pushed
      // it off screen.
      if (target?.reveal && reveals < MAX_REVEALS && (reveals === 0 || (!onScreen(r) && now - revealedAt > REVEAL_GAP_MS))) {
        reveals += 1;
        revealedAt = now;
        target.reveal();
        last = null;
        return later();
      }
      const visible = onScreen(r) ? r : null;
      if (!shown) {
        // Show the card once it has stopped moving.
        if ((last && same(r, last)) || late) show(visible);
        else last = r;
      } else if (!same(visible, shownRect)) {
        // It moved while the card was up, e.g. the screen finished loading.
        shownRect = visible;
        setRect(visible);
      }
      later();
    };
    timer = setTimeout(tick, step.screen ? 350 : 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(slowTimer);
    };
    // The step is what changes; router and origin are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (!step) return null;
  const isLast = index + 1 >= run.steps.length;
  const next = () => (isLast ? onDone() : setIndex(index + 1));

  // The highlight, kept within the screen (a tall section can run off it).
  let hole: Rect | null = null;
  if (ready && rect) {
    const top = Math.max(rect.y - PAD, 0);
    const bottom = Math.min(rect.y + rect.height + PAD, H);
    const left = Math.max(rect.x - PAD, 0);
    const right = Math.min(rect.x + rect.width + PAD, W);
    if (bottom > top && right > left) hole = { x: left, y: top, width: right - left, height: bottom - top };
  }

  // The card goes below the lit-up thing when that's in the top half, above
  // it otherwise. If it fits neither way it sits at the bottom of the screen,
  // and it never goes past the screen's edges.
  const room = Math.max(maxBottom - minTop, 0);
  const shownHeight = Math.min(cardHeight, room);
  let cardTop = (H - shownHeight) / 2;
  if (hole) {
    const belowTop = hole.y + hole.height + spacing.md;
    const aboveTop = hole.y - spacing.md - shownHeight;
    const fitsBelow = belowTop + shownHeight <= maxBottom;
    const fitsAbove = aboveTop >= minTop;
    const preferBelow = hole.y + hole.height / 2 < H / 2;
    if (preferBelow ? fitsBelow : !fitsAbove && fitsBelow) cardTop = belowTop;
    else if (fitsAbove) cardTop = aboveTop;
    else cardTop = maxBottom - shownHeight;
  }
  cardTop = Math.min(Math.max(cardTop, minTop), Math.max(minTop, maxBottom - shownHeight));

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onDone}>
      <View
        style={StyleSheet.absoluteFill}
        onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
      >
        {hole ? (
          <>
            <View style={[styles.dim, { left: 0, right: 0, top: 0, height: hole.y }]} />
            <View style={[styles.dim, { left: 0, right: 0, top: hole.y + hole.height, bottom: 0 }]} />
            <View style={[styles.dim, { left: 0, top: hole.y, width: hole.x, height: hole.height }]} />
            <View style={[styles.dim, { left: hole.x + hole.width, width: Math.max(W - hole.x - hole.width, 0), top: hole.y, height: hole.height }]} />
            <View pointerEvents="none" style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} />
          </>
        ) : (
          <View style={[styles.dim, StyleSheet.absoluteFill]} />
        )}

        {ready ? (
          <View
            style={[styles.card, { top: cardTop, maxHeight: room, opacity: cardHeight ? 1 : 0 }]}
            onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
            accessibilityViewIsModal
          >
            <ScrollView style={styles.cardScroll} bounces={false} showsVerticalScrollIndicator={cardHeight >= room}>
              <Text style={styles.count}>
                {index + 1} of {run.steps.length}
              </Text>
              <Text style={styles.title} accessibilityRole="header">
                {step.title}
              </Text>
              <Text style={styles.body}>{step.body}</Text>
              {step.demo === 'deal' ? <DealDemo /> : step.demo === 'pod' ? <PodDemo /> : null}
            </ScrollView>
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
        ) : slow ? (
          // Still finding the next thing: never just a dim screen.
          <View style={[styles.waiting, { bottom: insets.bottom + spacing.lg }]}>
            <ActivityIndicator color={colors.white} />
            <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button">
              <Text style={styles.waitingSkip}>Skip tour</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
  cardScroll: { flexGrow: 0, flexShrink: 1 },
  count: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  title: { fontFamily: fonts.headlineBold, fontSize: 20, color: colors.text, marginTop: 2 },
  body: { fontSize: 14, lineHeight: 20, color: colors.text, marginTop: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  skip: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  next: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 22 },
  nextText: { color: colors.white, fontSize: 14.5, fontWeight: '700' },
  waiting: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  waitingSkip: { color: colors.white, fontSize: 14.5, fontWeight: '700' },
});
