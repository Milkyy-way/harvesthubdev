"""What each notification says, per channel. One function per kind; each
takes the context dict its caller passes to notify() and returns a Message.

Which channels a kind uses is decided here (Message.channels); the user's
own settings can then turn push/email/SMS off. Text messages are kept to the
time-sensitive order updates — they cost money per message.
"""
import html
from dataclasses import dataclass, field
from datetime import date, datetime, timezone

from app.core.localtime import LOCAL_TZ, window_label  # dates are shown in US Eastern
from app.core.pricing import MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL

PUSH, EMAIL, SMS = "push", "email", "sms"


@dataclass
class Message:
    title: str  # push title and email subject
    body: str  # push body — one or two short sentences
    channels: tuple[str, ...]
    url: str | None = None  # app screen a tap on the push opens
    email_paragraphs: list[str] = field(default_factory=list)  # plain text, escaped when rendered
    email_rows: list[tuple[str, str]] = field(default_factory=list)  # label/value table, e.g. a receipt
    sms: str | None = None


def _days(n) -> str:
    n = int(n or 5)
    return "1 day" if n == 1 else f"{n} days"


def _money(amount) -> str:
    return f"${float(amount or 0):,.2f}"


def _date(value: datetime | date | str | None) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    if not isinstance(value, datetime):  # a plain date, e.g. a pay period
        return f"{value:%b} {value.day}"
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    local = value.astimezone(LOCAL_TZ)
    return f"{local:%b} {local.day}"


def _items(count: int) -> str:
    return f"{count} item" if count == 1 else f"{count} items"


def _sms(text: str) -> str:
    return f"HarvestHub: {text} Reply STOP to opt out."


# --- Customers ---------------------------------------------------------------------


def order_placed(ctx: dict) -> Message:
    """ctx: the order as build_order_out() returns it."""
    order = ctx["order"]
    rows: list[tuple[str, str]] = []
    for so in order["store_orders"]:
        rows.append((so["farm_name"], ""))
        for item in so["items"]:
            rows.append((f"  {item['quantity']} × {item['product_name']}", _money(item["line_total"])))
        if so["promo_discount"]:
            rows.append(("  Promo", f"−{_money(so['promo_discount'])}"))
        if so.get("cash_discount"):
            rows.append(("  Service fee", _money(so["cash_discount"])))
            rows.append(("  Pay-at-farm discount", f"−{_money(so['cash_discount'])}"))
        elif so["service_fee"]:
            rows.append(("  Service fee", _money(so["service_fee"])))
        if so["delivery_fee"]:
            rows.append(("  Delivery", _money(so["delivery_fee"])))
        if so["tax"]:
            rows.append(("  Tax", _money(so["tax"])))
    rows.append(("Total", _money(order["grand_total"])))

    cash = (order.get("payment") or {}).get("payment_method") == "cash_on_pickup"
    paragraphs = [
        "Thanks for your order! Here's your receipt.",
        "Pay in cash when you pick up." if cash else "Paid by card.",
        "We'll let you know as soon as each farm has your order ready. For a pickup you'll get a 4-digit code: "
        "show it at the farm, and they'll hand over your order.",
        *([] if cash else ["If you cancel, you get everything back except the service fee."]),
    ]
    for so in order["store_orders"]:
        if so["fulfillment_method"] == "delivery" and so.get("delivery"):
            paragraphs.append(
                f"Delivery from {so['farm_name']}: {so['delivery']['window_label']}, to "
                f"{so['delivery_address_street']}. We'll tell you when it's on the way."
            )
            continue
        address = ", ".join(
            p for p in (so["pickup_address_street"], so["pickup_address_city"], so["pickup_address_state"]) if p
        )
        if address:
            paragraphs.append(f"Pickup at {so['farm_name']}: {address}")
    return Message(
        title="Your HarvestHub order",
        body="Thanks for your order! Your receipt is in your email.",
        channels=(EMAIL,),
        url=f"/(customer)/orders/{order['id']}",
        email_paragraphs=paragraphs,
        email_rows=rows,
    )


def _as_dt(value) -> datetime:
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _clock(value) -> str:
    """'3:45 PM' in the marketplace's time."""
    local = _as_dt(value).astimezone(LOCAL_TZ)
    hour = local.hour % 12 or 12
    minute = f":{local.minute:02d}" if local.minute else ""
    return f"{hour}{minute} {'AM' if local.hour < 12 else 'PM'}"


def _day_and_clock(value) -> str:
    """'today at 3:45 PM', else 'Tue, Nov 24 at 9 AM'."""
    local = _as_dt(value).astimezone(LOCAL_TZ)
    if local.date() == datetime.now(LOCAL_TZ).date():
        return f"today at {_clock(value)}"
    return f"{local:%a}, {local:%b} {local.day} at {_clock(value)}"


_CODE_HINT = "Show this code at the farm and they'll hand over your order. Only share it once the order is in your hands."


def order_ready(ctx: dict) -> Message:
    """ctx: farm_name, order_id, pickup_address, cash_total (None for card),
    code, starts_at, ends_at, later (the window starts later, not now), late
    (packed after the customer's time started, 2026-12-05: just the facts,
    the order screen has the buttons)."""
    farm = ctx["farm_name"]
    cash = ctx.get("cash_total")
    code = ctx.get("code")
    pay = f" Bring {_money(cash)} in cash." if cash else ""
    where = f" at {ctx['pickup_address']}" if ctx.get("pickup_address") else ""
    late = bool(ctx.get("late"))
    if ctx.get("later"):
        when = f"from {_day_and_clock(ctx['starts_at'])} until {_clock(ctx['ends_at'])}"
        title = "Your order is packed"
        intro = f"{farm} has your order packed. Pick it up{where} {when}."
    elif late:
        when = f"by {_clock(ctx['ends_at'])}"
        title = "Your order is ready, sorry for the wait"
        intro = f"{farm} has your order packed and ready for pickup{where}. Please pick it up {when}."
    else:
        when = f"by {_clock(ctx['ends_at'])}"
        title = "Your order is ready for pickup"
        intro = f"Good news — {farm} has your order packed and ready for pickup{where}. Please pick it up {when}."
    policy = (
        []
        if late
        else [
            "Need more time? You can add one extra hour from the order in the app. If it isn't picked up in time, "
            "it goes back on sale" + ("." if cash else " and isn't refunded.")
        ]
    )
    return Message(
        title=title,
        body=f"Pick up at {farm} {when}. Your code: {code}.{pay}",
        channels=(PUSH, EMAIL, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            intro,
            f"Your pickup code: {code}",
            _CODE_HINT,
            *([f"Please bring {_money(cash)} in cash."] if cash else []),
            *policy,
        ],
        sms=_sms(f"Your order from {farm} is ready for pickup{where} {when}. Code: {code}.{pay}"),
    )


