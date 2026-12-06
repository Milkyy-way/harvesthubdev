import type { Deal } from './deals';
import type { RunSummary } from './delivery';
// Matches the FastAPI farmer-side schemas:
// harvesthub-backend/app/farmer_products/schemas.py (Farmer F2) and
// harvesthub-backend/app/farmer_orders/schemas.py (Farmer F3).
import type { OrderPaymentMethod, FulfillmentMethod, StoreOrderStatus } from './orders';
import type { ProduceInterest } from './database';

export type TaxCategory = 'raw' | 'prepared' | 'nonfood';

export interface FarmerProduct {
  id: string;
  name: string;
  description: string | null;
  category_slug: ProduceInterest;
  category_name: string;
  price: number;
  unit: string;
  quantity_available: number;
  image_url: string | null;
  tax_category: TaxCategory;
  keep_cold: boolean;
  is_active: boolean;
  // Running low at 20% of the farmer's last stock number (0044); 'out' at 0.
  stock_level?: StockLevel;
  stocked_to?: number | null;
  low_at?: number;
}

export type StockLevel = 'ok' | 'low' | 'out';

export interface FarmerProductInput {
  name: string;
  description: string | null;
  category_slug: string;
  price: number;
  unit: string;
  quantity_available: number;
  tax_category: TaxCategory;
  keep_cold: boolean;
  is_active: boolean;
}

export type FarmerOrderView = 'to_prepare' | 'ready' | 'completed' | 'cancelled';

export interface FarmerOrderItem {
  product_name: string;
  unit: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  keep_cold: boolean;
}

export interface FarmerOrder {
  id: string; // store order id
  order_id: string;
  placed_at: string;
  status: StoreOrderStatus;
  payment_method: OrderPaymentMethod;
  customer_name: string | null;
  customer_phone: string | null; // only while the order is active
  fulfillment_method: FulfillmentMethod;
  delivery_window_label: string | null; // delivery orders: "Fri, Nov 6 · 4–7 PM"
  delivery_address_line: string | null; // while active
  delivery_fee: number; // the farm keeps all of it
  pod_name: string | null; // goes to this Neighborhood Pod's drop point
  items: FarmerOrderItem[];
  subtotal: number;
  promo_code: string | null;
  promo_discount: number;
  service_fee: number;
  tax: number;
  total: number;
  estimated_earnings: number;
  amount_to_collect: number;
  refunded_amount: number;
  cancelled_by: 'customer' | 'farmer' | 'admin' | null;
  cancellation_reason: string | null;
  // Pickup (2026-11-20). The farm never sees the code: the customer tells it.
  pickup_starts_at?: string | null;
  pickup_ends_at?: string | null;
  pickup_extended?: boolean;
  // The farm was late (2026-12-05): packed after the customer's time started;
  // the customer moved the time; packed after it ended, they choose a new time
  // by pickup_choose_by. late_fee: what the farm pays if the customer gets
  // everything back because it was late (Stripe's fee; 0 for cash).
  packed_late?: boolean;
  pickup_moved?: boolean;
  pickup_choose_by?: string | null;
  late_fee?: number;
  completed_at?: string | null;
  not_picked_at?: string | null;
  // Can enter the customer's code now: while it waits, and for a day after
  // "not picked" (until hand_over_until).
  can_hand_over?: boolean;
  hand_over_until?: string | null;
  picked_up_with?: 'code' | 'backup' | null;
  cancel_fee?: number; // what cancelling now costs the farm
  customer_has_phone?: boolean; // the backup check needs a phone on file
}

export interface FarmerOrdersResponse {
  items: FarmerOrder[];
  counts: Record<FarmerOrderView, number>;
}

// Farmer F4 — harvesthub-backend/app/farmer_earnings/schemas.py.
// earnings = gross - commission; net = earnings - cash_collected - fees + carried_in
export interface EarningsBreakdown {
  gross: number;
  commission: number;
  earnings: number;
  cash_collected: number;
  fees: number;
  carried_in: number;
  net: number;
}

export interface LedgerActivity {
  id: string;
  entry_type: 'order' | 'refund_adjustment' | 'cancellation_fee';
  store_order_id?: string; // opens the order's statement
  created_at: string;
  customer_name: string | null;
  order_placed_at: string | null;
  item_count: number;
  payment_method: OrderPaymentMethod | null;
  gross: number;
  commission: number;
  cash_collected: number;
  fee: number;
  net: number;
}

export interface OpenPeriod {
  period_start: string; // YYYY-MM-DD
  period_end: string;
  is_current_week: boolean;
  payout_prepared_on: string;
  breakdown: EarningsBreakdown;
  entries: LedgerActivity[];
}

export interface FarmerPayout {
  id: string;
  period_start: string;
  period_end: string;
  breakdown: EarningsBreakdown;
  status: 'pending_disbursement' | 'paid' | 'carried_forward';
  disbursed_at: string | null;
  carried_into_period_end: string | null;
}

// Transactions and statements (2026-11-22) —
// harvesthub-backend/app/farmer_earnings/statements.py. The farm's own money
// only: no customer card, email or home address, and not the service fee.
export type TransactionKind = 'sale' | 'refund' | 'charge' | 'payout';
export type TransactionFilter = 'all' | 'sales' | 'adjustments' | 'payouts';

export interface FarmerTransaction {
  id: string;
  kind: TransactionKind;
  at: string | null;
  title: string;
  detail: string;
  amount: number; // negative = comes off the farm's money
  store_order_id: string | null;
  order_ref: string | null;
  period_start: string; // the pay week (YYYY-MM-DD), for its weekly statement
  payout_status: string | null;
}

