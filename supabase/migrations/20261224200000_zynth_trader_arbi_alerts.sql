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

-- The browser never calls this function. The existing high-entropy push-worker
-- secret authenticates the server-side scanner using the publishable Supabase key.
create or replace function public.zynth_process_trader_arbi_alerts(
  p_secret text,
  p_opportunities jsonb,
  p_scanned_at timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_item jsonb;
  v_key text;
  v_type text;
  v_instrument text;
  v_buy_exchange text;
  v_sell_exchange text;
  v_quote text;
  v_buy_price numeric;
  v_sell_price numeric;
  v_gross_edge numeric;
  v_net_edge numeric;
  v_fee_assumption text;
  v_rows integer;
  v_inserted integer;
  v_candidates integer := 0;
  v_claimed integer := 0;
  v_notifications integer := 0;
  v_recipients integer := 0;
  v_title text;
  v_body text;
begin
  if p_secret is null or not exists (
    select 1 from vault.decrypted_secrets
    where name = 'zynth_push_worker_secret'
      and decrypted_secret = p_secret
  ) then
    raise exception 'UNAUTHORIZED';
  end if;

  select count(*) into v_recipients
  from public.users u
  where u.account_status = 'active'
    and exists (
      select 1
      from public.zynth_user_roles ur
      join public.zynth_roles r on r.id = ur.role_id
      where ur.user_id = u.id
        and ur.is_active
        and r.is_active
        and r.key = 'trader'
        and (ur.expires_at is null or ur.expires_at > clock_timestamp())
    );

  if v_recipients = 0 then
    return jsonb_build_object('ok', true, 'recipients', 0, 'candidates', 0, 'claimed', 0, 'notifications_created', 0);
  end if;

  for v_item in
    select value
    from jsonb_array_elements(coalesce(p_opportunities, '[]'::jsonb)) with ordinality as items(value, ordinal)
    order by ordinal
    limit 25
  loop
    v_key := left(coalesce(v_item->>'key', ''), 240);
    v_type := coalesce(v_item->>'type', '');
    v_instrument := left(coalesce(v_item->>'instrument', 'XRP'), 40);
    v_buy_exchange := left(coalesce(v_item->>'buyExchange', ''), 100);
    v_sell_exchange := left(coalesce(v_item->>'sellExchange', ''), 100);
    v_quote := left(coalesce(v_item->>'quote', ''), 12);
    v_buy_price := nullif(v_item->>'buyPrice', '')::numeric;
    v_sell_price := nullif(v_item->>'sellPrice', '')::numeric;
    v_gross_edge := nullif(v_item->>'grossEdgePct', '')::numeric;
    v_net_edge := nullif(v_item->>'netEdgePct', '')::numeric;
    v_fee_assumption := left(coalesce(v_item->>'feeAssumption', 'Estimated fees'), 120);

    if v_key = '' or v_type not in ('spot', 'perpetual')
       or v_buy_exchange = '' or v_sell_exchange = '' or v_quote = ''
       or v_buy_price is null or v_sell_price is null
       or v_gross_edge is null or v_net_edge is null
       or v_net_edge < 0.15 then
      continue;
    end if;

    v_candidates := v_candidates + 1;
    insert into public.zynth_trader_arbi_alert_state (
      opportunity_key, last_notified_at, last_net_edge_pct, updated_at
    ) values (
      v_key, clock_timestamp(), v_net_edge, clock_timestamp()
    )
    on conflict (opportunity_key) do update
      set last_notified_at = clock_timestamp(),
          last_net_edge_pct = excluded.last_net_edge_pct,
          updated_at = clock_timestamp()
      where public.zynth_trader_arbi_alert_state.last_notified_at
              < clock_timestamp() - interval '15 minutes'
         or abs(public.zynth_trader_arbi_alert_state.last_net_edge_pct - excluded.last_net_edge_pct) >= 0.20;

    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      continue;
    end if;
    v_claimed := v_claimed + 1;

    v_title := 'XRP ' || initcap(v_type) || ' arbitrage detected';
    v_body := 'Buy ' || v_instrument || ' on ' || v_buy_exchange || ' at '
      || trim(to_char(v_buy_price, 'FM999999999990.00000000')) || ' ' || v_quote
      || '; sell on ' || v_sell_exchange || ' at '
      || trim(to_char(v_sell_price, 'FM999999999990.00000000')) || ' ' || v_quote
      || '. Gross spread: ' || round(v_gross_edge, 3)::text
      || '%. Estimated net spread: ' || round(v_net_edge, 3)::text
      || '% after assumed 0.10% fees per leg. Scanned at '
      || to_char(coalesce(p_scanned_at, clock_timestamp()) at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') || ' UTC.';

    insert into public.notifications(user_id, title, body, type, metadata)
    select u.id, v_title, v_body, 'trader',
      jsonb_build_object(
        'event', 'xrp_arbitrage_opportunity',
        'source', 'zynth_arbi_scanner',
        'opportunity_key', v_key,
        'market_type', v_type,
        'instrument', v_instrument,
        'buy_exchange', v_buy_exchange,
        'sell_exchange', v_sell_exchange,
        'buy_price', v_buy_price,
        'sell_price', v_sell_price,
        'quote', v_quote,
        'gross_edge_pct', v_gross_edge,
        'net_edge_pct', v_net_edge,
        'fee_assumption', v_fee_assumption,
        'scanned_at', coalesce(p_scanned_at, clock_timestamp()),
        'action_url', '/trader'
      )
    from public.users u
    where u.account_status = 'active'
      and exists (
        select 1
        from public.zynth_user_roles ur
        join public.zynth_roles r on r.id = ur.role_id
        where ur.user_id = u.id
          and ur.is_active
          and r.is_active
          and r.key = 'trader'
          and (ur.expires_at is null or ur.expires_at > clock_timestamp())
      );

    get diagnostics v_inserted = row_count;
    v_notifications := v_notifications + v_inserted;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'recipients', v_recipients,
    'candidates', v_candidates,
    'claimed', v_claimed,
    'notifications_created', v_notifications
  );
end;
$function$;

revoke all on function public.zynth_process_trader_arbi_alerts(text, jsonb, timestamptz) from public, authenticated;
grant execute on function public.zynth_process_trader_arbi_alerts(text, jsonb, timestamptz) to anon, service_role;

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
