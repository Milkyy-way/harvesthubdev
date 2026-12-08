import { useState } from 'react';

// Save stays grey until something actually changes (the owner, 2026-12-05 on
// the farm's deal page; every edit screen since 2026-12-08). Give it the
// screen's values: it remembers them as first loaded (once `ready`) and says
// whether they differ now. A screen that stays open after saving calls
// `saved()`, so what was saved becomes the new starting point.
export function useChangeCheck(current: unknown, ready = true): { changed: boolean; saved: () => void } {
  const now = JSON.stringify(current) ?? '';
  const [start, setStart] = useState<string | null>(ready ? now : null);
  // Loaded (or just saved): remember these values. React allows this update
  // during render; it re-renders straight away with the new start.
  if (ready && start === null) setStart(now);
  return { changed: start !== null && start !== now, saved: () => setStart(null) };
}
