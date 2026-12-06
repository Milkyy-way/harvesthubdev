from typing import Optional

from pydantic import BaseModel

from app.deals.schemas import DealOut
from app.core.photos import Photo


# --- Home ----------------------------------------------------------------------------------


class AttentionActionOut(BaseModel):
    # new_product | product | products | orders | delivery_run | deal
    screen: str
    params: dict[str, str] = {}


class AttentionOut(BaseModel):
    priority: int
    tone: str  # urgent | warn | info
    title: str
    body: str
    action: AttentionActionOut


class HomeOrdersOut(BaseModel):
    to_prepare: int
    ready: int
    on_the_way: int
    missed_recently: int
    oldest_waiting_since: Optional[str]
    next_pickup_ends_at: Optional[str]


class HomeRunOut(BaseModel):
    id: str
    label: str
    starts_at: str
    ends_at: str
    status: str
    stop_count: int
    delivered_count: int
    can_start: bool


class StockItemOut(BaseModel):
    id: str
    name: str
    image_url: Photo
    unit: str
    price: float
    quantity: int
    stocked_to: Optional[int]
    low_at: int
    level: str  # ok | low | out
    is_active: bool
    fill: float


class SetupOut(BaseModel):
    """The "Get your farm ready" checklist (2026-12-05): each one true once done."""

    profile: bool  # a farm photo and a few words about the farm
    pickup_hours: bool
    product: bool
    delivery: bool  # optional: delivers, to homes or to pods
    deal: bool  # optional: has published a group deal


class FarmerHomeOut(BaseModel):
    attention: list[AttentionOut]
    orders: HomeOrdersOut
    deliveries: list[HomeRunOut]
    stock: list[StockItemOut]
    deals: list[DealOut]
    setup: SetupOut


# --- Dashboard -----------------------------------------------------------------------------


class DashboardPeriodOut(BaseModel):
    kind: str  # week | month | year | all
    start: Optional[str]
    end: str


class DashboardSummaryOut(BaseModel):
    earned: float
    sales: float
    delivery_fees: float
    commission: float
    refunds: float
    charges: float
    cash_collected: float
    from_harvesthub: float
    orders: int
    items_sold: int
    product_count: int


class DashboardPreviousOut(BaseModel):
    start: str
    earned: float


class DashboardBucketOut(BaseModel):
    key: str
    label: str
    amount: float
    current: bool


class DashboardProductOut(BaseModel):
    product_id: Optional[str]
    name: str
    unit: str
    quantity: int
    amount: float
    image_url: Photo


class PayoutDueOut(BaseModel):
    amount: float
    date: str
    period_start: str
    period_end: str
    so_far: bool


class PayoutSendingOut(BaseModel):
    amount: float
    period_start: str
    period_end: str


class PayoutPaidOut(BaseModel):
    amount: float
    paid_on: Optional[str]
    period_start: str
    period_end: str


class DashboardMoneyOut(BaseModel):
    next_payout: Optional[PayoutDueOut]
    upcoming: list[PayoutDueOut]
    being_sent: list[PayoutSendingOut]
    owed: float
    last_paid: Optional[PayoutPaidOut]
    lifetime_paid_out: float
    lifetime_earnings: float


class FarmerDashboardOut(BaseModel):
    period: DashboardPeriodOut
    first_sale_on: Optional[str]
    summary: DashboardSummaryOut
    previous: Optional[DashboardPreviousOut]
    series: list[DashboardBucketOut]
    products: list[DashboardProductOut]
    money: DashboardMoneyOut
