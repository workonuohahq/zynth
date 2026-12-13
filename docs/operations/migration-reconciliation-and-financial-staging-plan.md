# ZYNTH production migration reconciliation — audit snapshot

**Snapshot date:** 2026-12-13  
**Production project:** `pcmzoxtvkhzogxvumvzs` (`eu-west-1`, PostgreSQL 17.6.1)  
**Repository:** `workonuohahq/zynth`, branch `main` at the audit snapshot  
**Status:** inventory only; no migration-history mutation performed.

## Executive summary

- Production migration records: **157**
- SQL migration files in `main`: **119**
- Unique normalized-name matches: **65**
- Production records with no unique normalized-name match: **92**
- Repository files not consumed by those unique name matches: **54**

A normalized-name match removes timestamp digits and punctuation and compares the remaining letters. It is a discovery heuristic only, **not proof that the SQL file produced the recorded production state**. Even matched entries often have different timestamps. No version was marked repaired and no SQL was replayed.

## Production records without a unique name match

- `20260924215800` — `zynth_atomic_money_operations`
- `20260924215810` — `lock_money_rpc_to_server`
- `20260924215826` — `zynth_deposit_activation_engine`
- `20260924215938` — `zynth_goal_layer`
- `20260924215944` — `zynth_fk_indexes`
- `20260925045117` — `ensure_auth_user_profile_trigger`
- `20260925051201` — `harden_admin_control_plane`
- `20260925052240` — `add_notifications_and_vault_maturity_index`
- `20260925052249` — `secure_goal_deletes`
- `20260925052418` — `add_user_vault_maturity_sweep`
- `20260925052440` — `tighten_admin_rpc_grants`
- `20260925062443` — `vault_deposit_manual_payment_flow`
- `20260925062448` — `manual_deposit_admin_processing`
- `20260925062717` — `secure_manual_deposit_admin_access`
- `20260925062723` — `consolidate_deposit_select_policy`
- `20260925063138` — `fix_deposit_payment_security_definer`
- `20260925064955` — `fix_transaction_notifications_status_aware`
- `20260925081548` — `add_unique_deposit_payment_references`
- `20260925082823` — `fix_deposit_payment_reference_generation`
- `20260925093717` — `secure_withdrawal_policy_rpc_execute`
- `20260925203345` — `add_btest_mt5_connectivity_tables`
- `20260925203442` — `lock_down_btest_tables`
- `20260925204508` — `replace_btest_metaapi_with_mtapi`
- `20260925204711` — `lock_down_btest_mt5_tables`
- `20260925205423` — `replace_btest_mtapi_with_provider_neutral_mt5`
- `20260926025702` — `simplify_mt5_and_add_nav_accounting_engine`
- `20260926031627` — `zynth_portfolio_settlement_architecture`
- `20260926031633` — `zynth_transaction_types`
- `20260926031640` — `zynth_admin_control_plane`
- `20260926031912` — `zynth_deposit_to_cash_wallet`
- `20260926031918` — `zynth_trader_role_control`
- `20260926031946` — `zynth_purge_legacy_engines`
- `20260926032018` — `zynth_vault_profit_withdrawal_engine`
- `20260926032028` — `zynth_profit_withdrawal_allocation_integrity`
- `20260926032052` — `zynth_admin_vault_settings`
- `20260926032125` — `zynth_investment_entry_gate`
- `20260926032141` — `zynth_notification_cleanup`
- `20260926034237` — `add_settlement_reversal_controls`
- `20260926071500` — `20260926110000_test_redemption_function`
- `20260926071606` — `20260926111500_investment_exit_topup_engine`
- `20260926071613` — `20260926112000_release_due_redemptions_in_summary`
- `20260926082637` — `notification_control_center`
- `20260926162631` — `add_referral_programme`
- `20260926162641` — `harden_referral_engine_and_dashboards`
- `20260926162842` — `enable_referral_program_and_enforce_pending_period`
- `20260926203602` — `zynth_customer_service_chat_tickets`
- `20260926203837` — `zynth_support_reply_notifications`
- `20260927053546` — `multi_role_rbac_foundation`
- `20260927053801` — `multi_role_trader_onboarding_fix`
- `20260927201055` — `admin_notification_deduplication_batching`
- `20260927201105` — `admin_notification_batch_activity_order`
- `20260927201129` — `align_admin_dedupe_index_with_activity_order`
- `20260927201411` — `fix_admin_batch_fixed_window_and_type_key`
- `20260928071024` — `fix_push_worker_rpc_permissions`
- `20260928071153` — `fix_push_subscription_revoke_permissions`
- `20260928173204` — `purge_legacy_push_infrastructure`
- `20260930073345` — `zpa_claim_guardrails`
- `20260930073417` — `zpa_fk_indexes`
- `20261002062827` — `purge_legacy_investment_strategy_rls`
- `20261002064502` — `zpa_attribution_email_confirmation_hardening`
- `20261002085857` — `repair_zynth_has_role_execute_grant`
- `20261002090343` — `simplify_nowpayments_checkout_authorization`
- `20261003213108` — `make_referral_auth_lifecycle_authoritative`
- `20261004073720` — `phase_1_security_foundation_hardening`
- `20261004074132` — `phase_2_device_session_security_center`
- `20261004074334` — `phase_2_security_center_privacy_hardening`
- `20261004075628` — `phase_4_kyc_profile_workflows`
- `20261004090429` — `phase_6_strategy_capacity_guard`
- `20261004090439` — `phase_6_capacity_confirmation_guard`
- `20261004090634` — `phase_6_strategy_intelligence_date_fix`
- `20261004090654` — `phase_6_capacity_source_alignment`
- `20261004093255` — `phase_9_10_11_referral_risk_compliance`
- `20261004103044` — `phase_12_18_purge_duplicate_statement_indexes`
- `20261004180111` — `pwa_security_session_reuse_fix`
- `20261006024127` — `withdrawal_pin_crypto_search_path_hardening`
- `20261006033239` — `20261006051500_harden_all_withdrawal_kyc_gates`
- `20261006033318` — `20261006053000_dynamic_kyc_form_submission_hardening`
- `20261006034713` — `kyc_admin_professional_queue_filters`
- `20261008180150` — `zynth_trade_audit_hardening`
- `20261008181639` — `zynth_trade_scheduler_tick`
- `20261008181649` — `zynth_trade_scheduler_service_role`
- `20261008182653` — `finish_zynth_trade_accounting_bridge`
- `20261008182719` — `complete_zynth_trade_settlement_flow`
- `20261008182733` — `wire_zynth_trade_due_submission_scheduler`
- `20261008182753` — `fix_zynth_trade_scheduler_timezone_lookup`
- `20261008182810` — `optimize_zynth_trade_rls_policies`
- `20261008183346` — `remove_zynth_trade_simulation_mode`
- `20261008183356` — `enforce_live_zynth_trade_upsert`
- `20261011074632` — `remove_profit_lock_policy`
- `20261011075733` — `purge_profit_lock_policy_v2`
- `20261011075816` — `purge_profit_lock_policy_v3`
- `20261011075948` — `purge_profit_lock_policy_v4`

