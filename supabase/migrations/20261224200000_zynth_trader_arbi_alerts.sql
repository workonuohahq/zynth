-- Durable deduplication for scheduled, view-only XRP arbitrage alerts.
create table if not exists public.zynth_trader_arbi_alert_state (
  opportunity_key text primary key,
  last_notified_at timestamptz not null default now(),
  last_net_edge_pct numeric(12,6) not null,
  updated_at timestamptz not null default now()
);

alter table public.zynth_trader_arbi_alert_state enable row level security;
revoke all on table public.zynth_trader_arbi_alert_state from anon, authenticated;
grant all on table public.zynth_trader_arbi_alert_state to service_role;

create or replace function public.zynth_claim_trader_arbi_alert(
  p_opportunity_key text,
  p_net_edge_pct numeric
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rows integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_opportunity_key is null or length(p_opportunity_key) < 3
     or length(p_opportunity_key) > 240 or p_net_edge_pct is null then
    raise exception 'INVALID_ARBITRAGE_ALERT';
  end if;

  insert into public.zynth_trader_arbi_alert_state (
    opportunity_key, last_notified_at, last_net_edge_pct, updated_at
  ) values (
    p_opportunity_key, clock_timestamp(), p_net_edge_pct, clock_timestamp()
  )
  on conflict (opportunity_key) do update
    set last_notified_at = clock_timestamp(),
        last_net_edge_pct = excluded.last_net_edge_pct,
        updated_at = clock_timestamp()
    where public.zynth_trader_arbi_alert_state.last_notified_at
            < clock_timestamp() - interval '15 minutes'
       or abs(public.zynth_trader_arbi_alert_state.last_net_edge_pct - excluded.last_net_edge_pct) >= 0.20;

  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$function$;

revoke all on function public.zynth_claim_trader_arbi_alert(text, numeric) from public, anon, authenticated;
grant execute on function public.zynth_claim_trader_arbi_alert(text, numeric) to service_role;

-- Supabase Cron drives the scan independently of any Trader page being open.
-- Reuse the existing push-worker secret stored in Vault; no new API key is introduced.
do $schedule$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'zynth-xrp-arbi-scan'
  limit 1;
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'zynth-xrp-arbi-scan',
    '* * * * *',
    $command$
      select net.http_post(
        url := 'https://zynth.devs.surf/api/cron/arbi-scan',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-zynth-push-secret',
          (select decrypted_secret from vault.decrypted_secrets where name = 'zynth_push_worker_secret' limit 1)
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
      );
    $command$
  );
end;
$schedule$;
