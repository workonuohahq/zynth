import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("ZPA salary cycles are anchored to role assignment and fixed 720-hour windows", () => {
  const migration = read("../../supabase/migrations/20261222140000_zpa_30_day_salary_cycle.sql");
  assert.match(migration, /role_assigned_at timestamptz not null/);
  assert.match(migration, /interval '720 hours'/);
  assert.match(migration, /unique \(zpa_id,role_assigned_at,cycle_number\)/);
  assert.match(migration, /zynth_ensure_zpa_salary_cycle/);
});

test("Salary credit is cycle-idempotent and stays in the ZPA earnings ledger", () => {
  const migration = read("../../supabase/migrations/20261222140000_zpa_30_day_salary_cycle.sql");
  assert.match(migration, /zynth_zpa_salary_cycle_earning_unique/);
  assert.match(migration, /on conflict \(salary_cycle_id\) where salary_cycle_id is not null do nothing/);
  assert.match(migration, /'zpa_salary'/);
  assert.match(migration, /'ledger_only',true/);
  assert.match(migration, /status='missed'/);
});

test("The scheduled ZPA processor no longer creates or releases milestone payouts", () => {
  const migration = read("../../supabase/migrations/20261222140000_zpa_30_day_salary_cycle.sql");
  const sql = migration.toLowerCase();
  const start = sql.indexOf("create or replace function public.zynth_process_zpa()");
  const end = sql.indexOf("create or replace function public.zynth_zpa_salary_dashboard", start);
  assert.ok(start >= 0 && end > start);
  const processor = migration.slice(start, end);
  assert.doesNotMatch(processor, /earning_type\s*=\s*'milestone'/);
  assert.doesNotMatch(processor, /zynth_zpa_milestones/);
});

test("ZPA salary dashboard and admin controls use authenticated server RPCs", () => {
  const userRoute = read("../../app/api/zpa/route.ts");
  const adminRoute = read("../../app/api/admin/zpa/route.ts");
  assert.match(userRoute, /zynth_zpa_salary_dashboard/);
  assert.match(adminRoute, /zynth_admin_zpa_salary_dashboard/);
  assert.match(adminRoute, /zynth_admin_zpa_salary_settings/);
});

test("ZPA dashboards no longer expose milestone targets and show salary history", () => {
  const desk = read("../../components/zpa-desk.tsx");
  const admin = read("../../components/admin-zpa.tsx");
  const insights = read("../../components/zpa-insights-panel.tsx");
  assert.doesNotMatch(desk, /milestone/i);
  assert.doesNotMatch(admin, /milestone/i);
  assert.doesNotMatch(insights, /milestone/i);
  assert.match(desk, /30-day salary progress/);
  assert.match(desk, /salary\.history/);
  assert.match(desk, /serverOffset/);
});

test("Dashboard RPCs no longer contain milestone eligibility or calendar-month targets", () => {
  const sql = read("../../supabase/migrations/20261222140000_zpa_30_day_salary_cycle.sql").toLowerCase();
  const userStart = sql.lastIndexOf("create or replace function public.zynth_zpa_dashboard");
  const adminStart = sql.lastIndexOf("create or replace function public.zynth_admin_zpa_dashboard");
  assert.ok(userStart >= 0 && adminStart >= 0);
  const userEnd = sql.indexOf("$function$;", userStart) + "$function$;".length;
  const adminEnd = sql.indexOf("$function$;", adminStart) + "$function$;".length;
  assert.doesNotMatch(sql.slice(userStart, userEnd), /milestone|cycle_month|month_end_withheld/);
  assert.doesNotMatch(sql.slice(adminStart, adminEnd), /milestone|month_end_withheld/);
});

test("Multi-role updates preserve an active ZPA assignment timestamp", () => {
  const migration = read("../../supabase/migrations/20261222140000_zpa_30_day_salary_cycle.sql");
  assert.match(migration, /and 'zpa'=any\(new_keys\)/);
  assert.match(migration, /on conflict \(user_id,role_id\) do nothing/);
  assert.match(migration, /zynth_zpa_salary_role_sync/);
});

test("Retired milestone schema is physically removed by the cleanup migration", () => {
  const cleanup = read("../../supabase/migrations/20261222195000_purge_legacy_zpa_milestone_schema.sql");
  assert.match(cleanup, /drop table if exists public\.zynth_zpa_milestones/i);
  assert.match(cleanup, /drop column if exists milestone_threshold/i);
  assert.match(cleanup, /drop column if exists milestone_reward/i);
  assert.match(cleanup, /drop column if exists cycle_month/i);
  assert.match(cleanup, /array\['capital_incentive','salary'\]/i);
  assert.match(cleanup, /LEGACY_ZPA_MILESTONE_DATA_PRESENT/);
});

test("Salary retention is correlated to each acquisition investor", () => {
  const fix = read("../../supabase/migrations/20261222195500_fix_zpa_salary_retention_investor_correlation.sql");
  assert.match(fix, /i\.user_id=acq\.investor_id/);
  assert.match(fix, /EXPECTED_ONE_LEGACY_RETENTION_REFERENCE/);
});
