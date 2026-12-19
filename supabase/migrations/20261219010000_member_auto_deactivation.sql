create table if not exists public.zynth_member_deactivation_schedule (
  user_id uuid primary key references public.users(id) on delete cascade,
  registered_at timestamptz not null,
  notice_at timestamptz not null,
  deactivate_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','notice','cancelled','deactivated','skipped')),
  notice_sent_at timestamptz,
  deactivated_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references public.users(id) on delete set null,
  cancel_reason text,
  skip_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zynth_member_deactivation_schedule_dates_check check (notice_at > registered_at and deactivate_at > notice_at)
);

create index if not exists zynth_member_deactivation_due_idx
  on public.zynth_member_deactivation_schedule(status, notice_at, deactivate_at);

alter table public.zynth_member_deactivation_schedule enable row level security;

create or replace function public.zynth_schedule_new_member_deactivation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.zynth_member_deactivation_schedule(user_id, registered_at, notice_at, deactivate_at)
  values (new.id, new.created_at, new.created_at + interval '14 days', new.created_at + interval '19 days')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists zynth_schedule_member_deactivation on public.users;
create trigger zynth_schedule_member_deactivation
after insert on public.users
for each row execute function public.zynth_schedule_new_member_deactivation();

revoke all on public.zynth_member_deactivation_schedule from anon, authenticated;
revoke all on function public.zynth_schedule_new_member_deactivation() from public, anon, authenticated;
