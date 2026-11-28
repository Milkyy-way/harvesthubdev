// Calendar periods for the Dashboards' Week / Month / Year / All control. A
// period is named by its first day, 'YYYY-MM-DD' (the backend's `start`).
// Built from numbers, never `new Date('2026-11-01')`, which is UTC midnight
// and shows as Oct 31 on a US phone. A week is the farmer's pay week,
// Saturday to Friday (2026-11-28); the customer Dashboard has no Week.

export type PeriodKind = 'week' | 'month' | 'year' | 'all';

export type Period = { kind: PeriodKind; start: string };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function iso(y: number, m: number): string {
  return `${y}-${String(m).padStart(2, '0')}-01`;
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fromIso(start: string): Date {
  const [y, m, d] = start.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}

function parts(start: string): { y: number; m: number } {
  const [y, m] = start.split('-').map(Number);
  return { y, m };
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** The Saturday that starts the pay week a day falls in. */
function saturdayOf(d: Date): Date {
  return addDays(d, -((d.getDay() + 1) % 7)); // Sat 0 days back, Sun 1, ... Fri 6
}

function short(d: Date): string {
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

/** This week, month or year (or all time), from the phone's date. */
export function currentPeriod(kind: PeriodKind, today = new Date()): Period {
  const y = today.getFullYear();
  if (kind === 'week') return { kind, start: isoDay(saturdayOf(today)) };
  return { kind, start: kind === 'year' ? iso(y, 1) : iso(y, today.getMonth() + 1) };
}

/** The week, month or year before (-1) or after (+1). */
export function stepPeriod(period: Period, by: -1 | 1): Period {
  if (period.kind === 'week') return { ...period, start: isoDay(addDays(fromIso(period.start), 7 * by)) };
  const { y, m } = parts(period.start);
  if (period.kind === 'year') return { ...period, start: iso(y + by, 1) };
  const index = y * 12 + (m - 1) + by;
  return { ...period, start: iso(Math.floor(index / 12), (index % 12) + 1) };
}

/** Switching between Week, Month and Year keeps you around the same time. */
export function switchKind(period: Period, kind: PeriodKind, today = new Date()): Period {
  if (kind === 'all') return { kind, start: period.start };
  const { y, m } = parts(period.start);
  const isNow = period.kind === 'all' || period.start === currentPeriod(period.kind, today).start;
  if (kind === 'year') return { kind, start: iso(y, 1) };
  if (kind === 'month') {
    if (period.kind === 'week') return { kind, start: iso(y, m) };
    // Year → Month: the current month in the current year, else that year's December.
    return { kind, start: y === today.getFullYear() ? currentPeriod('month', today).start : iso(y, 12) };
  }
  // To Week: this week when looking at now, else the last week of that month or year.
  if (isNow) return currentPeriod('week', today);
  const lastDay = period.kind === 'year' ? new Date(y, 11, 31) : new Date(y, m, 0);
  return { kind, start: isoDay(saturdayOf(lastDay)) };
}

/** "Nov 22 – 28", "November 2026", "2026", "All time". */
export function periodTitle(period: Period, today = new Date()): string {
  const { y, m } = parts(period.start);
  if (period.kind === 'all') return 'All time';
  if (period.kind === 'week') {
    const first = fromIso(period.start);
    const last = addDays(first, 6);
    const end = last.getMonth() === first.getMonth() ? String(last.getDate()) : short(last);
    return `${short(first)} – ${end}${last.getFullYear() !== today.getFullYear() ? `, ${last.getFullYear()}` : ''}`;
  }
  return period.kind === 'year' ? String(y) : `${MONTHS[m - 1]} ${y}`;
}

/** For sentences: "this week", "in the week of Nov 15", "in November", "in 2026", "so far". */
export function periodPhrase(period: Period, today = new Date()): string {
  const { y, m } = parts(period.start);
  if (period.kind === 'all') return 'so far';
  if (period.kind === 'week') {
    return period.start === currentPeriod('week', today).start ? 'this week' : `in the week of ${short(fromIso(period.start))}`;
  }
  if (period.kind === 'year') return `in ${y}`;
  return y === today.getFullYear() ? `in ${MONTHS[m - 1]}` : `in ${MONTHS[m - 1]} ${y}`;
}

/** Short name of a period for "+2 vs Oct" / "vs 2025" / "vs Nov 15". */
export function shortName(start: string, kind: PeriodKind): string {
  const { y, m } = parts(start);
  if (kind === 'week') return short(fromIso(start));
  return kind === 'year' ? String(y) : MONTHS[m - 1].slice(0, 3);
}

/** Whether there's anything to step back to: not before the first order (or sale). */
export function canGoBack(period: Period, firstOrderOn: string | null): boolean {
  if (period.kind === 'all' || !firstOrderOn) return false;
  const first = currentPeriod(period.kind, fromIso(firstOrderOn));
  return period.start > first.start;
}

/** Not past the current week, month or year. */
export function canGoForward(period: Period, today = new Date()): boolean {
  if (period.kind === 'all') return false;
  return period.start < currentPeriod(period.kind, today).start;
}
