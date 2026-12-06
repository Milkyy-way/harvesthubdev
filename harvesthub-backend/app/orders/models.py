from datetime import datetime
from sqlalchemy import Boolean, Column, String, Integer, Numeric, TIMESTAMP
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base


class Order(Base):
    __tablename__ = "orders"

    id = Column(UUID(as_uuid=True), primary_key=True)
    customer_id = Column(UUID(as_uuid=True), nullable=False)
    status = Column(String, nullable=False, default="active")  # trigger-maintained — see 0013's SQL
    placed_at = Column(TIMESTAMP, default=datetime.utcnow)
    # A checkout the customer never paid for, removed (0041): left out of
    # their lists and counts. No money moved and no farm saw it.
    abandoned_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP, default=datetime.utcnow)
    updated_at = Column(TIMESTAMP, default=datetime.utcnow, onupdate=datetime.utcnow)


class StoreOrder(Base):
    __tablename__ = "store_orders"

    id = Column(UUID(as_uuid=True), primary_key=True)
    order_id = Column(UUID(as_uuid=True), nullable=False)
    farmer_id = Column(UUID(as_uuid=True), nullable=False)
    farm_name = Column(String, nullable=False)

    fulfillment_method = Column(String, nullable=False)  # 'pickup' | 'delivery'
    pickup_address_street = Column(String, nullable=True)
    pickup_address_city = Column(String, nullable=True)
    pickup_address_state = Column(String, nullable=True)
    pickup_address_zip = Column(String, nullable=True)
    delivery_address_street = Column(String, nullable=True)
    delivery_address_city = Column(String, nullable=True)
    delivery_address_state = Column(String, nullable=True)
    delivery_address_zip = Column(String, nullable=True)

    subtotal = Column(Numeric(10, 2), nullable=False)
    promo_code = Column(String, nullable=True)
    promo_discount = Column(Numeric(10, 2), nullable=False, default=0)
    delivery_fee = Column(Numeric(10, 2), nullable=False, default=0)
    service_fee = Column(Numeric(10, 2), nullable=False, default=0)
    tax = Column(Numeric(10, 2), nullable=False, default=0)
    total = Column(Numeric(10, 2), nullable=False)
    # What Harvest Pass took off this farm's order (the waived service fee) — see 0028.
    member_savings = Column(Numeric(10, 2), nullable=False, default=0)

    # + 'ready_for_pickup' (0025), 'out_for_delivery' (0032), 'not_picked' (0042)
    status = Column(String, nullable=False, default="pending_payment")
    # When the farmer may see this order and the customer's name/phone:
    # card payment succeeded, or placed as cash on pickup. Null = never shown.
    released_to_farmer_at = Column(TIMESTAMP(timezone=True), nullable=True)
    # Delivery orders (0032): the window the customer chose, and the stop on
    # that window's delivery run (set once the order is paid).
    delivery_window_starts_at = Column(TIMESTAMP(timezone=True), nullable=True)
    delivery_window_ends_at = Column(TIMESTAMP(timezone=True), nullable=True)
    delivery_stop_id = Column(UUID(as_uuid=True), nullable=True)
    # Delivered to a Neighborhood Pod's drop point (0035) instead of home: the
    # delivery address columns above then hold that drop point.
    pod_id = Column(UUID(as_uuid=True), nullable=True)
    pod_drop_version = Column(Integer, nullable=True)
    # The fee the pod's share is divided from. Until the cutoff, delivery_fee
    # and total hold the most this order can come to (app/pods/charging.py).
    pod_full_fee = Column(Numeric(10, 2), nullable=True)
    # From a group deal (0037): its stock was set aside by the deal, and it's
    # charged on a saved card (app/deals/closing.py).
    group_deal_id = Column(UUID(as_uuid=True), nullable=True)

    # The service fee's parts (0042, app/core/pricing.py::service_fees): the
    # 30¢ for a payment under $25 (on one farm's part), and, paid at the
    # farm, the fee taken off as a discount.
    fixed_fee = Column(Numeric(10, 2), nullable=False, default=0)
    cash_discount = Column(Numeric(10, 2), nullable=False, default=0)
    # Its stock is off the products (from checkout on, 0042); given back,
    # and this cleared, if it's cancelled or not picked up.
    stock_held = Column(Boolean, nullable=False, default=False)

    # Pickup (0042, app/pickup/): the farm tapped Ready at ready_at, for a
    # window from pickup_starts_at; the customer shows pickup_code.
    ready_at = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_starts_at = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_ends_at = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_extended_at = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_code = Column(String, nullable=True)
    pickup_code_failures = Column(Integer, nullable=False, default=0)
    pickup_code_locked_until = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_confirmed_by = Column(String, nullable=True)  # 'code' | 'backup'
    pickup_backup_reason = Column(String, nullable=True)
    # The farm was late (0047): it tapped Ready after the chosen time started;
    # the customer chose a new time (once); packed after the chosen time
    # ended, the customer chooses a new time by pickup_choose_by.
    packed_late = Column(Boolean, nullable=False, default=False)
    pickup_moved_at = Column(TIMESTAMP(timezone=True), nullable=True)
    pickup_choose_by = Column(TIMESTAMP(timezone=True), nullable=True)
    # Handed over (picked up, or delivered), or the window ended without it.
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)
    not_picked_at = Column(TIMESTAMP(timezone=True), nullable=True)
    # A cash order not picked up: "Did you collect this order?" ('yes' | 'no').
    collected_answer = Column(String, nullable=True)
    collected_answered_at = Column(TIMESTAMP(timezone=True), nullable=True)

    created_at = Column(TIMESTAMP, default=datetime.utcnow)
    updated_at = Column(TIMESTAMP, default=datetime.utcnow, onupdate=datetime.utcnow)


class StoreOrderItem(Base):
    __tablename__ = "store_order_items"

    id = Column(UUID(as_uuid=True), primary_key=True)
    store_order_id = Column(UUID(as_uuid=True), nullable=False)
    product_id = Column(UUID(as_uuid=True), nullable=True)
    product_name = Column(String, nullable=False)
    unit = Column(String, nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    quantity = Column(Integer, nullable=False)
    line_total = Column(Numeric(10, 2), nullable=False)
    keep_cold = Column(Boolean, nullable=False, default=False)  # snapshot, for pod drop points (0035)
    # A group deal's share isn't one listing unit (a 2.5 lb bag of a by-the-lb
    # listing): how much stock a cancelled line returns (0037).
    stock_units = Column(Integer, nullable=True)
    created_at = Column(TIMESTAMP, default=datetime.utcnow)


class OrderCancellation(Base):
    __tablename__ = "order_cancellations"

    id = Column(UUID(as_uuid=True), primary_key=True)
    order_id = Column(UUID(as_uuid=True), nullable=False)
    store_order_id = Column(UUID(as_uuid=True), nullable=False)
    cancelled_by = Column(UUID(as_uuid=True), nullable=False)
    cancelled_by_role = Column(String, nullable=False)
    reason = Column(String, nullable=True)
    created_at = Column(TIMESTAMP, default=datetime.utcnow)