## Repository migration files not consumed by the unique name matches

- `20260925090000_admin_user_command_center.sql`
- `20260925100000_withdrawal_command_center.sql`
- `20260926055000_trader_operations_command_center.sql`
- `20260926060000_sync_trader_role_profile.sql`
- `20260926070000_harden_strategy_lifecycle.sql`
- `20260926073000_fix_strategy_visibility_and_assignment.sql`
- `20260926080000_strategy_deposit_auto_invest.sql`
- `20260926090000_restore_admin_deposit_controls.sql`
- `20260926093000_deep_harden_withdrawals.sql`
- `20260926190000_mt5_verification_and_evidence_purge.sql`
- `20260926201500_mt5_change_workflow.sql`
- `20260926213000_admin_trader_register_rls.sql`
- `20260926220000_trader_valuation_reporting.sql`
- `20260926233000_admin_only_trader_onboarding.sql`
- `20260927070000_multi_role_rbac.sql`
- `20260927083000_rbac_runtime_integration.sql`
- `20260927090000_fix_admin_user_financial_records.sql`
- `20260927134000_dedupe_my_roles.sql`
- `20260927143000_normalize_admin_authorization.sql`
- `20260927190000_zynth_push_notifications.sql`
- `20260928083000_route_push_worker_to_vercel.sql`
- `20260928210000_transaction_fee_controls.sql`
- `20260929060000_repair_broadcast_delivery_contract.sql`
- `20260929074500_align_broadcast_audiences_with_multi_role.sql`
- `20260930074000_zpa_claim_guardrails_and_fk_indexes.sql`
- `20260930090000_zpa_public_identity_on_role_assignment.sql`
- `20260930091500_zpa_clean_public_acquisition_route.sql`
- `20260930092000_zpa_admin_identity_directory.sql`
- `20260930093000_fix_zpa_desk_loader.sql`
- `20260930161000_user_payment_methods_no_service_key.sql`
- `20260930173000_nowpayments_checkout_no_server_key.sql`
- `20260930174000_nowpayments_ipn_no_server_key.sql`
- `20260930210000_harden_investor_settlement_accounting.sql`
- `20261001002000_harden_nowpayments_reconciliation.sql`
- `20261001090000_transaction_control_center.sql`
- `20261002082000_restore_investment_visibility_after_role_hardening.sql`
- `20261002083000_remove_legacy_strategy_rls_dependency.sql`
- `20261002095000_repair_nowpayments_checkout_runtime_config.sql`
- `20261002101500_harden_nowpayments_reconciliation_candidates.sql`
- `20261004080000_phase_3_withdrawal_security_pin.sql`
- `20261004091000_phase_4_kyc_aml_rpc.sql`
- `20261004100000_phase_5_risk_engine.sql`
- `20261004113000_phase_5_risk_integration.sql`
- `20261004114500_phase_5_risk_hardening.sql`
- `20261004140000_phase_7_8_risk_controls_statements.sql`
- `20261004141000_phase_7_allocation_semantics_patch.sql`
- `20261004153000_phase_9_10_11_referral_compliance_reconciliation.sql`
- `20261004193000_unify_pwa_security_identity.sql`
- `20261004195000_reuse_pwa_security_session.sql`
- `20261006051500_kyc_withdrawal_and_dynamic_form_hardening.sql`
- `20261006053000_kyc_form_admin_hardening.sql`
- `20261008185000_simplify_zynth_trade_and_fix_ambiguous_id.sql`
- `20261008200000_fix_nowpayments_checkout_config.sql`
- `20261011180000_purge_profit_lock_policy.sql`

