"""Pickup hours, and the pickup times a customer can choose (decided with the
user 2026-12-02; it replaces "3 hours from when the farm taps Ready").

  * The farm sets weekly pickup hours (America/New_York wall-clock, like its
    delivery windows) and how long it needs to pack an order (prep_hours).
  * At checkout the customer picks a block of up to SLOT inside those hours,
    from prep_hours after now and up to BOOK_AHEAD_DAYS ahead. It's stored on
    the store order (pickup_starts_at / pickup_ends_at) and is the pickup
    window: the reminders and "not picked" (app/pickup/service.py) run on it.
  * A farm with no pickup hours takes no pickup orders (the user's choice).
"""
import re
import uuid
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.localtime import LOCAL_TZ, to_local, window_label
from app.farmers.models import FarmerProfile
from app.pickup.models import FarmPickupHours, FarmPickupSettings

SLOT = timedelta(hours=3)
# A last block shorter than this joins the one before it (9 AM–12:30 PM, not
# 9–12 plus a 30-minute 12–12:30).
MIN_SLOT = timedelta(hours=1)
BOOK_AHEAD_DAYS = 7
DEFAULT_PREP_HOURS = 2
MAX_PREP_HOURS = 48
_MAX_RANGES = 21

NO_HOURS = "This farm isn't taking pickup orders yet."
CHOOSE = "Choose a pickup time. If you don't see any, update the app."
GONE = "That pickup time isn't available any more. Please choose another."
FULLY_BOOKED = "This farm has no pickup times left this week."

_DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def _hours(db: Session, farmer_id) -> list[FarmPickupHours]:
    return (
        db.query(FarmPickupHours)
        .filter(FarmPickupHours.farmer_id == farmer_id)
        .order_by(FarmPickupHours.weekday, FarmPickupHours.start_time)
        .all()
    )


def _prep_hours(db: Session, farmer_id) -> int:
    s = db.get(FarmPickupSettings, farmer_id)
    return s.prep_hours if s else DEFAULT_PREP_HOURS


def has_hours(db: Session, farmer_id) -> bool:
    return db.query(FarmPickupHours.id).filter(FarmPickupHours.farmer_id == farmer_id).first() is not None


def _clock(t: time, with_period: bool = True) -> str:
    hour = t.hour % 12 or 12
    text = f"{hour}:{t.minute:02d}" if t.minute else f"{hour}"
    return f"{text} {'AM' if t.hour < 12 else 'PM'}" if with_period else text


def _range(a: time, b: time) -> str:
    """'4–7 PM', or '9 AM–12 PM' when the halves of the day differ."""
    return f"{_clock(a, (a.hour < 12) != (b.hour < 12))}–{_clock(b)}"


def summary(rows: list[FarmPickupHours]) -> str | None:
    """'Mon–Fri 4–7 PM · Sat 9 AM–12 PM': days with the same hours together."""
    if not rows:
        return None
    by_day: dict[int, tuple] = {}
    for r in rows:
        by_day.setdefault(r.weekday, ())
        by_day[r.weekday] += ((r.start_time, r.end_time),)
    parts, day = [], 0
    while day < 7:
        if day not in by_day:
            day += 1
            continue
        end = day
        while end + 1 < 7 and by_day.get(end + 1) == by_day[day]:
            end += 1
        days = _DAYS[day] if end == day else f"{_DAYS[day]}–{_DAYS[end]}" if end > day + 1 else f"{_DAYS[day]}, {_DAYS[end]}"
        times = ", ".join(_range(a, b) for a, b in by_day[day])
        parts.append(f"{days} {times}")
        day = end + 1
    return " · ".join(parts)


# --- The farmer's Pickup hours screen ---------------------------------------------------


def get_settings(db: Session, farmer_id) -> dict:
    rows = _hours(db, farmer_id)
    return {
        "hours": [
            {"weekday": r.weekday, "start_time": r.start_time.strftime("%H:%M"), "end_time": r.end_time.strftime("%H:%M")}
            for r in rows
        ],
        "prep_hours": _prep_hours(db, farmer_id),
        "summary": summary(rows),
    }


def _parse_time(value: str) -> time:
    if not re.fullmatch(r"\d{2}:\d{2}", value or ""):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"'{value}' isn't a time like 16:00.")
    hour, minute = int(value[:2]), int(value[3:])
    if hour > 23 or minute > 59:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"'{value}' isn't a time like 16:00.")
    return time(hour, minute)


def update_settings(db: Session, farmer_id, hours: list[dict], prep_hours: int) -> dict:
    """Saves the whole screen at once; the hours replace the old ones. Orders
    already placed keep the time they were booked for."""
    if not 0 <= prep_hours <= MAX_PREP_HOURS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Packing time must be 0 to {MAX_PREP_HOURS} hours.")
    parsed: list[tuple[int, time, time]] = []
    for h in hours:
        weekday = int(h["weekday"])
        if not 0 <= weekday <= 6:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A day must be Monday to Sunday.")
        start, end = _parse_time(h["start_time"]), _parse_time(h["end_time"])
        if end <= start:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pickup hours must end after they start.")
        parsed.append((weekday, start, end))
    parsed = sorted(set(parsed))
    if len(parsed) > _MAX_RANGES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Up to {_MAX_RANGES} sets of hours.")
    for (day_a, _, end_a), (day_b, start_b, _) in zip(parsed, parsed[1:]):
        if day_a == day_b and start_b < end_a:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Two sets of hours on the same day overlap.")

    s = db.get(FarmPickupSettings, farmer_id)
    if s is None:
        s = FarmPickupSettings(farmer_id=farmer_id)
        db.add(s)
    s.prep_hours = prep_hours
    db.query(FarmPickupHours).filter(FarmPickupHours.farmer_id == farmer_id).delete()
    for weekday, start, end in parsed:
        db.add(FarmPickupHours(id=uuid.uuid4(), farmer_id=farmer_id, weekday=weekday, start_time=start, end_time=end))
    db.commit()
    return get_settings(db, farmer_id)


