-- 0045: pickup times chosen at checkout, and group deal alerts near the farm
-- (decided with the user 2026-12-02).
--
-- 1. Pickup hours. A farm sets weekly pickup hours (wall-clock, America/New_York,
--    like its delivery windows) and how long it needs to pack an order. At
--    checkout the customer picks a 3-hour block inside those hours, up to 7 days
--    ahead; it's stored on the store order (pickup_starts_at / pickup_ends_at,
--    which until now were only set when the farm tapped Ready). A farm with no
--    pickup hours takes no pickup orders until it sets them.
--
-- 2. Deal alerts. notification_settings.deal_alerts: the customer's answer to
--    "Tell me about group deals near me" (null = not asked yet; Apple only
--    allows promotional pushes to people who said yes). group_deal_alerts: who
--    should hear about which deal, and when they did — at most one deal alert a
--    day per customer, so the rest wait and go out together.
--    group_deal_reminders: "Remind me when it opens", from customers without
--    Harvest Pass during the members' first 24 hours.

create table if not exists farm_pickup_hours (
  id uuid primary key default gen_random_uuid(),
  farmer_id uuid not null references profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Monday
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (farmer_id, weekday, start_time)
);

alter table farm_pickup_hours enable row level security;

create table if not exists farm_pickup_settings (
  farmer_id uuid primary key references profiles (id) on delete cascade,
  -- How long the farm needs between an order and its pickup time.
  prep_hours integer not null default 2 check (prep_hours between 0 and 48),
  updated_at timestamptz not null default now()
);

alter table farm_pickup_settings enable row level security;

create index if not exists store_orders_pickup_slot_idx
  on store_orders (farmer_id, pickup_starts_at)
  where fulfillment_method = 'pickup';

alter table notification_settings add column if not exists deal_alerts boolean;

create table if not exists group_deal_alerts (
  deal_id uuid not null references group_deals (id) on delete cascade,
  customer_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (deal_id, customer_id)
);

create index if not exists group_deal_alerts_unsent_idx on group_deal_alerts (customer_id) where sent_at is null;

alter table group_deal_alerts enable row level security;

create table if not exists group_deal_reminders (
  deal_id uuid not null references group_deals (id) on delete cascade,
  customer_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (deal_id, customer_id)
);

alter table group_deal_reminders enable row level security;