## Candidate normalized-name matches (65)

- DB `20260926070127` / `fix_settlement_notification_alias` ⇢ file `20260926096000_fix_settlement_notification_alias.sql`
- DB `20260926080937` / `20260926098000_strategy_admin_crud` ⇢ file `20260926098000_strategy_admin_crud.sql`
- DB `20260927053559` / `multi_role_trader_compatibility` ⇢ file `20260927071000_multi_role_trader_compatibility.sql`
- DB `20260927124859` / `zynth_pwa_device_credentials` ⇢ file `20260927123330_zynth_pwa_device_credentials.sql`
- DB `20260927155819` / `normalize_trader_rls_authorization` ⇢ file `20260927155819_normalize_trader_rls_authorization.sql`
- DB `20260927155834` / `harden_trader_rpc_authorization` ⇢ file `20260927155834_harden_trader_rpc_authorization.sql`
- DB `20260927155855` / `purge_redundant_mt5_user_index` ⇢ file `20260927155900_purge_redundant_mt5_user_index.sql`
- DB `20260927163602` / `20260927170000_add_trader_governance` ⇢ file `20260927170000_add_trader_governance.sql`
- DB `20260927163850` / `20260927170100_seed_trader_rules` ⇢ file `20260927170100_seed_trader_rules.sql`
- DB `20260928064824` / `mt5_encryption_key_rotation` ⇢ file `20260928073000_mt5_encryption_key_rotation.sql`
- DB `20260928070522` / `harden_zynth_push_delivery` ⇢ file `20260928080000_harden_zynth_push_delivery.sql`
- DB `20260928070809` / `restore_render_push_worker` ⇢ file `20260928081500_restore_render_push_worker.sql`
- DB `20260928174808` / `simplify_zynth_push_delivery` ⇢ file `20260928190000_simplify_zynth_push_delivery.sql`
- DB `20260928175302` / `minimal_push_delivery_bridge` ⇢ file `20260928191500_minimal_push_delivery_bridge.sql`
- DB `20260928203657` / `admin_dashboard_redemption_metric` ⇢ file `20260928220000_admin_dashboard_redemption_metric.sql`
- DB `20260928214812` / `messaging_broadcast_center` ⇢ file `20260928230000_messaging_broadcast_center.sql`
- DB `20260928214834` / `broadcast_drafts_templates` ⇢ file `20260928231000_broadcast_drafts_templates.sql`
- DB `20260928214923` / `broadcast_push_channel_guard` ⇢ file `20260928232000_broadcast_push_channel_guard.sql`
- DB `20260930072315` / `zynth_zpa_system` ⇢ file `20260930072315_zynth_zpa_system.sql`
- DB `20260930072336` / `zynth_zpa_security_hardening` ⇢ file `20260930072336_zynth_zpa_security_hardening.sql`
- DB `20260930074106` / `fix_zpa_admin_dashboard_name_sort` ⇢ file `20260930074500_fix_zpa_admin_dashboard_name_sort.sql`
- DB `20260930085803` / `zpa_withdrawal_sources` ⇢ file `20260930110000_zpa_withdrawal_sources.sql`
- DB `20260930085913` / `fix_zpa_dashboard_available_balance` ⇢ file `20260930111000_fix_zpa_dashboard_available_balance.sql`
- DB `20260930100751` / `unify_investment_payment_methods` ⇢ file `20260930130000_unify_investment_payment_methods.sql`
- DB `20260930100912` / `harden_crypto_funding_rpc_grants` ⇢ file `20260930132000_harden_crypto_funding_rpc_grants.sql`
- DB `20260930141751` / `nowpayments_dynamic_currency_catalog` ⇢ file `20260930150000_nowpayments_dynamic_currency_catalog.sql`
- DB `20260930160025` / `20260930190000_harden_nowpayments_fiat_crypto_separation` ⇢ file `20260930190000_harden_nowpayments_fiat_crypto_separation.sql`
- DB `20261001003222` / `nowpayments_usd_pricing_bridge` ⇢ file `20261001013000_nowpayments_usd_pricing_bridge.sql`
- DB `20261002045305` / `20261002050000_fix_withdrawal_source_constraint` ⇢ file `20261002050000_fix_withdrawal_source_constraint.sql`
- DB `20261002054039` / `20261002070000_email_verification_control` ⇢ file `20261002070000_email_verification_control.sql`
- DB `20261002074930` / `zpa_server_authoritative_auth_lifecycle` ⇢ file `20261002090000_zpa_server_authoritative_auth_lifecycle.sql`
- DB `20261002083048` / `harden_push_worker_server_grants` ⇢ file `20261002093000_harden_push_worker_server_grants.sql`
- DB `20261002083640` / `purge_stale_push_subscriptions_after_vapid_rotation` ⇢ file `20261002084500_purge_stale_push_subscriptions_after_vapid_rotation.sql`
- DB `20261004075605` / `phase_4_kyc_aml_foundation` ⇢ file `20261004090000_phase_4_kyc_aml_foundation.sql`
- DB `20261004075959` / `phase_4_aml_flags_foundation` ⇢ file `20261004092000_phase_4_aml_flags_foundation.sql`
- DB `20261004083911` / `phase_5_withdrawal_risk_gate` ⇢ file `20261004115500_phase_5_withdrawal_risk_gate.sql`
- DB `20261004090408` / `phase_6_strategy_intelligence` ⇢ file `20261004130000_phase_6_strategy_intelligence.sql`
- DB `20261004102958` / `phase_12_18_security_statement_integrity_hardening` ⇢ file `20261004170000_phase_12_18_security_statement_integrity_hardening.sql`
- DB `20261004103111` / `phase_12_device_revocation_control` ⇢ file `20261004170500_phase_12_device_revocation_control.sql`
- DB `20261004122448` / `phase_18_simple_statement_and_session_hardening` ⇢ file `20261004180000_phase_18_simple_statement_and_session_hardening.sql`
- DB `20261004180746` / `security_digest_search_path_fix` ⇢ file `20261004201000_security_digest_search_path_fix.sql`
- DB `20261006024221` / `withdrawal_pin_security_definer_hardening` ⇢ file `20261006024127_withdrawal_pin_security_definer_hardening.sql`
- DB `20261006025022` / `withdrawal_pin_status_existence_fix` ⇢ file `20261006032000_withdrawal_pin_status_existence_fix.sql`
- DB `20261006031131` / `20261006090000_kyc_withdrawal_gate_and_form_builder` ⇢ file `20261006090000_kyc_withdrawal_gate_and_form_builder.sql`
- DB `20261006033157` / `20261006050000_kyc_compliance_queue_and_withdrawal_gate` ⇢ file `20261006050000_kyc_compliance_queue_and_withdrawal_gate.sql`
- DB `20261006034842` / `kyc_form_core_storage_whitelist_hardening` ⇢ file `20261006034842_kyc_form_core_storage_whitelist_hardening.sql`
- DB `20261006035716` / `deep_harden_kyc_admin_queue_filters` ⇢ file `20261006050000_deep_harden_kyc_admin_queue_filters.sql`
- DB `20261006040151` / `add_kyc_elevated_queue_metric` ⇢ file `20261006050100_add_kyc_elevated_queue_metric.sql`
- DB `20261008092551` / `zynth_trade_engine` ⇢ file `20261008090000_zynth_trade_engine.sql`
- DB `20261011063140` / `vault_available_balance_redemption_first` ⇢ file `20261011120000_vault_available_balance_redemption_first.sql`
- DB `20261011071934` / `redemption_immediate_admin_approval` ⇢ file `20261011150000_redemption_immediate_admin_approval.sql`
- DB `20261011085245` / `fix_admin_notification_role_fanout` ⇢ file `20261011090000_fix_admin_notification_role_fanout.sql`
- DB `20261011092810` / `audit_referral_zpa_earnings_safety` ⇢ file `20261011120000_audit_referral_zpa_earnings_safety.sql`
- DB `20261011093002` / `fix_zpa_redemption_qualification_window` ⇢ file `20261011123000_fix_zpa_redemption_qualification_window.sql`
- DB `20261011094048` / `fix_zpa_claim_cross_user_role_check` ⇢ file `20261011100000_fix_zpa_claim_cross_user_role_check.sql`
- DB `20261012080141` / `zynth_human_check_registration` ⇢ file `20261012120000_zynth_human_check_registration.sql`
- DB `20261012080442` / `purge_legacy_email_verification` ⇢ file `20261012130000_purge_legacy_email_verification.sql`
- DB `20261012082656` / `fix_admin_registration_security_settings_reader` ⇢ file `20261012140000_fix_admin_registration_security_settings_reader.sql`
- DB `20261122222540` / `protect_primary_admin_identity` ⇢ file `202611220001_protect_primary_admin_identity.sql`
- DB `20261122222829` / `restrict_protected_admin_lookup_to_service_role` ⇢ file `202611220002_restrict_protected_admin_lookup_to_service_role.sql`
- DB `20261130184154` / `lead_zpa_management` ⇢ file `20261130010000_lead_zpa_management.sql`
- DB `20261130184354` / `lead_zpa_assignment_actor_index` ⇢ file `20261130020000_lead_zpa_assignment_actor_index.sql`
- DB `20261130191446` / `lead_zpa_dual_role_visibility` ⇢ file `20261130203000_lead_zpa_dual_role_visibility.sql`
- DB `20261201011551` / `zpa_full_integrity_audit_fixes` ⇢ file `20261201013000_zpa_full_integrity_audit_fixes.sql`
- DB `20261213161956` / `zynth_biocore_private_schema` ⇢ file `20261213161956_zynth_biocore_private_schema.sql`

