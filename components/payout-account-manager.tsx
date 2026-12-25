"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Clock3, Edit2, Plus, ShieldCheck, Trash2, X } from "lucide-react";

type Beneficiary = {
  id: string; bank_name: string; account_number: string; account_name: string;
  is_default: boolean; is_verified: boolean; security_locked_until?: string | null;
};
type Props = {
  accounts: Beneficiary[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAccountsChange: (accounts: Beneficiary[]) => void;
  pinConfigured: boolean | null;
};
type Mode = "add" | "edit" | "delete";

export default function PayoutAccountManager({ accounts, selectedId, onSelect, onAccountsChange, pinConfigured }: Props) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [target, setTarget] = useState<Beneficiary | null>(null);
  const [bank, setBank] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const open = (next: Mode, account?: Beneficiary) => {
    setMode(next); setTarget(account || null);
    setBank(account?.bank_name || ""); setNumber(account?.account_number || "");
    setName(account?.account_name || ""); setPin(""); setError(""); setMessage("");
  };
  const close = () => { setMode(null); setTarget(null); setPin(""); setError(""); };
  const submit = async () => {
    if (!/^\d{6}$/.test(pin)) { setError("Enter your 6-digit withdrawal PIN."); return; }
    if (mode !== "delete" && (!bank.trim() || !/^\d{10}$/.test(number) || !name.trim())) {
      setError("Enter a bank name, valid 10-digit account number and account name."); return;
    }
    setBusy(true); setError("");
    try {
      const method = mode === "add" ? "POST" : mode === "edit" ? "PATCH" : "DELETE";
      const body = mode === "delete"
        ? { beneficiaryId: target?.id, pin }
        : { beneficiaryId: target?.id, bankName: bank.trim(), accountNumber: number, accountName: name.trim(), pin };
      const response = await fetch("/api/withdrawals/beneficiaries", {
        method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || result.ok === false) {
        const codes: Record<string, string> = {
          PIN_NOT_SET: "Set your withdrawal PIN in Security Center before managing payout accounts.",
          INVALID_PIN: "That withdrawal PIN is incorrect.",
          PIN_LOCKED: "PIN verification is temporarily locked. Try again after the security cooldown.",
          BENEFICIARY_HAS_PENDING_WITHDRAWAL: "This account is attached to an active withdrawal and cannot be changed or removed yet.",
          BENEFICIARY_NOT_FOUND: "This payout account is no longer available. Refresh and try again.",
          BENEFICIARY_ALREADY_EXISTS: "That bank account is already saved.",
        };
        throw new Error(codes[result.code] || result.error || "Unable to update payout account.");
      }
      const refreshed = await fetch("/api/withdrawals/beneficiaries", { cache: "no-store" }).then(r => r.json());
      const next: Beneficiary[] = refreshed.beneficiaries || [];
      onAccountsChange(next);
      if (mode === "delete") {
        const fallback = next.find(a => a.is_default)?.id || next[0]?.id || "";
        if (selectedId === target?.id) onSelect(fallback);
        setMessage("Payout account removed.");
      } else {
        const updatedId = result.beneficiary?.id || result.beneficiary_id || target?.id || next[0]?.id || "";
        onSelect(updatedId);
        setMessage(mode === "add" ? "Payout account added. The 24-hour security cooling period applies." : "Payout account updated. The 24-hour security cooling period has restarted.");
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update payout account.");
    } finally { setBusy(false); }
  };

  return (
    <section className="payout-manager">
      <div className="payout-manager-heading">
        <div><span className="muted">PAYOUT ACCOUNT</span><b>Manage your bank accounts</b><small>PIN verification is required for every account change.</small></div>
        <button type="button" className="payout-add-button" onClick={() => open("add")} disabled={pinConfigured !== true}><Plus size={15}/> Add account</button>
      </div>
      {accounts.length === 0 ? <p className="empty-account">No payout accounts saved yet. Add an account to receive withdrawals.</p> :
        <div className="payout-account-list">
          {accounts.map(account => {
            const cooling = account.security_locked_until ? new Date(account.security_locked_until).getTime() > Date.now() : false;
            return <div key={account.id} className={selectedId === account.id ? "payout-account-card selected" : "payout-account-card"}>
              <button type="button" className="payout-account-select" onClick={() => onSelect(account.id)}>
                <span className="payout-account-radio">{selectedId === account.id ? <Check size={12}/> : null}</span>
                <span className="payout-account-info"><b>{account.bank_name} {account.is_default && <em>Default</em>}</b><strong>{account.account_name}</strong><small>•••• •••• {account.account_number.slice(-4)}</small>
                  {cooling && <small className="payout-cooling"><Clock3 size={12}/> Security cooling period active</small>}
                </span>
              </button>
              <div className="payout-account-actions">
                <button type="button" aria-label="Edit payout account" onClick={() => open("edit", account)} disabled={pinConfigured !== true}><Edit2 size={14}/> Edit</button>
                <button type="button" className="danger" aria-label="Delete payout account" onClick={() => open("delete", account)} disabled={pinConfigured !== true}><Trash2 size={14}/> Remove</button>
              </div>
            </div>;
          })}
        </div>}
      <div className="payout-security-hint"><ShieldCheck size={15}/><span>New or changed bank details are protected by a 24-hour cooling period. Existing withdrawal requests keep their original payout details.</span></div>
      {pinConfigured === false && <div className="payout-pin-required">Set your withdrawal PIN before adding, changing or removing payout accounts. <Link href="/dashboard/security/withdrawal-pin">Set withdrawal PIN</Link></div>}
      {pinConfigured === null && <p className="payout-pin-checking">Checking withdrawal PIN status…</p>}
      {message && <p className="payout-inline-success">{message}</p>}
      {mode && <div className="payout-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !busy) close(); }}>
        <div className="payout-modal" role="dialog" aria-modal="true" aria-labelledby="payout-modal-title">
          <div className="payout-modal-head"><div><span className="muted">SECURE PAYOUT MANAGEMENT</span><h3 id="payout-modal-title">{mode === "add" ? "Add payout account" : mode === "edit" ? "Update payout account" : "Remove payout account"}</h3></div><button type="button" onClick={close} disabled={busy} aria-label="Close"><X size={18}/></button></div>
          {mode === "delete" ? <div className="payout-delete-copy"><p>Remove <b>{target?.bank_name}</b> account ending in <b>{target?.account_number.slice(-4)}</b>?</p><small>This removes it from your active payout list. Existing withdrawal records remain intact.</small></div> :
            <div className="payout-form-fields">
              <label>Bank name<input value={bank} onChange={e => setBank(e.target.value)} placeholder="e.g. Access Bank" autoComplete="off"/></label>
              <label>Account number<input inputMode="numeric" maxLength={10} value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, "").slice(0,10))} placeholder="10-digit account number" autoComplete="off"/></label>
              <label>Account name<input value={name} onChange={e => setName(e.target.value)} placeholder="Account holder name" autoComplete="name"/></label>
              {mode === "edit" && <small className="payout-cooling-note">Changing beneficiary details restarts the 24-hour cooling period.</small>}
            </div>}
          <label className="payout-pin-label">Confirm with withdrawal PIN<input type="password" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0,6))} placeholder="6-digit PIN"/></label>
          {error && <p className="payout-error">{error}</p>}
          <div className="payout-modal-actions"><button type="button" className="payout-cancel-button" onClick={close} disabled={busy}>Cancel</button><button type="button" className={mode === "delete" ? "payout-confirm-button danger" : "payout-confirm-button"} onClick={submit} disabled={busy}>{busy ? "Verifying…" : mode === "add" ? "Add account securely" : mode === "edit" ? "Save changes" : "Confirm removal"}</button></div>
        </div>
      </div>}
    </section>
  );
}
