-- Trigger functions are invoked by PostgreSQL triggers and are not public RPC endpoints.
revoke all on function public.zynth_zpa_snapshot_acquisition_attribution() from public,anon,authenticated;
create index if not exists zynth_zpa_acq_assignment_idx
 on public.zynth_zpa_acquisitions(attribution_assignment_id);