# ZYNTH financial RPC privilege review — read-only snapshot

**Date:** 2026-12-13  
**Project:** `pcmzoxtvkhzogxvumvzs`  
**Scope:** selected deposit, withdrawal, redemption and settlement SECURITY DEFINER RPCs. This is a targeted review, not a complete audit of all privileged functions.

## Observed execute privileges

| Function | anon | authenticated | service_role | Initial interpretation |
|---|---:|---:|---:|---|
| `credit_deposit(uuid,numeric,text)` | denied | denied | allowed | No in-function `auth.uid()` check observed; caller is restricted to service_role. Review all server callers and service-key custody. |
| `process_nowpayments_ipn(...)` | denied | denied | allowed | Service-role only; also validates a runtime secret from request headers. |
| `zynth_finalize_crypto_payment(...)` | denied | denied | allowed | Service-role only; non-service caller path checks a Vault secret. |
| `request_withdrawal(uuid,numeric,uuid)` | denied | denied | allowed | Not directly callable by end-user JWT; verify trusted API caller checks the session user before RPC. |
| `request_profit_withdrawal(uuid,numeric,uuid)` | denied | allowed | allowed | Function checks `auth.uid() = p_user_id`; currently raises a controlled `REDEMPTION_REQUIRED_FOR_INVESTMENT_PROFITS` error. |
| `process_withdrawal_action(uuid,text,uuid,text)` | denied | allowed | allowed | Checks caller identity, admin role and active account before mutation. |
| `zynth_admin_settle_report(uuid,uuid)` | denied | allowed | allowed | Checks caller identity, admin role and active account before settlement. |
| `zynth_admin_reverse_settlement(uuid,uuid,text)` | denied | allowed | allowed | Checks caller identity and admin role; enforces a reason and reversal preconditions. |
| `zynth_request_redemption(uuid,uuid,numeric)` | denied | allowed | allowed | Checks caller identity equals the target user and scopes investment lookup to that user. |

## Important interpretation

- The `credit_deposit` function body has no `auth.uid()` guard, but the current privilege query shows EXECUTE denied to both `anon` and `authenticated`, and allowed only to `service_role`. That is a materially different risk from a publicly callable credit function.
- Service-role execution is highly privileged. Every server route, webhook handler and scheduled job that can invoke these functions must validate its input and authenticate the expected provider/session before making the RPC call.
- The authenticated-executable admin RPCs must be tested using a normal user token, a suspended admin token, a non-admin token, and the intended active admin token. Every denied attempt must leave balances and ledger rows unchanged.
- The authenticated-executable user RPCs must be tested with a mismatched `p_user_id`, another user's investment/beneficiary IDs, and repeated requests.
- Search paths were fixed for the inspected functions (for example, `public, pg_temp`, `public, extensions`, or empty path with fully-qualified object references). Review all remaining SECURITY DEFINER functions individually, including overloads and trigger functions.

## Changes made

**None.** This review is observational. No function body, grant, revoke, balance, transaction, settlement, or production record was modified.

## Required staging tests

1. Confirm each server-side call site and its authentication boundary.
2. Attempt direct RPC calls as anon and ordinary authenticated users; assert permission denied where intended.
3. Attempt cross-user arguments against every user RPC; assert authorization failure and zero database delta.
4. Attempt every admin RPC as non-admin and suspended admin; assert authorization failure and zero database delta.
5. Replay webhook payloads and provider identifiers; assert one financial effect at most.
6. Run concurrent deposits, withdrawals, redemptions and settlement attempts; assert serialized, idempotent ledger outcomes.
7. Capture database snapshots before and after each denied request and compare balances, transactions, allocations, investment units, settlements and audit events.

Do not treat this selected review as approval for a production security change. The staging database must be available before executing destructive or state-mutating test cases.