These are candidate associations only. Before any history repair, compare each SQL file's statements and resulting object definitions with the live catalog. Where source SQL is missing, recover it from version control, CI artifacts, developer backups, or Supabase migration history backups; do not synthesize a historical migration and pretend it is original.

## Required reconciliation procedure

1. Freeze migration deployment to production; do not run `supabase db push`, reset, bulk replay, or blind `migration repair`.
2. Export the complete production schema (DDL only) and record checksums for tables, columns, constraints, indexes, triggers, policies, functions, grants, extensions, and storage/auth configuration.
3. Obtain authoritative SQL for all production-only migration records and identify the original commit or deployment artifact where possible.
4. Build a reviewed mapping: production version/name ⇢ exact source file or recovered SQL ⇢ objects/privileges changed ⇢ present-day live-state evidence ⇢ confidence/owner.
5. For every unmatched repository file, determine whether it was never applied, applied under a different recorded name/version, superseded, or manually applied. Do not infer from filename alone.
6. Reconstruct a clean disposable database using the candidate canonical history and compare its schema to production. Resolve differences by reviewed forward migrations only.
7. Only after zero unexplained schema differences, prepare a narrowly scoped migration-history repair plan with before/after exports and rollback procedure. A repair updates history metadata; it does not apply schema SQL.
8. Require peer review and a tested backup/restore path before any production metadata repair.

