"""The farmer's Home (asked for 2026-11-28): a live feed of what's going on at
the farm, most urgent first.

- attention: "Needs you now", each item a short line with where to go, sorted
  by how soon it matters (orders about to become cancellable first).
- orders: counts for the work queues.
- deliveries: the coming delivery runs (a horizontal strip in the app).
- stock: every product, sold out and running low first (app/farmer_home/stock.py).
- deals: the farm's group deals worth knowing about now.
- setup: what's done of the "Get your farm ready" checklist (2026-12-05).

Money moved to the Dashboard tab (app/farmer_home/dashboard.py).
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.localtime import LOCAL_TZ
from app.deals import service as deals_service
from app.deals.models import GroupDeal
from app.delivery import service as delivery_service
from app.delivery.models import FarmDeliverySettings
from app.farmers.models import FarmerProfile
from app.farmer_home import stock
from app.orders.models import StoreOrder
from app.pickup import hours as pickup_hours
from app.pickup.rules import LATE_CONFIRM, NOT_READY_LIMIT
from app.products.models import Product

URGENT, WARN, INFO = "urgent", "warn", "info"
# Warn a while before a pickup order becomes cancellable by the customer.
PACK_SOON = NOT_READY_LIMIT - timedelta(hours=4)
# A pickup the customer chose a time for (2026-12-02): "pack now" this long
# before that time starts.
PACK_BEFORE_PICKUP = timedelta(hours=2)
OPEN_DEALS = ("scheduled", "early_access", "live", "goal_met", "full", "closing")


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _clock(value: datetime) -> str:
    local = _aware(value).astimezone(LOCAL_TZ)
    hour = local.hour % 12 or 12
    minute = f":{local.minute:02d}" if local.minute else ""
    return f"{hour}{minute} {'AM' if local.hour < 12 else 'PM'}"


def _day_and_clock(value: datetime, now: datetime) -> str:
    local, today = _aware(value).astimezone(LOCAL_TZ), now.astimezone(LOCAL_TZ)
    if local.date() == today.date():
        return f"today at {_clock(value)}"
    if local.date() == (today + timedelta(days=1)).date():
        return f"tomorrow at {_clock(value)}"
    if local.date() == (today - timedelta(days=1)).date():
        return f"yesterday at {_clock(value)}"
    return f"{local:%a}, {local:%b} {local.day} at {_clock(value)}"


def _hours_left(value: datetime, now: datetime) -> str:
    seconds = (_aware(value) - now).total_seconds()
    if seconds < 3600:
        return f"{max(1, int(seconds // 60))} min"
    hours = int(seconds // 3600)
    return f"{hours} hour{'' if hours == 1 else 's'}"


def _s(n: int) -> str:
    return "" if n == 1 else "s"


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + f" and {names[-1]}"


def _orders(db: Session, farmer_id, now: datetime) -> dict:
    rows = (
        db.query(StoreOrder)
        .filter(
            StoreOrder.farmer_id == farmer_id,
            StoreOrder.released_to_farmer_at.isnot(None),
            StoreOrder.status.in_(("pending_payment", "paid", "ready_for_pickup", "out_for_delivery", "not_picked")),
        )
        .all()
    )
    to_prepare = [so for so in rows if so.status in ("pending_payment", "paid")]
    ready = [so for so in rows if so.status == "ready_for_pickup"]
    ends = sorted(_aware(so.pickup_ends_at) for so in ready if so.pickup_ends_at and _aware(so.pickup_ends_at) > now)
    late_pickups = [
        so for so in to_prepare
        if so.fulfillment_method == "pickup"
        and (
            _aware(so.pickup_starts_at) - now <= PACK_BEFORE_PICKUP
            if so.pickup_starts_at is not None
            else now - _aware(so.released_to_farmer_at) >= PACK_SOON
        )
    ]
    upcoming = sorted(
        _aware(so.pickup_starts_at) for so in to_prepare
        if so.fulfillment_method == "pickup" and so.pickup_starts_at is not None and so not in late_pickups
    )
    missed = [so for so in rows if so.status == "not_picked" and so.not_picked_at and now - _aware(so.not_picked_at) < LATE_CONFIRM]
    oldest = min((_aware(so.released_to_farmer_at) for so in to_prepare), default=None)
    return {
        "to_prepare": len(to_prepare),
        "ready": len(ready),
        "on_the_way": sum(1 for so in rows if so.status == "out_for_delivery"),
        "missed_recently": len(missed),
        "oldest_waiting_since": oldest.isoformat() if oldest else None,
        "next_pickup_ends_at": ends[0].isoformat() if ends else None,
        # For "Needs you now", not sent to the app as is:
        "_late_pickups": late_pickups,
        "_next_pickup_starts": upcoming[0] if upcoming else None,
        "_ending_soon": [e for e in ends if e - now <= timedelta(hours=1)],
        "_missed": missed,
    }


def _stock(db: Session, farmer_id) -> list[dict]:
    products = db.query(Product).filter(Product.farmer_id == farmer_id).all()
    order = {stock.OUT: 0, stock.LOW: 1, stock.OK: 2}
    items = []
    for p in products:
        level = stock.level(p)
        base = p.stocked_to or p.quantity_available or 0
        items.append(
            {
                "id": str(p.id),
                "name": p.name,
                "image_url": p.image_url,
                "unit": p.unit,
                "price": float(p.price),
                "quantity": p.quantity_available,
                "stocked_to": p.stocked_to,
                "low_at": stock.low_at(p),
                "level": level,
                "is_active": p.is_active,
                # How full, 0..1, for the little bar under each product.
                "fill": round(min(1.0, p.quantity_available / base), 2) if base else 0.0,
            }
        )
    # Hidden products last; then sold out, running low, and the emptiest first.
    items.sort(key=lambda i: (not i["is_active"], order[i["level"]], i["fill"], i["quantity"], i["name"].lower()))
    return items


def _deals(db: Session, farmer_id, now: datetime) -> list[dict]:
    recent = now - timedelta(days=3)
    keep = []
    for d in deals_service.list_deals(db, farmer_id):
        if d["status"] in OPEN_DEALS or d["status"] == "draft":
            keep.append(d)
        elif d["status"] == "unlocked" and d["deadline_at"] and datetime.fromisoformat(d["deadline_at"]) >= recent:
            keep.append(d)
    return keep


def _attention(
    orders: dict, runs: list[dict], items: list[dict], deals: list[dict], now: datetime, has_pickup_hours: bool = True
) -> list[dict]:
    out = []

    def add(priority, tone, title, body, screen, **params):
        out.append({"priority": priority, "tone": tone, "title": title, "body": body, "action": {"screen": screen, "params": params}})

    if not items:
        add(1, URGENT, "Add your first product", "Customers can see your farm once it has something to sell.", "new_product")
    if not has_pickup_hours:
        # The user's choice (2026-12-02): no pickup orders until it's set.
        add(
            2, URGENT, "Set your pickup hours",
            "Customers choose a pickup time from your hours when they order. Until you set them, nobody can order pickup from you.",
            "pickup_hours",
        )

    late = orders["_late_pickups"]
    timed = sorted(_aware(so.pickup_starts_at) for so in late if so.pickup_starts_at is not None)
    if timed:
        # Customers chose these times: pack them before they start.
        first, ends = timed[0], min(_aware(so.pickup_ends_at) for so in late if so.pickup_ends_at is not None)
        when = f"The first pickup is {_day_and_clock(first, now)}" if first > now else "Customers can come now"
        add(
            5, URGENT, f"Pack {len(late)} order{_s(len(late))} now",
            f"{when}. Mark each one ready once it's packed. If one isn't ready by {_clock(ends)}, the customer can cancel it.",
            "orders", view="to_prepare",
        )
    elif late:
        oldest = min(_aware(so.released_to_farmer_at) for so in late)
        first = oldest + NOT_READY_LIMIT
        # Past the limit the customer can already cancel: say so, not a time
        # that has gone by (release check, 2026-11-28).
        when = (
            f"From {_day_and_clock(first, now)} the customer can cancel"
            if first > now
            else f"The customer can cancel {'it' if len(late) == 1 else 'them'} now"
        )
        add(
            5, URGENT, f"Pack {len(late)} order{_s(len(late))} now",
            f"Waiting since {_day_and_clock(oldest, now)}. {when}, and it counts as your cancellation.".replace("since today at", "since"),
            "orders", view="to_prepare",
        )
    others = orders["to_prepare"] - len(late)
    if others > 0:
        nxt = orders["_next_pickup_starts"]
        since = datetime.fromisoformat(orders["oldest_waiting_since"])
        body = (
            f"The next pickup is {_day_and_clock(nxt, now)}. Mark each one ready once it's packed."
            if nxt
            else f"The oldest came in {_day_and_clock(since, now)}. Mark each one ready once it's packed.".replace("came in today at", "came in at")
        )
        add(20, WARN, f"{others} order{_s(others)} to pack", body, "orders", view="to_prepare")

    out_of_stock = [i for i in items if i["is_active"] and i["level"] == stock.OUT]
    if out_of_stock:
        names = [i["name"] for i in out_of_stock]
        title = f"{names[0]} is sold out" if len(names) == 1 else f"{len(names)} products are sold out"
        add(
            15, URGENT, title,
            f"{'' if len(names) == 1 else _names(names) + ': '}customers can't order {'it' if len(names) == 1 else 'them'}. Add stock when you have more.",
            "product" if len(names) == 1 else "products", **({"id": out_of_stock[0]["id"]} if len(names) == 1 else {}),
        )

    for run in runs:
        starts, ends = datetime.fromisoformat(run["starts_at"]), datetime.fromisoformat(run["ends_at"])
        stops = f"{run['stop_count']} stop{_s(run['stop_count'])}"
        if run["status"] == "in_progress":
            add(10, INFO, "Delivery run in progress", f"{run['delivered_count']} of {run['stop_count']} stops delivered.", "delivery_run", id=run["id"])
        elif run["status"] == "scheduled" and ends <= now:
            # Never started: not "soon" any more (release check, 2026-11-28).
            add(
                6, URGENT, f"Delivery {run['label']} didn't start",
                f"{stops} still waiting, and the delivery window has passed. Open it to start the run or see the stops.",
                "delivery_run", id=run["id"],
            )
        elif run["status"] == "scheduled" and starts <= now:
            add(8, URGENT, f"Delivery {run['label']}", f"{stops}. The delivery window has started: start the run when you leave.", "delivery_run", id=run["id"])
        elif run["status"] == "scheduled" and starts - now <= timedelta(hours=12):
            add(18, WARN, f"Delivery {run['label']}", f"{stops}. Start the run when you leave.", "delivery_run", id=run["id"])

    ending = orders["_ending_soon"]
    if ending:
        add(22, WARN, f"{len(ending)} pickup{_s(len(ending))} end within the hour", f"The next ends at {_clock(ending[0])}.", "orders", view="ready")
    elif orders["ready"]:
        nxt = orders["next_pickup_ends_at"]
        body = f"The next pickup ends {_day_and_clock(datetime.fromisoformat(nxt), now)}." if nxt else "Their pickup time hasn't started yet."
        add(40, INFO, f"{orders['ready']} order{_s(orders['ready'])} waiting for pickup", body, "orders", view="ready")

    for d in deals:
        name = d["product_name"]
        deadline = datetime.fromisoformat(d["deadline_at"]) if d["deadline_at"] else None
        if d["status"] in ("early_access", "live") and deadline and deadline - now <= timedelta(hours=24) and d["households"] < d["goal"]:
            add(
                24, WARN, f"{name} deal closes in {_hours_left(deadline, now)}",
                f"{d['households']} of {d['goal']} customers. You can lower the goal{' or extend it once' if d['can_extend'] else ''}.",
                "deal", id=d["id"],
            )
        elif d["status"] == "unlocked":
            add(28, INFO, f"{name} deal worked", f"{d['households_paid']} of {d['households']} customers paid. Their orders are in your Orders tab.", "deal", id=d["id"])
        elif d["status"] in ("goal_met", "full"):
            add(45, INFO, f"{name} deal reached its goal", f"{d['households']} customers so far. It closes {_day_and_clock(deadline, now)}." if deadline else f"{d['households']} customers so far.", "deal", id=d["id"])
        elif d["status"] == "draft":
            add(60, INFO, f"Your {name} deal is a draft", "Publish it when you're ready, and members can join first.", "deal", id=d["id"])

    low = [i for i in items if i["is_active"] and i["level"] == stock.LOW]
    if low:
        add(
            35, WARN, f"{low[0]['name']} is running low" if len(low) == 1 else f"{len(low)} products running low",
            _names([f"{i['name']} ({i['quantity']} left)" for i in low[:4]]) + ("" if len(low) <= 4 else f" and {len(low) - 4} more") + ".",
            "product" if len(low) == 1 else "products", **({"id": low[0]["id"]} if len(low) == 1 else {}),
        )

    missed = orders["_missed"]
    if missed:
        until = min(_aware(so.not_picked_at) for so in missed) + LATE_CONFIRM
        add(
            50, INFO, f"{len(missed)} pickup{_s(len(missed))} missed",
            f"If they come by, you can still hand {'it' if len(missed) == 1 else 'them'} over until {_day_and_clock(until, now)}.",
            "orders", view="completed",
        )

    out.sort(key=lambda a: a["priority"])
    return out


def _setup(db: Session, farmer_id, has_products: bool, has_hours: bool) -> dict:
    """The new farm's checklist ticks itself off from what's really there."""
    farm = db.get(FarmerProfile, farmer_id)
    delivery = db.get(FarmDeliverySettings, farmer_id)
    published = (
        db.query(GroupDeal.id)
        .filter(GroupDeal.farmer_id == farmer_id, GroupDeal.status != "draft")
        .first()
        is not None
    )
    return {
        "profile": bool(farm and farm.photo_url and (farm.bio or "").strip()),
        "pickup_hours": has_hours,
        "product": has_products,
        "delivery": bool(delivery and (delivery.offers_delivery or delivery.offers_pod_delivery)),
        "deal": published,
    }


def build_home(db: Session, farmer_id) -> dict:
    now = datetime.now(timezone.utc)
    orders = _orders(db, farmer_id, now)
    runs = delivery_service.list_runs(db, farmer_id)["upcoming"]
    items = _stock(db, farmer_id)
    deals = _deals(db, farmer_id, now)
    has_hours = pickup_hours.has_hours(db, farmer_id)
    attention = _attention(orders, runs, items, deals, now, has_hours)
    return {
        "attention": attention,
        "orders": {k: v for k, v in orders.items() if not k.startswith("_")},
        "deliveries": runs,
        "stock": items,
        "deals": deals,
        "setup": _setup(db, farmer_id, bool(items), has_hours),
    }
