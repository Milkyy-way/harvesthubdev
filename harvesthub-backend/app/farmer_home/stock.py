"""Stock levels on the farmer's side (asked for 2026-11-28, migration 0044).

A product is "running low" at 20% or less of the quantity the farmer last set
(at least 1 left), and "sold out" at 0. Relative, not a fixed number: 5 left
of 200 lb is late, 5 left of 6 jars is fine. `stocked_to` is that last
quantity (set by app/farmer_products/service.py); orders, holds and deals
don't change it.

The farmer is told once per drop: the job below sends "running low" when a
product reaches low, and "sold out" when it reaches 0. Restocking clears it.
"""
import math
from collections import defaultdict
from datetime import datetime, timezone

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.notifications.service import Notice, notify_many
from app.products.models import Product

LOW_SHARE = 0.2
OK, LOW, OUT = "ok", "low", "out"
_RANK = {None: 0, OK: 0, LOW: 1, OUT: 2}


def low_at(product: Product) -> int:
    """Running low at this many left or fewer."""
    base = product.stocked_to if product.stocked_to else product.quantity_available
    return max(1, math.ceil((base or 0) * LOW_SHARE))


def level(product: Product) -> str:
    if product.quantity_available <= 0:
        return OUT
    return LOW if product.quantity_available <= low_at(product) else OK


def describe(product: Product) -> dict:
    """What the farmer's screens show for a product's stock."""
    return {"stock_level": level(product), "stocked_to": product.stocked_to, "low_at": low_at(product)}


def restocked(product: Product, quantity: int) -> None:
    """The farmer typed a stock number: that's the new full level."""
    product.quantity_available = quantity
    product.stocked_to = quantity
    product.stock_alert = None


def check_stock(db: Session, limit: int = 500) -> int:
    """The job (every 5 minutes): tell farmers about products that just ran
    low or sold out, one message per farm per run. Returns how many products
    were newly flagged."""
    threshold = func.greatest(1, func.ceil(func.coalesce(func.nullif(Product.stocked_to, 0), Product.quantity_available) * LOW_SHARE))
    rows = (
        db.query(Product)
        .filter(Product.is_active.is_(True), or_(Product.quantity_available <= threshold, Product.stock_alert.isnot(None)))
        .order_by(Product.farmer_id, Product.quantity_available)
        .limit(limit)
        .all()
    )
    news: dict = defaultdict(list)
    for product in rows:
        now_level = level(product)
        told = product.stock_alert
        if _RANK[now_level] > _RANK[told]:
            product.stock_alert = now_level
            news[product.farmer_id].append(product)
        elif _RANK[now_level] < _RANK[told]:
            # Back up (a cancelled order returned stock): no message, but a
            # later drop is announced again.
            product.stock_alert = None if now_level == OK else now_level
    db.commit()

    # stock_alert already makes each drop count once; the key only stops the
    # same run sending twice, so it names the run's moment and what it found.
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f")
    notices = []
    for farmer_id, products in news.items():
        items = [
            {"name": p.name, "quantity": p.quantity_available, "unit": p.unit, "level": p.stock_alert, "product_id": str(p.id)}
            for p in products
        ]
        kind = "stock_out" if any(i["level"] == OUT for i in items) else "stock_low"
        found = ",".join(f"{str(p.id)[:8]}{p.stock_alert[0]}" for p in products)[:120]
        notices.append(Notice(farmer_id, kind, {"items": items}, f"stock:{str(farmer_id)[:8]}:{stamp}:{found}"))
    if notices:
        notify_many(db, notices)
    return sum(len(p) for p in news.values())