## Staging provisioning blocker

A separate `zynth-staging` project was requested and the current project quote was **$0/month**, but Supabase rejected creation because the organization is at its limit of **two active free projects** (ZYNTH and hrm-production).

The alternative Supabase development branch quote is **$0.01344/hour**. It was not created because this is a non-zero recurring cost and the earlier approval covered the $0/month project option, not this hourly charge. Neither production nor HRM was paused.

To proceed with isolated database execution, the organization must either upgrade its Supabase plan to permit another project or explicitly approve the hourly development-branch cost. Do not use the live ZYNTH project as a test database.

## Staging financial workflow test plan

Use synthetic users and fake provider callbacks only. Never import production user rows, balances, KYC documents, beneficiary data, provider secrets, or real payment credentials.

| Area | Scenarios | Required invariants |
|---|---|---|
| Deposits | manual/provider/crypto initiation; min/max; disabled; repeated callback; duplicate reference; partial/underpaid/failed/expired payment | one credit at most; exact amount/currency; transaction and wallet ledger reconcile |
| Withdrawals | wallet/profit/ZPA/combined source; PIN; KYC/risk gates; insufficient balance; cancel/reject/approve | reserved amounts cannot be double-spent; cancellation restores exactly once; fees and ledger balance |
| Wallet | concurrent credit/debit; invalid amount; duplicate idempotency key; restricted user | no negative spendable balance; serialized mutations; complete audit trail |
| Crypto reconciliation | valid/invalid secret; order/payment/currency mismatch; webhook replay; delayed/out-of-order status | unauthenticated callback rejected; idempotent terminal state; no over-credit |
| Redemptions | partial/full; pending duplicate; strategy reserve; fees; cancellation/approval/release | units, principal, NAV, fee and net proceeds reconcile |
| Settlements | valid/invalid report; duplicate date; concurrent settlement; reversal; withdrawn profit | NAV and investor allocation reconcile; no double settlement; reversal blocked when unsafe |
| Trading | generated run/report; source validation; admin approval; settlement bridge | only eligible verified runs settle; one settlement per report/date |
| Authorization | cross-user RPC attempts; non-admin admin RPC; suspended/restricted accounts; RLS | every denial leaves balances and records unchanged |
| Recovery | transaction rollback; timeout; duplicate requests; interrupted callback | atomic state; retry-safe behavior; no orphaned pending fee/ledger rows |

