-- Permanently remove the retired ZPA milestone engine's unused schema.
-- Production audit confirmed there are no milestone earning rows, no populated
-- milestone-specific earning fields, no milestone payout functions/triggers,
-- and no dependent views. Abort rather than discard any unexpected legacy data.

do $$
begin
  if exists (
    select 1 from public.zynth_zpa_earnings
    where earning_type = 'milestone'
       or milestone_threshold is not null
       or milestone_reward is not null
       or status = 'month_end_withheld'
  ) then
    raise exception 'LEGACY_ZPA_MILESTONE_DATA_PRESENT: archive/reconcile before schema purge';
  end if;
end;
$$;

drop index if exists public.zynth_zpa_milestone_unique;
drop index if exists public.zynth_zpa_earnings_cycle_idx;

alter table public.zynth_zpa_earnings
  drop constraint if exists zynth_zpa_earnings_check,
  drop constraint if exists zynth_zpa_earnings_earning_type_check,
  drop constraint if exists zynth_zpa_earnings_status_check;

drop table if exists public.zynth_zpa_milestones;

alter table public.zynth_zpa_earnings
  drop column if exists milestone_threshold,
  drop column if exists milestone_reward,
  drop column if exists cycle_month;

alter table public.zynth_zpa_earnings
  add constraint zynth_zpa_earnings_earning_type_check
    check (earning_type = any(array['capital_incentive','salary']::text[])),
  add constraint zynth_zpa_earnings_check
    check (
      (earning_type='capital_incentive'
        and investment_id is not null
        and acquisition_id is not null
        and salary_cycle_id is null)
      or
      (earning_type='salary'
        and investment_id is null
        and acquisition_id is null
        and salary_cycle_id is not null)
    ),
  add constraint zynth_zpa_earnings_status_check
    check (status = any(array[
      'qualifying','pending','available','withdrawn','failed','reversed'
    ]::text[]));

comment on table public.zynth_zpa_earnings is
  'ZPA ledger for first-investment capital incentives and 30-day salary-cycle earnings only.';
