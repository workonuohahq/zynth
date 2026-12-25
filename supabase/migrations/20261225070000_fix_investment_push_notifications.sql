-- Prevent investment top-ups from being announced twice and render complete
-- new-investment notifications with their strategy and NAV context.
--
-- Wallet, investment principal, units, and NAV calculations are intentionally
-- unchanged. This migration only changes notification generation.

create or replace function public.notify_transaction()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  e text;
  a text := '₦' || to_char(new.amount, 'FM999G999G999G990D00');
  v_strategy text := '';
  v_nav text := '';
  v_data jsonb;
begin
  if tg_op = 'INSERT' then
    -- Top-ups already create their own correctly worded notification inside
    -- zynth_create_topup(). Do not also classify their ledger transaction as
    -- a brand-new investment.
    e := case
      when new.type = 'investment'
        and coalesce(new.metadata->>'source', '') <> 'investment_topup'
        then 'investment.created'
      when new.type = 'profit_withdrawal' then 'withdrawal.requested'
      when new.type = 'fee_deduction' then 'account.generic'
      else null
    end;
  elsif old.status is distinct from new.status then
    e := case
      when new.type = 'profit_withdrawal' and new.status = 'failed'
        then 'withdrawal.rejected'
      when new.type = 'profit_withdrawal' and new.status = 'completed'
        then 'withdrawal.paid'
      else null
    end;
  end if;

  if e is not null then
    if e = 'investment.created' then
      select coalesce(s.name, ''), coalesce(
        to_char(nullif(new.metadata->>'nav', '')::numeric, 'FM999999990D000000'),
        ''
      )
      into v_strategy, v_nav
      from (select 1) seed
      left join public.zynth_strategies s
        on s.id = nullif(new.metadata->>'strategy_id', '')::uuid;
    end if;

    v_data := jsonb_build_object(
      'amount', a,
      'reference', coalesce(new.reference, ''),
      'reason', coalesce(new.failure_reason, ''),
      'strategy', v_strategy,
      'nav', v_nav
    );

    perform public.zynth_emit_notification(new.user_id, e, v_data);
  end if;

  return new;
end
$function$;

update public.zynth_notification_templates
set body = '{{amount}} has been invested in {{strategy}} at NAV {{nav}}.'
where event_key = 'investment.created'
  and enabled = true;
