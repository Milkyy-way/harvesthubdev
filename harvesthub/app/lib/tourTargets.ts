import { useEffect, useRef, type RefObject } from 'react';
import type { View } from 'react-native';

// The things a guided tour can point at (2026-12-05). A screen registers a
// view under a name ("tab:dashboard", "savings:deals"), and the tour measures
// the real view on screen, so the highlight lands where the thing actually is
// on every phone. Before this the tab highlights were worked out from the
// window size, which put them in the wrong place on Android.

export type TourTarget = {
  ref: RefObject<View | null>;
  /** Bring the view on screen first, e.g. scroll to it. */
  reveal?: () => void;
};

const targets = new Map<string, TourTarget>();

export function registerTourTarget(name: string, target: TourTarget): () => void {
  targets.set(name, target);
  return () => {
    if (targets.get(name) === target) targets.delete(name);
  };
}

export function getTourTarget(name: string): TourTarget | undefined {
  return targets.get(name);
}

/** A ref to put on a View (with collapsable={false}) the tour can point at. */
export function useTourTarget(name: string, reveal?: () => void): RefObject<View | null> {
  const ref = useRef<View>(null);
  const revealRef = useRef(reveal);
  useEffect(() => {
    revealRef.current = reveal;
  });
  useEffect(
    () =>
      registerTourTarget(name, {
        ref,
        reveal: () => revealRef.current?.(),
      }),
    [name]
  );
  return ref;
}