def order_ready_choose_time(ctx: dict) -> Message:
    """ctx: farm_name, order_id, choose_by. Packed after the customer's pickup
    time ended (2026-12-05): no window until they choose a new time."""
    farm = ctx["farm_name"]
    by = _day_and_clock(ctx["choose_by"])
    return Message(
        title="Your order is packed",
        body=f"{farm} has packed your order. Please choose a pickup time by {by}.",
        channels=(PUSH, EMAIL, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[f"{farm} has packed your order.", f"Please choose a pickup time in the app by {by}."],
        sms=_sms(f"{farm} has packed your order. Please choose a pickup time in the HarvestHub app by {by}."),
    )


def pickup_open(ctx: dict) -> Message:
    """ctx: farm_name, order_id, code, ends_at, cash_total. The window the farm
    set for later has started."""
    farm = ctx["farm_name"]
    cash = ctx.get("cash_total")
    pay = f" Bring {_money(cash)} in cash." if cash else ""
    return Message(
        title="Your order is ready for pickup now",
        body=f"Pick up at {farm} by {_clock(ctx['ends_at'])}. Your code: {ctx['code']}.{pay}",
        channels=(PUSH, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        sms=_sms(f"Your order from {farm} is ready now. Pick up by {_clock(ctx['ends_at'])}. Code: {ctx['code']}.{pay}"),
    )


def pickup_reminder(ctx: dict) -> Message:
    """ctx: farm_name, order_id, code, ends_at. One hour left."""
    return Message(
        title="1 hour left to pick up",
        body=f"Your order from {ctx['farm_name']} is waiting until {_clock(ctx['ends_at'])}. Your code: {ctx['code']}.",
        channels=(PUSH,),
        url=f"/(customer)/orders/{ctx['order_id']}",
    )


def pickup_last_call(ctx: dict) -> Message:
    """ctx: farm_name, order_id, ends_at. 15 minutes left, and the one extra
    hour still available."""
    farm = ctx["farm_name"]
    return Message(
        title="15 minutes left. Need another hour?",
        body=f"Your order from {farm} is waiting until {_clock(ctx['ends_at'])}. Tap to add one more hour.",
        channels=(PUSH, EMAIL, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"Your order from {farm} is waiting for you until {_clock(ctx['ends_at'])}.",
            "Running late? Open the order in the app and tap “Add 1 hour”. You can do this once.",
            "If it isn't picked up in time, it goes back on sale.",
        ],
        sms=_sms(f"15 minutes left to pick up your order from {farm}. Need more time? Add 1 hour in the app."),
    )


def pickup_final(ctx: dict) -> Message:
    """ctx: farm_name, order_id, ends_at. 15 minutes left of the extra hour."""
    farm = ctx["farm_name"]
    return Message(
        title="15 minutes left to pick up",
        body=f"Your order from {farm} is waiting until {_clock(ctx['ends_at'])}. This is the last reminder.",
        channels=(PUSH, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        sms=_sms(f"15 minutes left to pick up your order from {farm} (until {_clock(ctx['ends_at'])})."),
    )


def pickup_missed(ctx: dict) -> Message:
    """ctx: farm_name, order_id, cash (bool). The window ended."""
    farm = ctx["farm_name"]
    if ctx.get("cash"):
        body = f"Your order from {farm} wasn't picked up in time, so it went back on sale. Did you collect it? Let us know in the app."
        paragraphs = [
            f"Your order from {farm} wasn't picked up by the end of its pickup time, so it went back on sale. "
            "You haven't paid anything.",
            "Did you actually collect it? Please tell us on the order in the app.",
            "After 2 cash orders that aren't picked up, you'll need to pay in the app.",
        ]
    else:
        body = f"Your order from {farm} wasn't picked up in time. As our pickup policy says, it isn't refunded."
        paragraphs = [
            f"Your order from {farm} wasn't picked up by the end of its pickup time, so it went back on sale.",
            "As our pickup policy says, orders that aren't picked up aren't refunded. If something went wrong "
            "(for example, the farm was closed when you came), report a problem on the order within 24 hours.",
        ]
    return Message(
        title="Your order wasn't picked up",
        body=body,
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=paragraphs,
    )


def picked_up(ctx: dict) -> Message:
    """ctx: farm_name, order_id. The farm confirmed the handover."""
    return Message(
        title="Enjoy your order!",
        body=f"You picked up your order from {ctx['farm_name']}. Tap to rate it.",
        channels=(PUSH,),
        url=f"/(customer)/orders/{ctx['order_id']}",
    )


def order_not_ready(ctx: dict) -> Message:
    """ctx: farm_name, order_id. The farm hasn't packed it by the start of the
    customer's pickup time (or, without one, within a day). Just the fact
    (the user's choice, 2026-12-06): the order screen has the Cancel button."""
    body = f"{ctx['farm_name']} hasn't packed your order yet."
    return Message(
        title="Your order isn't ready yet",
        body=body,
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[body],
    )


def late_order_refunded(ctx: dict) -> Message:
    """ctx: farm_name, order_id, refund, cash, why ('not_picked': packed late
    and not picked up; 'no_time': packed after the pickup time ended and no
    new time chosen). The app cancelled it with everything back."""
    farm = ctx["farm_name"]
    refund = ctx.get("refund") or 0
    if ctx.get("why") == "no_time":
        title = "Your order was cancelled and refunded" if refund else "Your order was cancelled"
        body = f"You didn't choose a new pickup time, so we cancelled your {farm} order" + (
            f" and refunded {_money(refund)}." if refund else "."
        )
    else:
        title = "Your order was refunded" if refund else "Your order was cancelled"
        body = f"{farm} packed your order late and it wasn't picked up, so we've " + (
            f"refunded {_money(refund)}." if refund else "cancelled it."
        )
    return Message(
        title=title,
        body=body,
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[body] + (["Refunds usually show on your card in 5–10 business days."] if refund else []),
    )


def problem_received(ctx: dict) -> Message:
    """ctx: farm_name, order_id."""
    return Message(
        title="We got your report",
        body=f"Thanks for telling us about your order from {ctx['farm_name']}. We'll look into it within 2 business days.",
        channels=(EMAIL,),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"Thanks for telling us what went wrong with your order from {ctx['farm_name']}.",
            "We'll look into it and get back to you within 2 business days.",
        ],
    )


def problem_refunded(ctx: dict) -> Message:
    """ctx: farm_name, order_id, amount, note."""
    amount = _money(ctx["amount"])
    return Message(
        title="We've refunded you",
        body=f"We've refunded {amount} for your order from {ctx['farm_name']}.",
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"We looked into the problem with your order from {ctx['farm_name']} and refunded {amount} to your card.",
            *([ctx["note"]] if ctx.get("note") else []),
            "It can take 5–10 business days to appear.",
        ],
    )


def problem_declined(ctx: dict) -> Message:
    """ctx: farm_name, order_id, note."""
    return Message(
        title="About your report",
        body=f"We looked into your order from {ctx['farm_name']}. Open the order to see what we found.",
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"We looked into the problem you reported with your order from {ctx['farm_name']}, and we couldn't refund it.",
            *([ctx["note"]] if ctx.get("note") else []),
            "If you have more to tell us, reply to this email.",
        ],
    )


