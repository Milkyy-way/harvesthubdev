from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.cart.models import CartItem
from app.products.models import Product
from app.farmers.models import FarmerProfile
from app.checkout.schemas import CheckoutGroupRequest
from app.promotions.service import apply_promo
from app.core.pricing import MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL, SMALL_ORDER_FEE, SMALL_ORDER_FEE_BELOW, service_fees
from app.core.tax import compute_item_tax
from app.membership.service import has_member_benefits
from app.delivery import service as delivery_service
from app.pickup import hours as pickup_hours


def _empty_preview(is_member: bool) -> dict:
    return {
        "groups": [],
        "grand_total": 0.0,
        "is_member": is_member,
        "member_savings": 0.0,
        "member_potential_savings": 0.0,
        "member_min_subtotal": MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL,
        "items_subtotal": 0.0,
        "small_order_fee": 0.0,
        "small_order_fee_below": SMALL_ORDER_FEE_BELOW,
        "pay_at_farm": False,
    }


def build_checkout_preview(
    db: Session, customer_id: str, groups: list[CheckoutGroupRequest], payment_method: str = "card"
) -> dict:
    """A live estimate, not an order — nothing is written here. Items/
    prices/quantities are read fresh from cart_items on every call (never
    trusts client-supplied amounts); fulfillment_method and promo_code are
    the only inputs the client actually controls.

    Harvest Pass: a member pays no service fee when this checkout's items
    subtotal (every farm in it, before promo codes) reaches
    MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL. The waived amount is reported per
    farm as member_savings (snapshotted onto the store order). For a
    non-member, member_potential_savings is what Harvest Pass would have
    saved them — the checkout upsell.

    The service fee is app/core/pricing.py::service_fees: 5% of each farm's
    items, plus 30¢ once (on the first farm) when the items come to less than
    $25. Paying at the farm (payment_method 'cash_on_pickup') takes the fee
    off as a discount, cash_discount."""
    is_member = has_member_benefits(db, customer_id)
    now = datetime.now(timezone.utc)
    requested_farmer_ids = [g.farmer_id for g in groups]
    if not requested_farmer_ids:
        return _empty_preview(is_member)

    rows = (
        db.query(CartItem, Product, FarmerProfile)
        .join(Product, Product.id == CartItem.product_id)
        .join(FarmerProfile, FarmerProfile.id == Product.farmer_id)
        # Hidden products are never priced or ordered, even if a stale cart
        # still holds one (hiding also clears it from carts — see
        # app/farmer_products/service.py::update_product).
        .filter(
            CartItem.customer_id == customer_id,
            Product.farmer_id.in_(requested_farmer_ids),
            Product.is_active.is_(True),
        )
        .all()
    )

    items_by_farmer: dict[str, list[dict]] = {}
    farmer_by_id: dict[str, FarmerProfile] = {}
    for item, product, farmer in rows:
        fid = str(farmer.id)
        farmer_by_id[fid] = farmer
        items_by_farmer.setdefault(fid, []).append(
            {
                "product_id": str(item.product_id),
                "name": product.name,
                "unit": product.unit,
                "price": float(product.price),
                "quantity": item.quantity,
                "line_total": round(float(product.price) * item.quantity, 2),
                "tax_category": product.tax_category,
                "keep_cold": bool(product.keep_cold),
            }
        )

    items_subtotal = round(
        sum(i["line_total"] for g in groups if g.farmer_id in farmer_by_id for i in items_by_farmer.get(g.farmer_id, [])),
        2,
    )
    pay_at_farm = payment_method == "cash_on_pickup"
    priced_groups = [g for g in groups if g.farmer_id in farmer_by_id]
    fees = service_fees(
        [round(sum(i["line_total"] for i in items_by_farmer.get(g.farmer_id, [])), 2) for g in priced_groups],
        is_member,
        pay_at_farm,
    )
    fee_by_group = {id(g): f for g, f in zip(priced_groups, fees)}

    result_groups = []
    grand_total = 0.0
    member_savings_total = 0.0
    potential_savings_total = 0.0
    for group in groups:
        farmer = farmer_by_id.get(group.farmer_id)
        if farmer is None:
            continue  # nothing in the cart for this farmer (stale request) — skip, don't error the whole preview

        items = sorted(items_by_farmer.get(group.farmer_id, []), key=lambda i: i["name"])
        subtotal = round(sum(i["line_total"] for i in items), 2)

        discount, applied_code, promo_error = apply_promo(db, group.farmer_id, group.promo_code, subtotal, customer_id)

        # Delivery: the farm's own fee (it keeps all of it), to the customer's
        # saved address, in a window the farm still takes orders for.
        delivery = (
            delivery_service.check_slot(db, group.farmer_id, customer_id, group.delivery_starts_at, group.pod_id)
            if group.fulfillment_method == "delivery"
            else None
        )
        delivery_fee = delivery.get("delivery_fee", 0.0) if delivery else 0.0
        # Pickup: a time the customer chose inside the farm's pickup hours
        # (2026-12-02). The preview still prices it while none is chosen.
        pickup = (
            pickup_hours.check_slot(db, group.farmer_id, group.pickup_starts_at, now)
            if group.fulfillment_method == "pickup"
            else None
        )
        fee = fee_by_group[id(group)]
        service_fee, member_savings = fee["service_fee"], fee["member_savings"]
        member_savings_total += member_savings
        potential_savings_total += fee["member_potential"]

        # Per-item, not a single blended rate over the whole subtotal — a
        # farm's cart can mix raw/prepared items, which tax differently
        # (see app/core/tax.py). The promo discount is prorated across
        # items by their share of subtotal before each item's own rate
        # applies. Round only once, on the aggregate, to avoid compounding
        # cent-level drift from rounding each item individually.
        tax_total = 0.0
        for i in items:
            item_discount_share = discount * (i["line_total"] / subtotal) if subtotal > 0 else 0.0
            item_taxable = max(i["line_total"] - item_discount_share, 0.0)
            tax_total += compute_item_tax(farmer.address_state, i["tax_category"], item_taxable)
        tax = round(tax_total, 2)

        farm_total = round(max(subtotal - discount, 0.0) + delivery_fee + service_fee + tax, 2)
        grand_total += farm_total

        result_groups.append(
            {
                "farmer_id": group.farmer_id,
                "farm_name": farmer.farm_name,
                "address_street": farmer.address_street,
                "address_city": farmer.address_city,
                "address_state": farmer.address_state,
                "address_zip": farmer.address_zip,
                "latitude": farmer.latitude,
                "longitude": farmer.longitude,
                "fulfillment_method": group.fulfillment_method,
                "items": items,
                "subtotal": subtotal,
                "promo_code": applied_code,
                "promo_discount": discount,
                "promo_error": promo_error,
                "delivery_fee": delivery_fee,
                "delivery_window_starts_at": delivery.get("starts_at") if delivery else None,
                "delivery_window_ends_at": delivery.get("ends_at") if delivery else None,
                "delivery_window_label": delivery.get("label") if delivery else None,
                "delivery_address_line": delivery.get("address_line") if delivery else None,
                "delivery_error": delivery.get("error") if delivery else None,
                "pickup_starts_at": pickup.get("starts_at") if pickup else None,
                "pickup_ends_at": pickup.get("ends_at") if pickup else None,
                "pickup_window_label": pickup.get("label") if pickup else None,
                "pickup_error": pickup.get("error") if pickup else None,
                "pod_id": delivery.get("pod_id") if delivery else None,
                "pod_name": delivery.get("pod_name") if delivery else None,
                "pod_drop_version": delivery.get("pod_drop_version") if delivery else None,
                "pod_savings": delivery.get("pod_savings", 0.0) if delivery else 0.0,
                "pod_full_fee": delivery.get("pod_full_fee") if delivery else None,
                "pod_fee_low": delivery.get("pod_fee_low") if delivery else None,
                "charge_at": delivery.get("charge_at") if delivery else None,
                "service_fee": service_fee,
                "fixed_fee": fee["fixed_fee"],
                "cash_discount": fee["cash_discount"],
                "member_savings": member_savings,
                "tax": tax,
                "farm_total": farm_total,
            }
        )

    return {
        "groups": result_groups,
        "grand_total": round(grand_total, 2),
        "is_member": is_member,
        "member_savings": round(member_savings_total, 2),
        "member_potential_savings": round(potential_savings_total, 2),
        "member_min_subtotal": MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL,
        "items_subtotal": items_subtotal,
        # The 30¢ added because the items are under small_order_fee_below
        # (0 at the farm, where there's no card payment).
        "small_order_fee": SMALL_ORDER_FEE if any(f["fixed_fee"] for f in fees) else 0.0,
        "small_order_fee_below": SMALL_ORDER_FEE_BELOW,
        "pay_at_farm": pay_at_farm,
    }
