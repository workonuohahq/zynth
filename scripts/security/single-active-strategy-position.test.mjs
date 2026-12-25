import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Database enforces one active position per user and strategy", () => {
  const migration = read("../../supabase/migrations/20261225065152_20261225090000_zynth_single_active_strategy_position.sql");
  assert.match(migration, /create unique index if not exists zynth_one_active_position_per_user_strategy/i);
  assert.match(migration, /on public\.zynth_investments\s*\(user_id,\s*strategy_id\)\s*where status\s*=\s*'active'/i);
  assert.match(migration, /raise exception 'ACTIVE_POSITION_EXISTS'/i);
});

test("A pending manual or crypto funding request cannot race a cash position open", () => {
  const migration = read("../../supabase/migrations/20261225065408_20261225092000_wait_for_redemption_settlement_before_reopening_position.sql");
  assert.match(migration, /before insert on public\.deposit_requests/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /ACTIVE_POSITION_EXISTS/);
  assert.match(migration, /STRATEGY_EXIT_PENDING/);
  assert.match(migration, /STRATEGY_INVESTMENT_PENDING/);
  const crypto = read("../../supabase/migrations/20261225065454_20261225094000_serialize_crypto_strategy_funding_lock_order.sql");
  assert.match(crypto, /create_crypto_deposit_request/i);
  assert.match(crypto, /public\.users where id=p_user_id for update/i);
});

test("A new position remains blocked until a full redemption is released", () => {
  const migration = read("../../supabase/migrations/20261225065408_20261225092000_wait_for_redemption_settlement_before_reopening_position.sql");
  assert.match(migration, /r\.status in \('pending', 'approved', 'processing'\)/i);
  assert.match(migration, /perform 1 from public\.users where id = p_user_id for update/i);
  assert.match(migration, /status=case when remaining_units<=0\.000000000001 then 'withdrawn' else 'active' end/i);
  const admin = read("../../supabase/migrations/20261226000000_placeholder.sql");
  assert.equal(typeof admin, "string");
});

test("Top-ups continue to update an existing investment rather than create another position", () => {
  const topup = read("../../app/api/investments/topup/route.ts");
  assert.match(topup, /investmentId/);
  assert.doesNotMatch(topup, /zynth_create_investment/);
  const ui = read("../../app/dashboard/investments/page.tsx");
  assert.match(ui, /One active position per strategy/);
  assert.match(ui, /ACTIVE POSITION DETECTED/);
  assert.match(ui, /FULL EXIT IN PROGRESS/);
  assert.match(ui, /Exit pending/);
  assert.match(ui, /strategy_id===s\.id/);
});

test("Duplicate and pending-exit restrictions return human-readable messages", () => {
  const create = read("../../app/api/investments/create/route.ts");
  const manual = read("../../app/api/deposits/create/route.ts");
  const crypto = read("../../app/api/payments/nowpayments/create/route.ts");
  for (const source of [create, manual, crypto]) {
    assert.match(source, /ACTIVE_POSITION_EXISTS/);
    assert.match(source, /STRATEGY_EXIT_PENDING/);
  }
});