# --- What a customer can choose ------------------------------------------------------------


def _blocks(day: date, start: time, end: time) -> list[tuple[datetime, datetime]]:
    a = datetime.combine(day, start, tzinfo=LOCAL_TZ)
    last = datetime.combine(day, end, tzinfo=LOCAL_TZ)
    blocks = []
    while a < last:
        b = min(a + SLOT, last)
        if blocks and b - a < MIN_SLOT:
            blocks[-1] = (blocks[-1][0], b)
        else:
            blocks.append((a, b))
        a = b
    return blocks


def upcoming_slots(db: Session, farmer_id, now: datetime) -> list[tuple[datetime, datetime]]:
    """Blocks from the farm's packing time from now, up to BOOK_AHEAD_DAYS on."""
    rows = _hours(db, farmer_id)
    if not rows:
        return []
    earliest = now + timedelta(hours=_prep_hours(db, farmer_id))
    today = to_local(now).date()
    slots = []
    for offset in range(BOOK_AHEAD_DAYS + 1):
        day = today + timedelta(days=offset)
        for r in rows:
            if r.weekday == day.weekday():
                slots.extend(s for s in _blocks(day, r.start_time, r.end_time) if s[0] >= earliest)
    return sorted(slots)


def move_slots(db: Session, farmer_id, now: datetime, ahead_days: int, current_start: datetime | None = None) -> list[tuple[datetime, datetime]]:
    """A new pickup time for an order the farm packed late (2026-12-05): the
    farm's blocks with at least an hour left, starting within ahead_days. It's
    already packed, so no packing time; a block that has started counts, and
    the one the current window started in doesn't."""
    rows = _hours(db, farmer_id)
    if not rows:
        return []
    today = to_local(now).date()
    last_start = now + timedelta(days=ahead_days)
    slots = []
    for offset in range(ahead_days + 1):
        day = today + timedelta(days=offset)
        for r in rows:
            if r.weekday == day.weekday():
                slots.extend(
                    s for s in _blocks(day, r.start_time, r.end_time) if s[1] >= now + MIN_SLOT and s[0] <= last_start
                )
    if current_start is not None:
        slots = [s for s in slots if s[0] != current_start]
    return sorted(slots)


def _day_label(starts_at: datetime, now: datetime) -> str:
    day, today = to_local(starts_at).date(), to_local(now).date()
    if day == today:
        return "Today"
    if day == today + timedelta(days=1):
        return "Tomorrow"
    local = to_local(starts_at)
    return f"{local:%a}, {local:%b} {local.day}"


def slot_out(starts_at: datetime, ends_at: datetime, now: datetime) -> dict:
    label = window_label(starts_at, ends_at)
    return {
        "starts_at": starts_at.isoformat(),
        "ends_at": ends_at.isoformat(),
        "label": label,
        "day": _day_label(starts_at, now),
        "time": label.split(" · ")[1],
    }


def options(db: Session, farmer_ids: list[str], now: datetime) -> list[dict]:
    """For the cart: each farm's pickup times, or why it has none."""
    out = []
    for farmer_id in dict.fromkeys(farmer_ids):  # unique, in order
        try:
            fid = uuid.UUID(farmer_id)
        except ValueError:
            continue
        farmer = db.get(FarmerProfile, fid)
        if farmer is None:
            continue
        rows = _hours(db, fid)
        slots = upcoming_slots(db, fid, now) if rows else []
        reason = NO_HOURS if not rows else FULLY_BOOKED if not slots else None
        out.append(
            {
                "farmer_id": str(fid),
                "available": reason is None,
                "reason": reason,
                "hours_summary": summary(rows),
                "prep_hours": _prep_hours(db, fid),
                "slots": [slot_out(a, b, now) for a, b in slots],
            }
        )
    return out


def _parse_iso(value: str) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (AttributeError, ValueError):
        return None
    return parsed if parsed.tzinfo else None


def check_slot(db: Session, farmer_id: str, starts_at: str | None, now: datetime) -> dict:
    """Checkout's check of a chosen pickup time: the slot, or an error that
    stops the order being placed (the preview still prices it)."""
    try:
        farmer_id = uuid.UUID(str(farmer_id))
    except ValueError:
        return {"error": NO_HOURS}
    if not has_hours(db, farmer_id):
        return {"error": NO_HOURS}
    if not starts_at:
        return {"error": CHOOSE}
    wanted = _parse_iso(starts_at)
    for a, b in upcoming_slots(db, farmer_id, now):
        if wanted is not None and a == wanted:
            return {"starts_at": a, "ends_at": b, "label": window_label(a, b)}
    return {"error": GONE}
