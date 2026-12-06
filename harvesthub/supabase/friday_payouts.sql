-- HarvestHub — the Friday payout routine (and approving a farmer).
-- Paste ONE step at a time into the Supabase SQL editor and run it.
--
-- How the week works:
--   * Every Friday at 20:00 UTC the database runs the payout job by itself
--     (3:00 PM New York in winter, 4:00 PM in summer). Never run it by hand.
--   * It pays the Saturday–Friday week that ended LAST Friday. Example: the run
--     on Fri Dec 4 covers Sat Nov 21 – Fri Nov 27. Sales from Nov 28 – Dec 4 are
--     in the run on Fri Dec 11.
--   * A week the farm ended owing money (cash orders, cancel fees) is NOT listed
--     here: it comes off that farm's next payout by itself.
--   * A week stays on the "who to pay" list until you mark it paid.
--
-- Order: Step 0 → 1 → 2 → bank transfer → Step 3 → Step 4.


-- =============================================================================
-- STEP 0 — Did today's payout run happen? (run after 3 PM New York)
-- Expect a row from today with status "succeeded".
-- =============================================================================
select d.status,
       d.start_time at time zone 'America/New_York' as ran_at_new_york,
       d.return_message
from cron.job_run_details d
join cron.job j on j.jobid = d.jobid
where j.jobname = 'weekly_farmer_payout_sweep'
order by d.start_time desc
limit 3;


-- =============================================================================
-- STEP 1 — Who to pay and how much: one line per farm.
-- "total_to_pay" is the amount for the bank transfer.
-- Copy that farm's "payout_ids" cell; Step 3 needs it.
-- Test farms ("ZZ Autotest") and the built-in sample farms are left out.
-- =============================================================================
select fp.farm_name,
       pr.full_name                 as owner,
       u.email,
       pr.phone,
       count(*)                     as weeks_unpaid,
       string_agg(to_char(p.pay_period_start, 'Mon DD') || ' – ' || to_char(p.pay_period_end, 'Mon DD')
                  || ': $' || p.net_total, ', ' order by p.pay_period_start) as weeks,
       sum(p.net_total)             as total_to_pay,
       string_agg(p.id::text, ',' order by p.pay_period_start) as payout_ids
from farmer_payouts p
join farmer_profiles fp on fp.id = p.farmer_id
join profiles pr        on pr.id = p.farmer_id
join auth.users u       on u.id = p.farmer_id
where p.status = 'pending_disbursement'
  and p.net_total > 0
  and fp.farm_name not like 'ZZ Autotest%'
  and u.email not like 'seed-%@harvesthub.test'
group by fp.farm_name, pr.full_name, u.email, pr.phone
order by fp.farm_name;


-- =============================================================================
-- STEP 2 — (optional) How each week's amount was worked out, to double-check.
--   to_pay = sales − commission − cash_farm_already_got − fees + owed_from_earlier_weeks
-- (owed_from_earlier_weeks is zero or negative)
-- =============================================================================
select fp.farm_name,
       p.pay_period_start      as week_from,
       p.pay_period_end        as week_to,
       p.gross_total           as sales,
       p.commission_total      as harvesthub_commission,
       p.cash_collected_total  as cash_farm_already_got,
       p.fee_total             as fees_charged,
       p.carried_in_total      as owed_from_earlier_weeks,
       p.net_total             as to_pay,
       (select count(*) from farmer_ledger_entries le where le.payout_id = p.id) as orders_and_adjustments,
       p.id                    as payout_id
from farmer_payouts p
join farmer_profiles fp on fp.id = p.farmer_id
join auth.users u       on u.id = p.farmer_id
where p.status = 'pending_disbursement'
  and p.net_total > 0
  and fp.farm_name not like 'ZZ Autotest%'
  and u.email not like 'seed-%@harvesthub.test'
order by fp.farm_name, p.pay_period_start;


-- ---- now do the bank transfer(s) ----


-- =============================================================================
-- STEP 3 — Mark a farm paid, AFTER the bank transfer has gone out.
-- One farm at a time. Replace the two PASTE_ texts:
--   * the bank confirmation number
--   * that farm's payout_ids cell from Step 1 (keep the quotes)
-- The rows it shows should add up to what you sent. The farmer gets a
-- "Payout sent" push and email within about 15 minutes.
-- =============================================================================
update farmer_payouts
set status         = 'paid',
    disbursed_at   = now(),
    disbursed_note = 'PASTE_BANK_CONFIRMATION_NUMBER'
where id = any (string_to_array('PASTE_PAYOUT_IDS_FROM_STEP_1', ',')::uuid[])
  and status = 'pending_disbursement'
returning (select farm_name from farmer_profiles where id = farmer_payouts.farmer_id) as farm,
          pay_period_start, pay_period_end, net_total, status, disbursed_note;


-- =============================================================================
-- STEP 4 — Check: what's been marked paid, and whether the farmer was told.
-- "farmer_told" turns true within about 15 minutes of Step 3.
-- =============================================================================
select fp.farm_name,
       p.pay_period_start,
       p.pay_period_end,
       p.net_total,
       p.disbursed_at at time zone 'America/New_York' as paid_at_new_york,
       p.disbursed_note,
       exists (select 1 from notifications n where n.dedupe_key = 'payout_sent:' || p.id) as farmer_told
from farmer_payouts p
join farmer_profiles fp on fp.id = p.farmer_id
where p.status = 'paid'
order by p.disbursed_at desc
limit 20;


-- =============================================================================
-- APPROVING A NEW FARMER (any day, any time)
-- A) Find applications waiting for review. Copy the "id" of the one to approve.
-- =============================================================================
select fv.id,
       fp.farm_name,
       pr.full_name as owner,
       u.email,
       fp.address_city || ', ' || fp.address_state as town,
       fv.submitted_at at time zone 'America/New_York' as submitted_new_york
from farmer_verification fv
join profiles pr             on pr.id = fv.id
join auth.users u            on u.id = fv.id
left join farmer_profiles fp on fp.id = fv.id
where fv.status = 'pending_verification'
  and fv.submitted_at is not null
order by fv.submitted_at desc;

-- B) Approve it (replace PASTE_FARMER_ID, keep the quotes). The farm's account
--    opens by itself and the farmer gets an "approved" push and email within
--    about 15 minutes. Then they must set Account → Pickup hours before
--    customers can order pickup from them.
update farmer_verification
set status = 'approved',
    reviewed_at = now()
where id = 'PASTE_FARMER_ID'
  and status = 'pending_verification'
returning id, status, reviewed_at;
