-- HarvestHub — categories reworked (2026-12-05, the owner's choice).
--
-- The 8 categories from 0008 left out a lot that farms sell (jam had nowhere
-- to go, and "Honey" was too narrow). The new list, in browsing order:
--
--   Vegetables · Fruits · Herbs · Eggs · Dairy & cheese · Meat & poultry ·
--   Seafood · Bakery · Pantry · Drinks · Flowers & plants · Home & body
--
-- * Honey becomes part of Pantry (with jam, syrup, sauces, pickles, flour,
--   nuts). Honey products move there, and customers who liked "honey" now
--   like "pantry". The 'honey' category is then removed.
-- * Dairy, Meat and Flowers keep their slugs and get wider names.
-- * Seafood, Bakery, Pantry, Drinks and Home & body are new.
-- * A third tax type, 'nonfood', for things that aren't food (soap, candles,
--   crafts). DC, MD and VA tax them like any goods, not at the food rates.
--   The rates live in app/core/tax.py and are placeholders for the accountant.
--
-- Safe to run more than once.

-- 1. Free the fixed lists. 0008 and 0003 wrote the slugs into CHECKs; drop
--    them whatever they were named, and add the new ones at the end.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.categories'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%slug%'
  loop
    execute format('alter table public.categories drop constraint %I', c.conname);
  end loop;
  for c in
    select conname from pg_constraint
    where conrelid = 'public.customer_profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%produce_interests%'
  loop
    execute format('alter table public.customer_profiles drop constraint %I', c.conname);
  end loop;
  for c in
    select conname from pg_constraint
    where conrelid = 'public.products'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%tax_category%'
  loop
    execute format('alter table public.products drop constraint %I', c.conname);
  end loop;
end $$;

-- 2. The categories, new names and order.
insert into categories (slug, name, sort_order, icon_name) values
  ('vegetables', 'Vegetables',       1,  'eco'),
  ('fruits',     'Fruits',           2,  'local-grocery-store'),
  ('herbs',      'Herbs',            3,  'grass'),
  ('eggs',       'Eggs',             4,  'egg'),
  ('dairy',      'Dairy & cheese',   5,  'icecream'),
  ('meat',       'Meat & poultry',   6,  'restaurant'),
  ('seafood',    'Seafood',          7,  'set-meal'),
  ('bakery',     'Bakery',           8,  'bakery-dining'),
  ('pantry',     'Pantry',           9,  'kitchen'),
  ('drinks',     'Drinks',           10, 'local-drink'),
  ('flowers',    'Flowers & plants', 11, 'local-florist'),
  ('home',       'Home & body',      12, 'spa')
on conflict (slug) do update
  set name = excluded.name, sort_order = excluded.sort_order, icon_name = excluded.icon_name;

-- 3. Honey moves into Pantry.
update products
set category_id = (select id from categories where slug = 'pantry')
where category_id in (select id from categories where slug = 'honey');

update customer_profiles
set produce_interests = array(select distinct x from unnest(array_replace(produce_interests, 'honey', 'pantry')) as x)
where 'honey' = any (produce_interests);

delete from categories where slug = 'honey';

-- 4. The fixed lists again, with the new slugs and the new tax type.
alter table categories add constraint categories_slug_check
  check (slug in ('vegetables', 'fruits', 'herbs', 'eggs', 'dairy', 'meat', 'seafood', 'bakery', 'pantry', 'drinks', 'flowers', 'home'));

alter table customer_profiles add constraint customer_profiles_produce_interests_check
  check (produce_interests <@ array['vegetables', 'fruits', 'herbs', 'eggs', 'dairy', 'meat', 'seafood', 'bakery', 'pantry', 'drinks', 'flowers', 'home']::text[]);

alter table products add constraint products_tax_category_check
  check (tax_category in ('raw', 'prepared', 'nonfood'));

-- Existing products keep their tax type. Whether flowers and plants a farm
-- grew itself are taxed is a question for the accountant, so nothing is moved
-- here; the farm picks the type on each product.
