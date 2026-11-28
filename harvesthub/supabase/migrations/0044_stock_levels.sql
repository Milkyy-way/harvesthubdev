-- 0044: stock levels for the farmer's Home and stock alerts (asked for 2026-11-28).
--
-- A product is "running low" at 20% or less of the quantity the farmer last
-- set (at least 1 left), and "sold out" at 0. stocked_to is that last
-- quantity: the app sets it whenever the farmer types a stock number, and
-- orders, holds and deals don't change it. stock_alert is the last level the
-- farmer was told about ('low' or 'out'), so each drop is announced once;
-- it's cleared when the farmer restocks.

alter table products add column if not exists stocked_to integer;
alter table products add column if not exists stock_alert text;
alter table products drop constraint if exists products_stock_alert_check;
alter table products add constraint products_stock_alert_check check (stock_alert in ('low', 'out'));

-- Today's stock is the starting point for every existing product.
update products set stocked_to = quantity_available where stocked_to is null;