def order_cancelled_by_farm(ctx: dict) -> Message:
    """ctx: farm_name, order_id, reason, refund_amount (0 for cash/unpaid)."""
    farm = ctx["farm_name"]
    refund = ctx.get("refund_amount") or 0
    refund_line = f"We've refunded {_money(refund)} to your card." if refund else "You haven't been charged for it."
    return Message(
        title="A farm cancelled your order",
        body=f"{farm} can't fill your order. {refund_line}",
        channels=(PUSH, EMAIL, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"Sorry — {farm} had to cancel your order.",
            *([f"Their reason: {ctx['reason']}"] if ctx.get("reason") else []),
            refund_line + (" It can take 5–10 business days to appear." if refund else ""),
        ],
        sms=_sms(f"{farm} cancelled your order. {refund_line}"),
    )


def out_for_delivery(ctx: dict) -> Message:
    """ctx: farm_name, order_id, stops_before (deliveries ahead of this one)."""
    farm, ahead = ctx["farm_name"], ctx.get("stops_before") or 0
    ahead_text = f"{ahead} stop{'s' if ahead != 1 else ''} before yours"
    return Message(
        title="Your order is on the way",
        body=f"{farm} is out delivering — {ahead_text}.",
        channels=(PUSH, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        sms=_sms(f"{farm} is out delivering your order — {ahead_text}."),
    )


def delivery_next(ctx: dict) -> Message:
    """ctx: farm_name, order_id, to_pod."""
    farm = ctx["farm_name"]
    where = "your pod's drop point" if ctx.get("to_pod") else "you"
    return Message(
        title="You're next!",
        body=f"{farm} is heading to {where} now.",
        channels=(PUSH, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        sms=_sms(f"You're next! {farm} is heading to {where} now with your order."),
    )


def delivered(ctx: dict) -> Message:
    """ctx: farm_name, order_id, has_photo, note; for a pod order also
    to_pod, drop_address and cold_hours (None without cold items)."""
    farm = ctx["farm_name"]
    photo = " There's a photo of where it was left in the app." if ctx.get("has_photo") else ""
    note = f" Note from the farm: {ctx['note']}" if ctx.get("note") else ""
    place = ""
    if ctx.get("to_pod"):
        address = f" at {ctx['drop_address']}" if ctx.get("drop_address") else ""
        place = f" It's at your pod's drop point{address}."
        if ctx.get("cold_hours"):
            place += f" It has cold items, so please collect it within {ctx['cold_hours']} hours."
    return Message(
        title="Your order was delivered",
        body=f"{farm} delivered your order.{place or photo}",
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"{farm} delivered your order.{place}{photo}{note}",
            "Something not right? Open the order in the app to let us know.",
        ],
    )


def free_period_ending(ctx: dict) -> Message:
    """ctx: ends_at, joined (bool), first_charge (amount, when joined), in_pod,
    saved (what Harvest Pass has saved so far), last_day (the second reminder)."""
    when = _date(ctx["ends_at"])
    saved = float(ctx.get("saved") or 0)
    so_far = f"You've saved {_money(saved)} with it so far. " if saved > 0 else ""
    if ctx.get("joined"):
        return Message(
            title=f"Your Harvest Pass plan starts {when}" if ctx.get("last_day") else "Your Harvest Pass continues soon",
            body=f"{so_far}Your free month ends {when}, and your plan starts then: {_money(ctx.get('first_charge'))}.",
            channels=(PUSH, EMAIL),
            url="/(customer)/harvest-pass",
            email_paragraphs=[
                f"Your free month of Harvest Pass ends on {when}.",
                *([f"So far it has saved you {_money(saved)} in service fees."] if saved > 0 else []),
                f"You've already chosen a plan, so it simply continues: {_money(ctx.get('first_charge'))} "
                f"will be charged to your card on {when}.",
                "Changed your mind? Cancel any time before then in the app (Account → Harvest Pass) and you won't be charged.",
            ],
        )
    return Message(
        title="Last day of your free Harvest Pass"
        if ctx.get("last_day")
        else f"Your free Harvest Pass ends in {_days(ctx.get('days_left'))}",
        body=f"{so_far}Join before {when} to keep skipping the service fee"
        + (" and keep your pod." if ctx.get("in_pod") else f" on ${MEMBER_FREE_SERVICE_FEE_MIN_SUBTOTAL:.0f}+ orders."),
        channels=(PUSH, EMAIL),
        url="/(customer)/harvest-pass",
        email_paragraphs=[
            f"Your free month of Harvest Pass ends on {when}.",
            *([f"So far it has saved you {_money(saved)} in service fees."] if saved > 0 else []),
            "To keep skipping the service fee on your orders, join Harvest Pass in the app (Account → Harvest Pass) "
            "before then. Nothing is charged until your free month is over.",
            *(
                ["Neighborhood Pods are for Harvest Pass members, so without it you'll leave your pod at the end of that delivery cycle."]
                if ctx.get("in_pod")
                else []
            ),
        ],
    )


def free_period_ended(ctx: dict) -> Message:
    return Message(
        title="Your free Harvest Pass has ended",
        body="Join Harvest Pass to keep skipping service fees.",
        channels=(PUSH, EMAIL),
        url="/(customer)/harvest-pass",
        email_paragraphs=[
            "Your free month of Harvest Pass is over — we hope you enjoyed it.",
            "You can join any time in the app (Account → Harvest Pass) to keep skipping the service fee on your orders.",
        ],
    )


def membership_payment_failed(ctx: dict) -> Message:
    """ctx: amount."""
    return Message(
        title="Harvest Pass payment didn't go through",
        body="Please update your card to keep your Harvest Pass benefits.",
        channels=(PUSH, EMAIL),
        url="/(customer)/harvest-pass",
        email_paragraphs=[
            f"We couldn't charge {_money(ctx.get('amount'))} for your Harvest Pass.",
            "We'll try again over the next few days. To keep your benefits, update your card in the app "
            "(Account → Harvest Pass → Update card).",
        ],
    )


# --- Neighborhood Pods -------------------------------------------------------------


def _pod_url(ctx: dict) -> str:
    return f"/(customer)/pods/{ctx['pod_id']}"


def _members_text(count: int) -> str:
    return f"{count} member" if count == 1 else f"{count} members"


def pod_active(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, delivery_day."""
    return Message(
        title="Your pod is live!",
        body=f"{ctx['pod_name']} is active. Order for {ctx['delivery_day']} and collect at your drop point.",
        channels=(PUSH, EMAIL),
        url=_pod_url(ctx),
        email_paragraphs=[
            f"{ctx['pod_name']} has enough neighbors and is now active.",
            f"Your delivery day is {ctx['delivery_day']}. When you check out, choose your pod for delivery. Each farm's "
            "delivery fee is split evenly among the members who order, and your card is charged once, when that "
            "farm's orders close.",
        ],
    )


def pod_member_joined(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, first_name, needed (more needed to go live)."""
    more = f" {ctx['needed']} more to go live." if ctx.get("needed") else ""
    return Message(
        title="A neighbor joined your pod",
        body=f"{ctx['first_name']} joined {ctx['pod_name']}.{more}",
        channels=(PUSH,),
        url=_pod_url(ctx),
    )


def pod_invite_declined(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, label."""
    who = ctx.get("label") or "A neighbor"
    return Message(
        title="Pod invite declined",
        body=f"{who} said no to joining {ctx['pod_name']}.",
        channels=(PUSH,),
        url=_pod_url(ctx),
    )


def _when(value) -> str:
    local = value.astimezone(LOCAL_TZ)
    hour = local.hour % 12 or 12
    minute = f":{local.minute:02d}" if local.minute else ""
    return f"{local:%b} {local.day} at {hour}{minute} {'AM' if local.hour < 12 else 'PM'}"


def pod_order_scheduled(ctx: dict) -> Message:
    """ctx: farm_name, order_id, charge_at."""
    when = _when(ctx["charge_at"])
    return Message(
        title="Your pod order is in",
        body=f"Nothing charged yet. Orders from {ctx['farm_name']} close {when}, then your card is charged once.",
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"Your order from {ctx['farm_name']} is in, and nothing has been charged yet.",
            f"Orders close on {when}. Then the delivery fee is split evenly among the members who ordered, and your "
            "saved card is charged once for your exact total. You can cancel for free until then.",
        ],
    )


def pod_order_reminder(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, farm_name, ordered, total, share, cutoff, has_ordered."""
    state = f"{ctx['ordered']} of {ctx['total']} members have ordered from {ctx['farm_name']}, so delivery is {_money(ctx['share'])} each right now."
    when = _when(ctx["cutoff"])
    ask = f"You can cancel until {when}." if ctx.get("has_ordered") else f"Order by {when} to join in and bring it down."
    return Message(
        title=f"{ctx['pod_name']}: orders close soon",
        body=f"{state} {ask}",
        channels=(PUSH,),
        url=_pod_url(ctx),
    )


def pod_farm_started(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, farmer_id, farm_name, window, cutoff, share_two, most.
    The first order from a farm for a delivery time; a tap opens the farm."""
    when = _when(ctx["cutoff"])
    price = (
        f" and delivery is {_money(ctx['share_two'])} each instead of {_money(ctx['most'])}"
        if float(ctx["share_two"]) < float(ctx["most"])
        else " and share one delivery"
    )
    return Message(
        title=f"{ctx['pod_name']}: {ctx['farm_name']} is delivering",
        body=f"A pod member ordered from {ctx['farm_name']} for {ctx['window']}. Order from them by {when}{price}.",
        channels=(PUSH,),
        url=f"/(customer)/farmer/{ctx['farmer_id']}",
    )


def pod_usual_farm(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, delivery_day, farmer_id, farm_name."""
    return Message(
        title=f"{ctx['pod_name']}: usual farm",
        body=f"Your host picked {ctx['farm_name']} as the pod's usual farm. Members who order from the same farm for the same time share its delivery fee.",
        channels=(PUSH,),
        url=f"/(customer)/farmer/{ctx['farmer_id']}",
    )


def pod_charge_failed(ctx: dict) -> Message:
    """ctx: farm_name, order_id, amount."""
    return Message(
        title="Your card was declined",
        body=f"We couldn't charge {_money(ctx['amount'])} for your {ctx['farm_name']} order. Update your card to keep it.",
        channels=(PUSH, EMAIL, SMS),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"We couldn't charge {_money(ctx['amount'])} to your card for your order from {ctx['farm_name']}.",
            "We'll try once more soon. To keep your order, open it in the app and use a different card.",
        ],
        sms=_sms(f"Your card was declined for your {ctx['farm_name']} order. Open the app to update it and keep your order."),
    )


def pod_charge_cancelled(ctx: dict) -> Message:
    """ctx: farm_name, order_id."""
    return Message(
        title="Your order was cancelled",
        body=f"We couldn't charge your card, so your {ctx['farm_name']} order was cancelled. You haven't been charged.",
        channels=(PUSH, EMAIL),
        url=f"/(customer)/orders/{ctx['order_id']}",
        email_paragraphs=[
            f"We couldn't charge your card, so your order from {ctx['farm_name']} was cancelled. You haven't been charged.",
        ],
    )


def pod_paused(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, grace_ends_at, needs_drop_point."""
    when = _date(ctx["grace_ends_at"])
    why = "It needs a new drop point." if ctx.get("needs_drop_point") else "It needs more neighbors to reach the minimum."
    return Message(
        title="Your pod is paused",
        body=f"{ctx['pod_name']} can't take new orders. {why} It ends {when} otherwise.",
        channels=(PUSH, EMAIL),
        url=_pod_url(ctx),
        email_paragraphs=[
            f"{ctx['pod_name']} is paused, so it can't take new orders. Orders already placed will still be delivered.",
            f"{why} If that doesn't happen by {when}, the pod will end.",
        ],
    )


def pod_resumed(ctx: dict) -> Message:
    """ctx: pod_id, pod_name."""
    return Message(
        title="Your pod is back",
        body=f"{ctx['pod_name']} is active again. You can order for your delivery day.",
        channels=(PUSH,),
        url=_pod_url(ctx),
    )


def pod_ended(ctx: dict) -> Message:
    """ctx: pod_name, reason: 'expired' | 'dissolved'."""
    if ctx.get("reason") == "expired":
        line = f"{ctx['pod_name']} didn't reach enough neighbors in time, so it has ended."
    else:
        line = f"{ctx['pod_name']} has ended."
    return Message(
        title="Your pod has ended",
        body=line,
        channels=(PUSH, EMAIL),
        url="/(customer)/pods",
        email_paragraphs=[line, "Orders already placed will still be delivered. You can start or join another pod in the app."],
    )


def pod_member_leaving(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, count (members after the departure)."""
    return Message(
        title="Your pod is changing",
        body=f"{ctx['pod_name']} will have {_members_text(ctx['count'])} after the current delivery cycle.",
        channels=(PUSH,),
        url=_pod_url(ctx),
    )


def pod_membership_lapsing(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, leave_at."""
    when = _date(ctx["leave_at"])
    return Message(
        title="You're leaving your pod soon",
        body=f"Pods are for Harvest Pass members, so you can't order to {ctx['pod_name']} for now. Join by {when} to stay in it.",
        channels=(PUSH, EMAIL),
        url="/(customer)/harvest-pass",
        email_paragraphs=[
            f"Neighborhood Pods are for Harvest Pass members, and your Harvest Pass has ended. You can't order to {ctx['pod_name']} for now, and you'll leave it on {when}.",
            "Join Harvest Pass in the app (Account → Harvest Pass) before then to stay.",
        ],
    )


# --- Group deals -----------------------------------------------------------------------


def _deal_url(ctx: dict) -> str:
    return f"/(customer)/deals/{ctx['deal_id']}"


def _farmer_deal_url(ctx: dict) -> str:
    return f"/(farmer)/deals/{ctx['deal_id']}"


def deal_joined(ctx: dict) -> Message:
    """ctx: deal_id, product_name, farm_name, goal, deadline_at, households."""
    when = _when(ctx["deadline_at"])
    return Message(
        title="You're in",
        body=f"{ctx['households']} of {ctx['goal']} customers for {ctx['product_name']}. You're only charged if the deal reaches its goal.",
        channels=(PUSH, EMAIL),
        url=_deal_url(ctx),
        email_paragraphs=[
            f"You've joined the group deal on {ctx['product_name']} from {ctx['farm_name']}.",
            f"Your card has been saved, and nothing has been charged. It closes on {when}: if {ctx['goal']} customers have "
            "joined by then, your card is charged once. If not, you pay nothing.",
            f"Changed your mind? You can leave the deal any time until {ctx['goal']} customers have joined. "
            "Once they have, the deal is on and your spot is locked in at the deal price.",
        ],
    )


def deal_published(ctx: dict) -> Message:
    """A new group deal near the customer, or from a farm they follow
    (app/deals/alerts.py). ctx: deal_id, product_name, farm_name, goal,
    deadline_at, member, percent, members_only, public_opens_at."""
    product, farm, pct = ctx["product_name"], ctx["farm_name"], ctx.get("percent")
    off = f"{pct}% off" if pct else "a lower price"
    if ctx.get("member"):
        title = f"New group deal: {product}, {off}"
        body = (
            f"{farm}. Harvest Pass members get the first 24 hours, so you're early. Join before it fills."
            if ctx.get("members_only")
            else f"{farm}: {off} if {ctx['goal']} customers join. Join before it fills."
        )
    else:
        title = f"{product}: {off} at {farm}"
        body = (
            f"Harvest Pass members are joining now. It opens to everyone {_day_and_clock(ctx['public_opens_at'])}, if any are left."
            if ctx.get("members_only")
            else f"{off.capitalize()} if {ctx['goal']} customers join. Join before it fills."
        )
    return Message(title=title, body=body, channels=(PUSH,), url=_deal_url(ctx))


def deals_nearby(ctx: dict) -> Message:
    """Several deals waited for the once-a-day alert. ctx: count, best_percent, farms."""
    farms = ctx["farms"]
    names = farms[0] if len(farms) == 1 else ", ".join(farms[:2]) + (f" and {len(farms) - 2} more" if len(farms) > 2 else "")
    return Message(
        title=f"{ctx['count']} new group deals near you",
        body=f"Up to {ctx['best_percent']}% off, from {names}.",
        channels=(PUSH,),
        url="/(customer)/deals",
    )


def deal_open_reminder(ctx: dict) -> Message:
    """"Remind me when it opens". ctx: as deal_published, plus spots_left."""
    left = ctx.get("spots_left", 0)
    pct = ctx.get("percent")
    return Message(
        title=f"{ctx['product_name']} is open to everyone now",
        body=f"{ctx['farm_name']}: {pct}% off, {left} spots left. Join before it fills." if pct else f"{ctx['farm_name']}: {left} spots left. Join before it fills.",
        channels=(PUSH,),
        url=_deal_url(ctx),
    )


def deal_waitlist_offer(ctx: dict) -> Message:
    """ctx: deal_id, product_name, farm_name, offer_expires_at."""
    until = _when(ctx["offer_expires_at"])
    return Message(
        title="A spot opened up for you",
        body=f"{ctx['product_name']}: it's held for you until {until}. Open the deal to claim it.",
        channels=(PUSH, EMAIL),
        url=_deal_url(ctx),
        email_paragraphs=[
            f"A spot in the {ctx['product_name']} group deal from {ctx['farm_name']} has opened up, and you're next on the waitlist.",
            f"It's held for you until {until}. After that it goes to the next person in line. Open the deal in the app to claim it.",
        ],
    )


def deal_progress(ctx: dict) -> Message:
    """ctx: as deal_joined, plus milestone ('50', '80' or 'goal')."""
    left = max(ctx["goal"] - ctx["households"], 0)
    if ctx["milestone"] == "goal":
        title, body = "The deal is on!", f"{ctx['product_name']}: your spot and the deal price are locked in. We'll charge your card when it closes."
    elif ctx["milestone"] == "80":
        title, body = f"Just {left} more to reach the goal", f"{ctx['product_name']} is almost there. Share it with a neighbor."
    else:
        title, body = "Halfway there", f"{ctx['households']} of {ctx['goal']} customers have joined the {ctx['product_name']} deal."
    return Message(title=title, body=body, channels=(PUSH,), url=_deal_url(ctx))


def deal_last_day(ctx: dict) -> Message:
    """ctx: as deal_joined."""
    left = max(ctx["goal"] - ctx["households"], 0)
    return Message(
        title="Less than a day left",
        body=f"{ctx['product_name']} needs {left} more. Invite a neighbor before it closes.",
        channels=(PUSH,),
        url=_deal_url(ctx),
    )


def deal_changed(ctx: dict) -> Message:
    """ctx: as deal_joined, plus share_price and/or new_goal."""
    parts = []
    if ctx.get("share_price") is not None:
        parts.append(f"the price is now {_money(ctx['share_price'])}")
    if ctx.get("new_goal") is not None:
        parts.append(f"the goal is now {ctx['new_goal']} customers")
    return Message(
        title="Better terms on your group deal",
        body=f"{ctx['product_name']}: {' and '.join(parts)}.",
        channels=(PUSH,),
        url=_deal_url(ctx),
    )


def deal_extended(ctx: dict) -> Message:
    """ctx: as deal_joined."""
    when = _when(ctx["deadline_at"])
    return Message(
        title="Your group deal has more time",
        body=f"{ctx['product_name']} now closes {when}. You can still leave until it reaches its goal.",
        channels=(PUSH, EMAIL),
        url=_deal_url(ctx),
        email_paragraphs=[
            f"{ctx['farm_name']} has given the {ctx['product_name']} deal more time. It now closes on {when}.",
            "You're still in. If you'd rather not be, you can leave any time until it reaches its goal.",
        ],
    )


def deal_unlocked(ctx: dict) -> Message:
    """ctx: as deal_joined."""
    return Message(
        title="It worked! You get the deal price",
        body=f"The {ctx['product_name']} deal reached its goal. We're charging your card now.",
        channels=(PUSH,),
        url=_deal_url(ctx),
    )


def deal_expired(ctx: dict) -> Message:
    """ctx: as deal_joined, plus regular_offer."""
    if ctx["regular_offer"]:
        body = f"The {ctx['product_name']} deal didn't reach its goal, so you weren't charged. You have 24 hours to buy at the regular price."
    else:
        body = f"The {ctx['product_name']} deal didn't reach its goal, so you weren't charged."
    return Message(title="This one didn't make it", body=body, channels=(PUSH, EMAIL), url=_deal_url(ctx), email_paragraphs=[body])


def deal_cancelled(ctx: dict) -> Message:
    """ctx: as deal_joined, plus reason."""
    reason = f" Their reason: {ctx['reason']}." if ctx.get("reason") else ""
    body = f"{ctx['farm_name']} cancelled the {ctx['product_name']} deal, so you weren't charged.{reason}"
    return Message(title="A group deal was cancelled", body=body, channels=(PUSH, EMAIL), url=_deal_url(ctx), email_paragraphs=[body])


def deal_undeliverable(ctx: dict) -> Message:
    """ctx: as deal_joined."""
    body = f"{ctx['farm_name']} can't deliver your {ctx['product_name']} deal to your address or pod anymore, so you weren't charged."
    return Message(title="We couldn't include your order", body=body, channels=(PUSH, EMAIL), url=_deal_url(ctx), email_paragraphs=[body])


def deal_farmer_progress(ctx: dict) -> Message:
    """ctx: as deal_joined, plus milestone."""
    title = "Your deal reached its goal" if ctx["milestone"] == "goal" else f"Your deal is {ctx['milestone']}% of the way there"
    return Message(
        title=title,
        body=f"{ctx['households']} of {ctx['goal']} customers have joined {ctx['product_name']}.",
        channels=(PUSH,),
        url=_farmer_deal_url(ctx),
    )


def deal_farmer_last_day(ctx: dict) -> Message:
    """ctx: as deal_joined."""
    return Message(
        title="Your deal is short of its goal",
        body=f"{ctx['product_name']}: {ctx['households']} of {ctx['goal']} customers with less than a day left. You can lower the goal.",
        channels=(PUSH, EMAIL),
        url=_farmer_deal_url(ctx),
        email_paragraphs=[
            f"Your {ctx['product_name']} deal has {ctx['households']} of {ctx['goal']} customers with less than a day left.",
            "If it doesn't reach the goal, nobody is charged and your stock goes back on sale. You can lower the goal in the app.",
        ],
    )


def deal_farmer_unlocked(ctx: dict) -> Message:
    """ctx: as deal_joined, plus households, earnings."""
    body = (
        f"{ctx['product_name']}: {ctx['households']} customers, about {_money(ctx['earnings'])} after commission. "
        "Their orders reach you as each card is charged."
    )
    return Message(title="Your deal reached its goal", body=body, channels=(PUSH, EMAIL), url=_farmer_deal_url(ctx), email_paragraphs=[body])


def deal_farmer_expired(ctx: dict) -> Message:
    """ctx: as deal_joined, plus households."""
    body = f"{ctx['product_name']} ended with {ctx['households']} of {ctx['goal']} customers. Nobody was charged, and your stock is back on sale."
    return Message(title="Your deal didn't reach its goal", body=body, channels=(PUSH, EMAIL), url=_farmer_deal_url(ctx), email_paragraphs=[body])


def pod_promo(ctx: dict) -> Message:
    """ctx: delivery_fee. Sent once per customer."""
    return Message(
        title="Split your delivery fee with neighbors",
        body=f"You paid {_money(ctx['delivery_fee'])} for delivery. In a Neighborhood Pod, you and your neighbors split the fee.",
        channels=(PUSH,),
        url="/(customer)/pods",
    )


def pod_removed(ctx: dict) -> Message:
    """ctx: pod_name."""
    return Message(
        title="You've been removed from a pod",
        body=f"The host removed you from {ctx['pod_name']}. Any order you already placed will still be delivered.",
        channels=(PUSH, EMAIL),
        url="/(customer)/pods",
        email_paragraphs=[
            f"The host of {ctx['pod_name']} removed you from the pod. Any order you already placed will still be delivered.",
        ],
    )


def pod_new_host(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, you (bool), first_name, needs_drop_point."""
    if ctx.get("you"):
        ask = " Please choose a new drop point." if ctx.get("needs_drop_point") else ""
        body = f"You're now the host of {ctx['pod_name']}.{ask}"
    else:
        body = f"{ctx['first_name']} is now the host of {ctx['pod_name']}."
    return Message(title="Your pod has a new host", body=body, channels=(PUSH, EMAIL), url=_pod_url(ctx), email_paragraphs=[body])


def pod_drop_changed(ctx: dict) -> Message:
    """ctx: pod_id, pod_name, address_line, reapprove_by."""
    when = _date(ctx["reapprove_by"])
    return Message(
        title="Please approve your pod's new drop point",
        body=f"{ctx['pod_name']} is moving to {ctx['address_line']}. Approve it by {when} to stay in the pod.",
        channels=(PUSH, EMAIL),
        url=_pod_url(ctx),
        email_paragraphs=[
            f"The host of {ctx['pod_name']} changed the drop point to {ctx['address_line']}.",
            f"Open the pod in the app to approve it by {when}. If you don't, you'll leave the pod at the end of the delivery "
            "cycle. Any order of yours that hasn't left the farm now goes to the new drop point. You can cancel it in the "
            "app until the farm sets off.",
        ],
    )


# --- Farmers -------------------------------------------------------------------------


def new_order(ctx: dict) -> Message:
    """ctx: item_count, total, cash (bool), delivery_label (delivery orders)."""
    summary = f"{_items(ctx['item_count'])} · {_money(ctx['total'])}"
    paid = " (cash at pickup)" if ctx.get("cash") else ""
    if ctx.get("delivery_label"):
        paid = f" · deliver {ctx['delivery_label']}"
    return Message(
        title="New order",
        body=f"{summary}{paid}. Pack it and mark it ready in the app.",
        channels=(PUSH, EMAIL, SMS),
        url="/(farmer)/(tabs)/orders",
        email_paragraphs=[
            f"You have a new order: {summary}{paid}.",
            (
                "It joins that window's delivery run — you'll find it under Deliveries in the app."
                if ctx.get("delivery_label")
                else "Open the HarvestHub app to see the items and the customer's details, then tap “Mark ready” "
                "once it's packed so they know to come by. When they arrive, ask for their 4-digit code and enter "
                "it in the app to hand the order over."
            ),
        ],
        sms=_sms(f"New order — {summary}{paid}. Open the app to pack it."),
    )


def pod_drop_moved(ctx: dict) -> Message:
    """ctx: pod_name, address_line."""
    return Message(
        title="A pod's drop point moved",
        body=f"{ctx['pod_name']} moved to {ctx['address_line']}. Your orders for it now go there.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/deliveries",
        email_paragraphs=[
            f"{ctx['pod_name']} changed its drop point to {ctx['address_line']}. Your orders for that pod now go there. "
            "It's within your delivery distance. You'll find the new address on the delivery run.",
        ],
    )


def order_cancelled_by_customer(ctx: dict) -> Message:
    """ctx: item_count, total."""
    summary = f"{_items(ctx['item_count'])} · {_money(ctx['total'])}"
    return Message(
        title="An order was cancelled",
        body=f"The customer cancelled an order ({summary}). No need to pack it.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)/orders",
        email_paragraphs=[
            f"A customer cancelled their order ({summary}), so there's no need to pack it.",
            "Any stock it had reserved has been put back on your products.",
        ],
    )


def pickup_missed_farmer(ctx: dict) -> Message:
    """ctx: item_count, total, cash (bool)."""
    summary = f"{_items(ctx['item_count'])} · {_money(ctx['total'])}"
    paid = "It was a cash order, so nothing was collected." if ctx.get("cash") else "It was paid by card, so you're still paid for it."
    return Message(
        title="An order wasn't picked up",
        body=f"The pickup time ended ({summary}). The items are back on your products. {paid}",
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)/orders",
        email_paragraphs=[
            f"The pickup time ended for an order ({summary}) without it being picked up.",
            f"Its items are back on your products. {paid}",
            "If the customer turns up in the next 24 hours, you can still hand it over: find it under Completed and enter their code.",
        ],
    )


def _possessive(name: str) -> str:
    return f"{name}'s"


def farm_running_late(ctx: dict) -> Message:
    """ctx: customer_first, starts_at, fee (what a cancel would cost the farm:
    Stripe's fee; 0 for cash). Farm side: every rule spelled out."""
    who = ctx.get("customer_first") or "the customer"
    whose = _possessive(who)
    whose = whose[0].upper() + whose[1:]
    fee = ctx.get("fee") or 0
    cost = f" If they cancel, the payment processing fee of {_money(fee)} comes off your next payout." if fee else ""
    return Message(
        title="You're running late",
        body=f"{whose} pickup time started at {_clock(ctx['starts_at'])} and the order isn't packed. "
        f"Until you mark it ready, {who} can cancel for a full refund.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)/orders",
        email_paragraphs=[
            f"{whose} pickup time started at {_clock(ctx['starts_at'])} and their order isn't packed yet.",
            f"Until you mark it ready, {who} can cancel it for a full refund.{cost}",
            f"Once you mark it ready, they can't cancel. They can come by the end of their pickup time (at least an hour "
            "from when you mark it), add an extra hour, or choose a new time. If they do none of those and don't come, "
            "they get a full refund" + (" and the fee comes off your payout." if fee else "."),
        ],
    )


def pickup_moved(ctx: dict) -> Message:
    """ctx: customer_first, starts_at, ends_at, cash. A late-packed order's new
    pickup time, which the customer chose."""
    who = ctx.get("customer_first") or "The customer"
    when = window_label(_as_dt(ctx["starts_at"]), _as_dt(ctx["ends_at"])).replace(" · ", ", ")
    after = (
        "If they don't come, it counts as a missed pickup."
        if ctx.get("cash")
        else "If they don't come, it isn't refunded and you're still paid for it."
    )
    return Message(
        title="Pickup moved",
        body=f"{who} moved their pickup to {when}. {after}",
        channels=(PUSH,),
        url="/(farmer)/(tabs)/orders",
    )


def pickup_extended(ctx: dict) -> Message:
    """ctx: customer_first, ends_at."""
    who = ctx.get("customer_first") or "A customer"
    return Message(
        title="Pickup extended by an hour",
        body=f"{who} needs more time. Their pickup now ends at {_clock(ctx['ends_at'])}.",
        channels=(PUSH,),
        url="/(farmer)/(tabs)/orders",
    )


def order_cancelled_not_ready(ctx: dict) -> Message:
    """ctx: item_count, total, fee, why, customer_first, cash. The farm was late
    and the customer got everything back (2026-12-05). why: 'cancelled' (the
    customer cancelled), 'not_picked' (packed late, not picked up, no new time
    or extra hour), 'no_time' (packed after the time ended, no new time)."""
    summary = f"{_items(ctx['item_count'])} · {_money(ctx['total'])}"
    fee = ctx.get("fee") or 0
    who = ctx.get("customer_first") or "The customer"
    whose = _possessive(ctx.get("customer_first") or "the customer")
    why = ctx.get("why") or "cancelled"
    if why == "not_picked":
        reason = f"{who} didn't pick up the order you packed late, and didn't choose a new time."
    elif why == "no_time":
        reason = f"You packed the order after {whose} pickup time ended, and they didn't choose a new one within 24 hours."
    else:
        reason = f"It wasn't packed by {whose} pickup time, so they cancelled it."
    outcome = (
        f"The order was cancelled ({summary})." if ctx.get("cash") else f"They got a full refund ({summary})."
    )
    cost = f" The payment processing fee of {_money(fee)} comes off your next payout." if fee else ""
    body = f"{reason} {outcome} The items are back on your products.{cost}"
    return Message(
        title="An order was cancelled",
        body=body,
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)/orders",
        email_paragraphs=[
            reason,
            f"{outcome} The items are back on your products.{cost}",
            "Have each order packed before the customer's pickup time starts, so this doesn't happen.",
        ],
    )


def problem_refund_farmer(ctx: dict) -> Message:
    """ctx: amount (what comes off the payout), reason, items."""
    return Message(
        title="A customer reported a problem",
        body=f"We refunded part of an order. {_money(ctx['amount'])} comes off your next payout.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/earnings",
        email_paragraphs=[
            f"A customer reported a problem with an order ({ctx.get('reason') or 'a problem'}), and we refunded them"
            + (f" for: {ctx['items']}." if ctx.get("items") else "."),
            f"Your share of that, {_money(ctx['amount'])}, comes off your next payout. HarvestHub gives back its commission on it.",
        ],
    )


def farmer_approved(ctx: dict) -> Message:
    return Message(
        title="You're approved!",
        body="Your farm is live on HarvestHub. Add your products to start selling.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)",
        email_paragraphs=[
            f"Welcome aboard — {ctx.get('farm_name') or 'your farm'} is approved and live on HarvestHub.",
            "Open the app and add your products so nearby customers can start ordering.",
        ],
    )


def farmer_rejected(ctx: dict) -> Message:
    """ctx: farm_name, reviewer_notes."""
    return Message(
        title="Update on your HarvestHub application",
        body="We couldn't approve your application yet. Open the app to see why.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/(tabs)",
        email_paragraphs=[
            "Thanks for applying to sell on HarvestHub. We couldn't approve your application as it is.",
            *([f"Our reviewer's notes: {ctx['reviewer_notes']}"] if ctx.get("reviewer_notes") else []),
            "You can update your application and send it again from the app.",
        ],
    )


def payout_sent(ctx: dict) -> Message:
    """ctx: amount, period_start, period_end."""
    period = f"{_date(ctx['period_start'])} – {_date(ctx['period_end'])}"
    return Message(
        title="Payout sent",
        body=f"{_money(ctx['amount'])} for {period} is on its way to your bank.",
        channels=(PUSH, EMAIL),
        url="/(farmer)/earnings",
        email_paragraphs=[
            f"We've sent your payout of {_money(ctx['amount'])} for {period} to your bank account.",
            "Bank transfers usually arrive within 1–3 business days. You can see the details under Earnings in the app.",
        ],
    )


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + f" and {names[-1]}"


def _stock_url(items: list[dict]) -> str:
    return f"/(farmer)/product/{items[0]['product_id']}" if len(items) == 1 else "/(farmer)/(tabs)"


def stock_low(ctx: dict) -> Message:
    """ctx: items [{name, quantity, unit, level, product_id}], all running low (app/farmer_home/stock.py)."""
    items = ctx["items"]
    listed = _names([f"{i['name']} ({i['quantity']} left)" for i in items])
    title = f"Running low: {items[0]['name']}" if len(items) == 1 else f"{len(items)} products running low"
    return Message(
        title=title,
        body=f"{listed}. Restock in the app so customers can keep ordering.",
        channels=(PUSH,),
        url=_stock_url(items),
    )


def stock_out(ctx: dict) -> Message:
    """ctx: as stock_low; at least one item sold out."""
    items = ctx["items"]
    out = [i["name"] for i in items if i["level"] == "out"]
    low = [f"{i['name']} ({i['quantity']} left)" for i in items if i["level"] != "out"]
    title = f"Sold out: {out[0]}" if len(out) == 1 else f"{len(out)} products sold out"
    body = f"{_names(out)} {'is' if len(out) == 1 else 'are'} sold out, so customers can't order {'it' if len(out) == 1 else 'them'}."
    if low:
        body += f" Running low: {_names(low)}."
    return Message(
        title=title,
        body=f"{body} Add more in the app when you have it.",
        channels=(PUSH, EMAIL),
        url=_stock_url(items),
        email_paragraphs=[body, "Open the HarvestHub app, tap the product and type how many you have. It goes back on sale at once."],
    )


BUILDERS = {
    "order_placed": order_placed,
    "order_ready": order_ready,
    "order_ready_choose_time": order_ready_choose_time,
    "pickup_open": pickup_open,
    "pickup_reminder": pickup_reminder,
    "pickup_last_call": pickup_last_call,
    "pickup_final": pickup_final,
    "pickup_missed": pickup_missed,
    "picked_up": picked_up,
    "order_not_ready": order_not_ready,
    "late_order_refunded": late_order_refunded,
    "problem_received": problem_received,
    "problem_refunded": problem_refunded,
    "problem_declined": problem_declined,
    "pickup_missed_farmer": pickup_missed_farmer,
    "pickup_extended": pickup_extended,
    "farm_running_late": farm_running_late,
    "pickup_moved": pickup_moved,
    "order_cancelled_not_ready": order_cancelled_not_ready,
    "problem_refund_farmer": problem_refund_farmer,
    "order_cancelled_by_farm": order_cancelled_by_farm,
    "free_period_ending": free_period_ending,
    "free_period_ended": free_period_ended,
    "membership_payment_failed": membership_payment_failed,
    "out_for_delivery": out_for_delivery,
    "delivery_next": delivery_next,
    "delivered": delivered,
    "pod_active": pod_active,
    "pod_member_joined": pod_member_joined,
    "pod_invite_declined": pod_invite_declined,
    "pod_paused": pod_paused,
    "pod_resumed": pod_resumed,
    "pod_ended": pod_ended,
    "pod_member_leaving": pod_member_leaving,
    "pod_membership_lapsing": pod_membership_lapsing,
    "pod_removed": pod_removed,
    "pod_promo": pod_promo,
    "deal_published": deal_published,
    "deals_nearby": deals_nearby,
    "deal_open_reminder": deal_open_reminder,
    "deal_waitlist_offer": deal_waitlist_offer,
    "deal_joined": deal_joined,
    "deal_progress": deal_progress,
    "deal_last_day": deal_last_day,
    "deal_changed": deal_changed,
    "deal_extended": deal_extended,
    "deal_unlocked": deal_unlocked,
    "deal_expired": deal_expired,
    "deal_cancelled": deal_cancelled,
    "deal_undeliverable": deal_undeliverable,
    "deal_farmer_progress": deal_farmer_progress,
    "deal_farmer_last_day": deal_farmer_last_day,
    "deal_farmer_unlocked": deal_farmer_unlocked,
    "deal_farmer_expired": deal_farmer_expired,
    "pod_new_host": pod_new_host,
    "pod_drop_changed": pod_drop_changed,
    "pod_drop_moved": pod_drop_moved,
    "pod_order_scheduled": pod_order_scheduled,
    "pod_order_reminder": pod_order_reminder,
    "pod_farm_started": pod_farm_started,
    "pod_usual_farm": pod_usual_farm,
    "pod_charge_failed": pod_charge_failed,
    "pod_charge_cancelled": pod_charge_cancelled,
    "new_order": new_order,
    "order_cancelled_by_customer": order_cancelled_by_customer,
    "farmer_approved": farmer_approved,
    "farmer_rejected": farmer_rejected,
    "payout_sent": payout_sent,
    "stock_low": stock_low,
    "stock_out": stock_out,
}


# --- Email rendering -------------------------------------------------------------------


def render_email(message: Message, first_name: str | None) -> tuple[str, str]:
    """(html, plain text) — a simple layout in the app's colors that reads
    fine in any mail client, images off."""
    greeting = f"Hi {first_name}," if first_name else "Hi,"
    text_lines = [greeting, ""]
    for p in message.email_paragraphs:
        text_lines += [p, ""]
    for label, value in message.email_rows:
        text_lines.append(f"{label}  {value}".rstrip())
    footer = (
        "You're getting this because you have a HarvestHub account. "
        "Choose which emails you get in the app's notification settings."
    )
    text_lines += ["", footer]

    def esc(value: str) -> str:
        return html.escape(value, quote=True)

    paragraphs_html = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:#23291F;">{esc(p)}</p>'
        for p in message.email_paragraphs
    )
    rows_html = ""
    if message.email_rows:
        cells = []
        for label, value in message.email_rows:
            heading = not value and not label.startswith(" ")
            weight = "700" if heading or label == "Total" else "400"
            top = "border-top:1px solid #E7E2D3;" if label == "Total" else ""
            cells.append(
                f'<tr><td style="padding:4px 0;font-size:14px;font-weight:{weight};color:#23291F;{top}">'
                f"{esc(label.strip())}</td>"
                f'<td style="padding:4px 0;font-size:14px;font-weight:{weight};color:#23291F;text-align:right;{top}">'
                f"{esc(value)}</td></tr>"
            )
        rows_html = (
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;">'
            + "".join(cells)
            + "</table>"
        )
    body_html = f"""<!doctype html>
<html><body style="margin:0;padding:0;background:#F6F2E7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2E7;">
<tr><td align="center" style="padding:28px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<tr><td style="padding-bottom:18px;font-size:20px;font-weight:800;color:#2F4F3B;">HarvestHub</td></tr>
<tr><td style="padding-bottom:12px;font-family:Georgia,serif;font-size:24px;line-height:30px;color:#1E3324;">{esc(message.title)}</td></tr>
<tr><td><p style="margin:0 0 14px;font-size:15px;color:#23291F;">{esc(greeting)}</p>{paragraphs_html}{rows_html}</td></tr>
<tr><td style="padding-top:18px;font-size:12px;line-height:18px;color:#767C6A;">{esc(footer)}</td></tr>
</table></td></tr></table></body></html>"""
    return body_html, "\n".join(text_lines)
