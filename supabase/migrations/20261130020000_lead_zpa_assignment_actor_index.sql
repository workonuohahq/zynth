-- Supporting index for the assignment audit actor foreign key.
create index if not exists zynth_zpa_lead_assigned_by_idx
  on public.zynth_zpa_lead_assignments(assigned_by);
