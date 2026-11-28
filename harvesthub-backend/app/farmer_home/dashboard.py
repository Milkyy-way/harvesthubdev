"""The farmer's Dashboard tab (asked for 2026-11-28): the money, kept simple.

The questions it answers, in the farmer's words:
- How much did I earn last week, this month, this year?
- What did I sell, how much of it, and what was it worth? What sells most?
- What will HarvestHub pay me, and when? When did it last pay me?
- Do I owe HarvestHub anything?
- Can I get a statement for that period?

It adds up the same ledger rows as the statements (app/farmer_earnings/
statements.py), so a period's Dashboard and its statement always agree.
"Earned" is everything the farm made after HarvestHub's commission, refunds
and charges, cash sales included; "from HarvestHub" is what's left once the
cash the farmer already took at pickup is counted.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.localtime import LOCAL_TZ
from app.farmer_earnings import service as earnings_service
from app.farmer_earnings import statements
from app.orders.models import StoreOrderItem
from app.payouts.models import LedgerEntry
from app.payouts.service import pay_period_for
from app.products.models import Product

KINDS = ("week", "month", "year", "all")
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _today() -> date:
    return datetime.now(LOCAL_TZ).date()


def _current_start(kind: str, today: date) -> date:
    if kind == "week":
        return pay_period_for(today)[0]
    if kind == "month":
        return today.replace(day=1)
    return date(today.year, 1, 1)


def _step(kind: str, start: date, by: int) -> date:
    if kind == "week":
        return start + timedelta(days=7 * by)
    if kind == "month":
        index = start.year * 12 + start.month - 1 + by
        return date(index // 12, index % 12 + 1, 1)
    return date(start.year + by, 1, 1)


def _start_or_400(kind: str, start: str | None) -> date | None:
    if kind not in KINDS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pick a week, a month, a year or all time.")
    if kind == "all":
        return None
    if not start:
        return _current_start(kind, _today())
    try:
        day = date.fromisoformat(start)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bad date.")
    expected = _current_start(kind, day)
    if day != expected:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"A {kind} starts on {expected.isoformat()}.")
    return day


def _rows(db: Session, farmer_id, kind: str, start: date | None) -> list[dict]:
    if kind == "all":
        entries = db.query(LedgerEntry).filter(LedgerEntry.farmer_id == farmer_id).order_by(LedgerEntry.created_at).all()
    else:
        entries = statements.period_entries(db, farmer_id, kind, start).order_by(LedgerEntry.created_at).all()
    return statements.statement_rows(db, entries)


def _earned(row: dict) -> float:
    # What the row added to (or took off) the farm's takings: everything
    # except the cash it already holds.
    return row["sales"] + row["delivery_fee"] + row["commission"] + row["charges"]


def _summary(rows: list[dict]) -> dict:
    t = statements.statement_totals(rows)
    return {
        "earned": round(sum(_earned(r) for r in rows), 2),
        "sales": t["sales"],
        "delivery_fees": t["delivery_fee"],
        "commission": round(-t["commission"], 2),
        "refunds": round(-t["refunds"], 2),
        "charges": round(-t["charges"], 2),
        "cash_collected": round(-t["cash_collected"], 2),
        "from_harvesthub": t["net"],
        "orders": len({r["store_order_id"] for r in rows if r["type"] == "Sale"}),
    }


def _products(db: Session, rows: list[dict]) -> list[dict]:
    """What sold: per product, how many and what it was worth (before promos and refunds)."""
    sold = [r["store_order_id"] for r in rows if r["type"] == "Sale"]
    if not sold:
        return []
    lines = (
        db.query(
            StoreOrderItem.product_id,
            func.max(StoreOrderItem.product_name),
            func.max(StoreOrderItem.unit),
            func.sum(StoreOrderItem.quantity),
            func.sum(StoreOrderItem.line_total),
        )
        .filter(StoreOrderItem.store_order_id.in_(sold))
        .group_by(StoreOrderItem.product_id)
        .all()
    )
    photos = dict(db.query(Product.id, Product.image_url).filter(Product.id.in_([pid for pid, *_ in lines if pid])).all())
    out = [
        {
            "product_id": str(pid) if pid else None,
            "name": name,
            "unit": unit,
            "quantity": int(qty or 0),
            "amount": round(float(amount or 0), 2),
            "image_url": photos.get(pid),
        }
        for pid, name, unit, qty, amount in lines
    ]
    out.sort(key=lambda p: (-p["amount"], -p["quantity"], p["name"].lower()))
    return out


def _series(rows: list[dict], kind: str, start: date | None, first_day: date | None, today: date) -> list[dict]:
    """Earnings per day (a week or a month), per month (a year), or per month
    or year (all time), as {key, label, amount, current}."""
    by_day: dict = defaultdict(float)
    for r in rows:
        by_day[date.fromisoformat(r["date"])] += _earned(r)

    if kind in ("week", "month"):
        first, last = statements.period_bounds(kind, start)
        days = [first + timedelta(days=i) for i in range((last - first).days + 1)]
        totals = {d: 0.0 for d in days}
        for day, amount in by_day.items():
            # An entry made just after midnight on a week's last day can sit
            # in that pay week while its local date is the next day.
            totals[min(max(day, first), last)] += amount
        return [
            {
                "key": d.isoformat(),
                "label": _DAYS[d.weekday()] if kind == "week" else str(d.day),
                "amount": round(totals[d], 2),
                "current": d == today,
            }
            for d in days
        ]

    if kind == "year":
        months = defaultdict(float)
        for day, amount in by_day.items():
            months[day.month] += amount
        return [
            {"key": f"{start.year}-{m:02d}", "label": _MONTHS[m - 1], "amount": round(months[m], 2), "current": (start.year, m) == (today.year, today.month)}
            for m in range(1, 13)
        ]

    # All time: months since the first sale, or years once that's over two years.
    if first_day is None:
        return []
    if (today.year - first_day.year) * 12 + today.month - first_day.month >= 24:
        years = defaultdict(float)
        for day, amount in by_day.items():
            years[day.year] += amount
        return [
            {"key": str(y), "label": str(y), "amount": round(years[y], 2), "current": y == today.year}
            for y in range(first_day.year, today.year + 1)
        ]
    months = defaultdict(float)
    for day, amount in by_day.items():
        months[(day.year, day.month)] += amount
    out, y, m = [], first_day.year, first_day.month
    while (y, m) <= (today.year, today.month):
        out.append({"key": f"{y}-{m:02d}", "label": _MONTHS[m - 1], "amount": round(months[(y, m)], 2), "current": (y, m) == (today.year, today.month)})
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _first_day(db: Session, farmer_id) -> date | None:
    first = db.query(func.min(LedgerEntry.created_at)).filter(LedgerEntry.farmer_id == farmer_id).scalar()
    if first is None:
        return None
    first = first if first.tzinfo else first.replace(tzinfo=timezone.utc)
    return first.astimezone(LOCAL_TZ).date()


def _money(db: Session, farmer_id) -> dict:
    """What's coming, what's owed, and the last payment. Not tied to the period picked."""
    e = earnings_service.get_farmer_earnings(db, farmer_id)
    being_sent = [
        {"amount": p["breakdown"]["net"], "period_start": p["period_start"], "period_end": p["period_end"]}
        for p in e["payouts"]
        if p["status"] == "pending_disbursement" and p["breakdown"]["net"] > 0
    ]
    # Each week not yet prepared is paid the Friday after it ends. Anything
    # owed (a cash-heavy week) comes off the next one; a week that stays
    # negative pays nothing and carries on, like the Friday sweep does.
    carry = e["owed_carrying"]
    upcoming = []
    for week in sorted(e["open_periods"], key=lambda p: p["period_start"]):
        amount = round(week["breakdown"]["net"] + carry, 2)
        if amount <= 0:
            carry = amount
            continue
        carry = 0.0
        upcoming.append(
            {
                "amount": amount,
                "date": week["payout_prepared_on"],
                "period_start": week["period_start"],
                "period_end": week["period_end"],
                "so_far": week["is_current_week"],
            }
        )
    owed = round(-carry, 2) if carry < 0 else 0.0
    next_payout = upcoming[0] if upcoming else None
    paid = [p for p in e["payouts"] if p["status"] == "paid" and p["breakdown"]["net"] > 0]
    paid.sort(key=lambda p: (p["disbursed_at"] or "", p["period_end"]), reverse=True)
    last_paid = (
        {"amount": paid[0]["breakdown"]["net"], "paid_on": paid[0]["disbursed_at"], "period_start": paid[0]["period_start"], "period_end": paid[0]["period_end"]}
        if paid
        else None
    )
    return {
        "next_payout": next_payout,
        "upcoming": upcoming,
        "being_sent": being_sent,
        "owed": owed,
        "last_paid": last_paid,
        "lifetime_paid_out": e["lifetime_paid_out"],
        "lifetime_earnings": e["lifetime_earnings"],
    }


def build_dashboard(db: Session, farmer_id, kind: str = "month", start: str | None = None) -> dict:
    begin = _start_or_400(kind, start)
    today = _today()
    rows = _rows(db, farmer_id, kind, begin)
    first_day = _first_day(db, farmer_id)
    summary = _summary(rows)
    products = _products(db, rows)
    previous = None
    if kind != "all":
        before = _step(kind, begin, -1)
        previous = {"start": before.isoformat(), "earned": round(sum(_earned(r) for r in _rows(db, farmer_id, kind, before)), 2)}
    end = statements.period_bounds(kind, begin)[1] if kind != "all" else today
    return {
        "period": {"kind": kind, "start": begin.isoformat() if begin else None, "end": end.isoformat()},
        "first_sale_on": first_day.isoformat() if first_day else None,
        "summary": {**summary, "items_sold": sum(p["quantity"] for p in products), "product_count": len(products)},
        "previous": previous,
        "series": _series(rows, kind, begin, first_day, today),
        "products": products,
        "money": _money(db, farmer_id),
    }
