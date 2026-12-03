// Pickup times as people say them: "3:45 PM", "today at 3:45 PM",
// "Tue, Nov 24 at 9:00 AM".

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function dayAndClock(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (d.toDateString() === now.toDateString()) return `today at ${clock(iso)}`;
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow at ${clock(iso)}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} at ${clock(iso)}`;
}

// The farm can still hand an order over for a day after "not picked".
export const LATE_CONFIRM_HOURS = 24;

export function addHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3600 * 1000).toISOString();
}

// A pickup time the customer chose (2026-12-02): "today, 9 AM–12 PM",
// "tomorrow, 3–5 PM" or "Sat, Dec 6, 9 AM–12 PM".
export function pickupWindow(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day =
    start.toDateString() === now.toDateString()
      ? 'today'
      : start.toDateString() === tomorrow.toDateString()
        ? 'tomorrow'
        : start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const part = (d: Date, withPeriod: boolean) => {
    const h = d.getHours() % 12 || 12;
    const m = d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : '';
    return `${h}${m}${withPeriod ? (d.getHours() < 12 ? ' AM' : ' PM') : ''}`;
  };
  const samePeriod = start.getHours() < 12 === end.getHours() < 12;
  return `${day}, ${part(start, !samePeriod)}–${part(end, true)}`;
}
