-- A Lead ZPA's own historical ZPA-code acquisitions are verifiably personal referrals.
-- Do not infer team membership for any other legacy ZPA acquisition.
drop trigger if exists trg_zynth_zpa_snapshot_acquisition_attribution on public.zynth_zpa_acquisitions;
update public.zynth_zpa_acquisitions a
set attributed_lead_zpa_id=a.zpa_id,
    attribution_assignment_id=null,
    attribution_quality='lead_personal'
where a.attribution_quality='legacy_unverified'
  and exists (
    select 1 from public.zynth_user_roles ur
    join public.zynth_roles r on r.id=ur.role_id
    where ur.user_id=a.zpa_id and r.key='lead_zpa'
      and ur.is_active and r.is_active
      and (ur.expires_at is null or ur.expires_at>now())
  );
create trigger trg_zynth_zpa_snapshot_acquisition_attribution
before insert or update of attributed_lead_zpa_id,attribution_assignment_id,attribution_quality
on public.zynth_zpa_acquisitions for each row
execute function public.zynth_zpa_snapshot_acquisition_attribution();