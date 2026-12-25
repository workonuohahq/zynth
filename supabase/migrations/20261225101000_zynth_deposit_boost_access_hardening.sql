-- Deposit Boost: explicit client denial policies and authenticated-only RPC grants.
drop policy if exists deposit_boost_campaigns_deny_client_access on public.deposit_boost_campaigns;
create policy deposit_boost_campaigns_deny_client_access
on public.deposit_boost_campaigns
for all to anon, authenticated
using (false)
with check (false);

drop policy if exists deposit_boost_redemptions_deny_client_access on public.deposit_boost_redemptions;
create policy deposit_boost_redemptions_deny_client_access
on public.deposit_boost_redemptions
for all to anon, authenticated
using (false)
with check (false);

revoke all on function public.admin_save_deposit_boost_campaign(
 uuid,uuid,text,text,numeric,numeric,numeric,integer,integer,text,timestamptz,timestamptz,boolean
) from public, anon;
grant execute on function public.admin_save_deposit_boost_campaign(
 uuid,uuid,text,text,numeric,numeric,numeric,integer,integer,text,timestamptz,timestamptz,boolean
) to authenticated;

revoke all on function public.admin_list_deposit_boost_campaigns(uuid) from public, anon;
grant execute on function public.admin_list_deposit_boost_campaigns(uuid) to authenticated;

revoke all on function public.create_deposit_request_with_boost(uuid,numeric,text,uuid,text) from public, anon;
grant execute on function public.create_deposit_request_with_boost(uuid,numeric,text,uuid,text) to authenticated;

revoke all on function public.create_topup_deposit_request_with_boost(uuid,uuid,numeric,text,text) from public, anon;
grant execute on function public.create_topup_deposit_request_with_boost(uuid,uuid,numeric,text,text) to authenticated;

revoke all on function public.create_crypto_deposit_request_with_boost(uuid,numeric,uuid,uuid,text) from public, anon;
grant execute on function public.create_crypto_deposit_request_with_boost(uuid,numeric,uuid,uuid,text) to authenticated;