export interface FarmerTransactions {
  items: FarmerTransaction[];
  next_before: string | null;
}

export interface PayoutState {
  status: string; // open | pending | paid | settled | owed | carried
  label: string;
  paid_on: string | null;
}

export interface OrderStatementEntry {
  kind: 'sale' | 'refund' | 'charge';
  at: string | null;
  lines: { label: string; amount: number }[];
  net: number;
  period_start: string;
  period_end: string;
  payout: PayoutState;
}

export interface OrderStatement {
  store_order_id: string;
  order_ref: string;
  customer: string; // "First L."
  placed_at: string | null;
  finished_at: string | null;
  what_happened: string;
  fulfillment_method: 'pickup' | 'delivery';
  payment_method: OrderPaymentMethod;
  items: { name: string; unit: string; quantity: number; unit_price: number; line_total: number }[];
  items_total: number;
  promo_code: string | null;
  promo_discount: number;
  delivery_fee: number;
  tax: number; // collected by HarvestHub, not the farm's
  cash_total: number | null; // cash orders: what the customer paid at pickup
  entries: OrderStatementEntry[];
  net: number;
  note: string | null;
}

// Farmer F7 — harvesthub-backend/app/farmer_ratings/schemas.py. No customer
// identity on purpose.
export interface ReceivedRating {
  rating: number;
  comment: string | null;
  created_at: string;
  order_placed_at: string | null;
  items_summary: string;
}

export interface FarmerRatings {
  average: number | null;
  count: number;
  distribution: number[]; // index 0 = 1-star ... index 4 = 5-star
  recent: ReceivedRating[];
}

export interface FarmerEarnings {
  commission_rate: number;
  open_periods: OpenPeriod[];
  in_progress: { order_count: number; estimated_earnings: number };
  awaiting_payout: number;
  owed_carrying: number;
  lifetime_earnings: number;
  lifetime_paid_out: number;
  payouts: FarmerPayout[];
}

// The Promo codes screen — FarmerPromoCodeOut/In (harvesthub-backend/app/promotions/schemas.py).
export type FarmerPromoStatus = 'active' | 'paused' | 'scheduled' | 'ended' | 'used_up';

export interface FarmerPromoCode {
  id: string;
  code: string;
  headline: string;
  details: string[];
  usage_limit: number | null;
  times_used: number;
  show_on_farm_page: boolean;
  status: FarmerPromoStatus;
}

export interface FarmerPromoCodeInput {
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_order_amount: number | null;
  max_discount_amount: number | null;
  usage_limit: number | null;
  once_per_customer: boolean;
  show_on_farm_page: boolean;
  duration_days: number | null; // 7, 14, 30 or 90; null = no end date
}

// --- Home feed (GET /farmers/me/home, 2026-11-28) ------------------------------------

export type AttentionTone = 'urgent' | 'warn' | 'info';
export type AttentionScreen = 'new_product' | 'product' | 'products' | 'orders' | 'delivery_run' | 'deal' | 'pickup_hours';

export interface AttentionItem {
  priority: number;
  tone: AttentionTone;
  title: string;
  body: string;
  action: { screen: AttentionScreen; params: Record<string, string> };
}

export interface HomeOrders {
  to_prepare: number;
  ready: number;
  on_the_way: number;
  missed_recently: number;
  oldest_waiting_since: string | null;
  next_pickup_ends_at: string | null;
}

export interface StockItem {
  id: string;
  name: string;
  image_url: string | null;
  unit: string;
  price: number;
  quantity: number;
  stocked_to: number | null;
  low_at: number;
  level: StockLevel;
  is_active: boolean;
  fill: number; // 0..1 of the last stock number
}

// The "Get your farm ready" checklist (2026-12-05): true once each is done.
export interface FarmSetup {
  profile: boolean; // a farm photo and a few words about the farm
  pickup_hours: boolean;
  product: boolean;
  delivery: boolean; // optional
  deal: boolean; // optional: a published group deal
}

export interface FarmerHome {
  attention: AttentionItem[];
  orders: HomeOrders;
  deliveries: RunSummary[];
  stock: StockItem[];
  deals: Deal[];
  /** Missing from a server older than 2026-12-05. */
  setup?: FarmSetup;
}

// --- Dashboard (GET /farmers/me/dashboard, 2026-11-28) -------------------------------

export interface DashboardSummary {
  earned: number; // after commission, refunds and charges; cash sales included
  sales: number;
  delivery_fees: number;
  commission: number;
  refunds: number;
  charges: number;
  cash_collected: number;
  from_harvesthub: number; // earned minus the cash already in hand
  orders: number;
  items_sold: number;
  product_count: number;
}

export interface DashboardBucket {
  key: string;
  label: string;
  amount: number;
  current: boolean;
}

export interface DashboardProduct {
  product_id: string | null;
  name: string;
  unit: string;
  quantity: number;
  amount: number;
  image_url: string | null;
}

export interface PayoutDue {
  amount: number;
  date: string;
  period_start: string;
  period_end: string;
  so_far: boolean;
}

export interface DashboardMoney {
  next_payout: PayoutDue | null;
  upcoming: PayoutDue[];
  being_sent: { amount: number; period_start: string; period_end: string }[];
  owed: number;
  last_paid: { amount: number; paid_on: string | null; period_start: string; period_end: string } | null;
  lifetime_paid_out: number;
  lifetime_earnings: number;
}

export interface FarmerDashboard {
  period: { kind: 'week' | 'month' | 'year' | 'all'; start: string | null; end: string };
  first_sale_on: string | null;
  summary: DashboardSummary;
  previous: { start: string; earned: number } | null;
  series: DashboardBucket[];
  products: DashboardProduct[];
  money: DashboardMoney;
}
