// Pickup hours and pickup times (2026-12-02) — app/pickup/router.py.

// One set of weekly hours: the same shape as a delivery window.
export interface WeeklyHours {
  weekday: number; // 0 = Monday
  start_time: string; // "09:00", America/New_York
  end_time: string;
}

// GET/PUT /farmers/me/pickup/settings
export interface PickupSettings {
  hours: WeeklyHours[];
  prep_hours: number;
  summary: string | null; // "Tue–Sat 9 AM–5 PM"
}

export interface PickupSlot {
  starts_at: string;
  ends_at: string;
  label: string; // "Sat, Dec 6 · 9 AM–12 PM"
  day: string; // "Today", "Tomorrow" or "Sat, Dec 6"
  time: string; // "9 AM–12 PM"
}

// GET /pickup/options?farmer_ids=
export interface FarmPickupOption {
  farmer_id: string;
  available: boolean;
  reason: string | null; // why there's nothing to choose
  hours_summary: string | null;
  prep_hours: number;
  slots: PickupSlot[];
}