### Test execution gates

- Run against a dedicated staging database with schema identical to production, not against production.
- Use separate staging Auth users for investor, trader, admin and unauthorized actor.
- Seed only deterministic synthetic fixtures; reset only the disposable staging database.
- Assert before/after wallet balances, transaction rows, withdrawal allocations, investment units, NAV, settlements and audit records.
- Exercise concurrent requests and replayed webhook deliveries.
- Require zero unexplained ledger deltas and zero unauthorized state changes.
- Keep provider network calls stubbed; no real disbursement, deposit, or settlement.
- Publish test logs and a signed result artifact before production rollout.

## Sensitive database review flags

The production inventory contains financial `SECURITY DEFINER` functions. In particular, the observed `credit_deposit` definition performs a balance credit without an in-function `auth.uid()` comparison; its effective safety therefore depends on its execute grants and trusted invocation path. This requires immediate grant/caller review, but no privilege change was made without the complete caller and webhook architecture. Also review all callback functions, withdrawal functions, settlement functions, and every SECURITY DEFINER function's fixed `search_path`.

## BioCore release status

BioCore remains hard-disabled and its private schema remains empty. No biometric enrolment, matching, liveness processing, or biometric financial authorization was enabled. A forced-enrolment change is intentionally excluded until independent presentation-attack testing, model/weights licensing, demographic evaluation, privacy impact review, consent/withdrawal/deletion flows, and a verified non-biometric recovery route have passed.
