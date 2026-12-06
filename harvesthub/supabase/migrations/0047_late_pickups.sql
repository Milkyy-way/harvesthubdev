-- 0047: when the farm is late with a pickup order (decided with the user
-- 2026-12-05/06; app/pickup/service.py).
--
--   * The farm is late if the order isn't packed when the customer's chosen
--     pickup time starts. Until it's packed, the customer can cancel and get
--     everything back.
--   * Packed late, during the chosen time: the customer can come in the rest
--     of it (at least an hour), add the extra hour, or choose a new time once.
--     If they do none of those and don't come, they get everything back.
--   * Packed after the chosen time ended: no new window. The customer chooses
--     a new time or cancels; if they do neither within 24 hours, the order is
--     cancelled and refunded.
--   * Whenever the customer gets everything back because the farm was late,
--     the farm pays only Stripe's fee on it (2.9% + 30¢), not the service fee.
--
-- packed_late       the farm tapped Ready after the chosen time started
-- pickup_moved_at   the customer chose a new pickup time (once)
-- pickup_choose_by  packed after the chosen time ended: choose a new time by then

alter table store_orders
  add column if not exists packed_late boolean not null default false,
  add column if not exists pickup_moved_at timestamptz,
  add column if not exists pickup_choose_by timestamptz;

-- The job that cancels orders nobody chose a new time for.
create index if not exists store_orders_pickup_choose_by_idx
  on store_orders (pickup_choose_by)
  where pickup_choose_by is not null;
