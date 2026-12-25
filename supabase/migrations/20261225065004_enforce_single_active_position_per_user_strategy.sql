-- Establish the one-active-position uniqueness invariant.
create unique index if not exists zynth_one_active_position_per_user_strategy
on public.zynth_investments(user_id,strategy_id) where status='active';