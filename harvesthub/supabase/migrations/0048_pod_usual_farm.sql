-- 0048: a pod's usual farm (decided with the user 2026-12-10;
-- app/pods/service.py).
--
-- Members can order from any farm that delivers to the pod's drop point on
-- its day, but the fee is only shared between members who order from the
-- same farm for the same time. So the host can pin one farm as the pod's
-- usual farm: it's listed first and suggested to everyone. It's optional,
-- and members can still order from any farm.
--
-- The same change drops the half-mile rule: members can live anywhere, and
-- the drop point doesn't have to be near the host's home. Nothing in the
-- database held that rule, so only this column is new.
--
-- usual_farmer_id  the host's pick; cleared if the farm's account goes away

alter table pods
  add column if not exists usual_farmer_id uuid references farmer_profiles(id) on delete set null;
