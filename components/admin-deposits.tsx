"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock3, Copy, XCircle, RefreshCw, Search, ArrowDownLeft, Wallet, TrendingUp, ShieldCheck, ChevronDown, ExternalLink } from "lucide-react";

type Deposit = {
  id: string;
  amount: number | string;
  status?: string | null;
  full_name?: string | null;
  email?: string | null;
  user_id?: string | null;
  created_at?: string | null;
  payment_reference?: string | null;
  reference?: string | null;
  strategy_name?: string | null;
  investment_intent?: boolean | null;
  user_note?: string | null;
  admin_note?: string | null;
};

const formatMoney = (value: number | string | null | undefined) => {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "₦0.00";
  const [whole, fraction] = Math.abs(amount).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${amount < 0 ? "-" : ""}₦${grouped}.${fraction}`;
};

const formatDate = (value?: string | null) => {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()} · ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
};

const statusLabel = (status?: string | null) => {
  const value = String(status || "unknown").toLowerCase().replaceAll("_", " ");
  if (value === "confirmed") return "Confirmed";
  if (value === "pending") return "Pending";
  if (value === "cancelled" || value === "canceled") return "Cancelled";
  if (value === "rejected") return "Rejected";
  if (value === "void") return "Void";
  return value.charAt(0).toUpperCase() + value.slice(1);
};

export default function AdminDeposits({ initialData }: { initialData: any }) {
  const [rows, setRows] = useState<Deposit[]>(Array.isArray(initialData?.recent_deposits) ? initialData.recent_deposits : []);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [refreshing, setRefreshing] = useState(false);

  const pending = rows.filter((row) => String(row.status).toLowerCase() === "pending");
  const confirmed = rows.filter((row) => String(row.status).toLowerCase() === "confirmed");
  const totalPending = pending.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const filteredRows = useMemo(() => rows.filter((row) => {
    const status = String(row.status || "unknown").toLowerCase();
    const matchesFilter = filter === "all" || status === filter;
    const needle = query.trim().toLowerCase();
    const matchesQuery = !needle || [row.full_name, row.email, row.user_id, row.payment_reference, row.reference, row.strategy_name, row.user_note].some((part) => String(part || "").toLowerCase().includes(needle));
    return matchesFilter && matchesQuery;
  }), [rows, filter, query]);

  async function refresh() {
    setRefreshing(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/dashboard", { cache: "no-store" });
      if (!response.ok) throw new Error("Refresh is unavailable. Reload the page to fetch the latest queue.");
      const payload = await response.json();
      const nextRows = payload?.recent_deposits ?? payload?.data?.recent_deposits;
      if (!Array.isArray(nextRows)) throw new Error("The server did not return a deposit queue.");
      setRows(nextRows);
      setNotice({ type: "success", text: "Deposit queue refreshed." });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Unable to refresh the queue." });
    } finally {
      setRefreshing(false);
    }
  }

  async function copyReference(value?: string | null) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setNotice({ type: "success", text: "Payment reference copied." });
    } catch {
      setNotice({ type: "error", text: "Clipboard access is unavailable on this device." });
    }
  }

  async function process(id: string, approved: boolean) {
    const note = approved ? null : window.prompt("Reason for rejecting this payment:") || "Payment could not be verified";
    if (!approved && !note.trim()) return;
    setBusy(id);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/deposits/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositId: id, approved, note }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ type: "error", text: result.error ? `${result.error}${result.code ? ` (${result.code})` : ""}` : "Unable to process payment." });
        return;
      }
      setRows((current) => current.map((row) => row.id === id ? { ...row, status: approved ? "confirmed" : "rejected", admin_note: note } : row));
      setNotice({ type: "success", text: approved ? "Payment confirmed. The existing funding workflow has been completed." : "Payment request rejected." });
    } catch {
      setNotice({ type: "error", text: "Unable to connect. No local payment state was changed." });
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="admin-main deposits-page">
      <header className="admin-topbar deposits-topbar">
        <div>
          <div className="eyebrow-row"><span className="eyebrow">ZYNTH / ADMIN</span><span className="live-dot"><i /> CONTROL ONLINE</span></div>
          <h1>Deposits</h1>
          <p>Review incoming funding requests and verify each payment before account activation.</p>
        </div>
        <button className="ghost admin-refresh" onClick={refresh} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? "deposits-spin" : ""} /> {refreshing ? "Refreshing…" : "Refresh queue"}
        </button>
      </header>

      <section className="deposits-intro">
        <div className="deposits-intro-icon"><ShieldCheck size={22} /></div>
        <div><strong>Payment control</strong><p>Only confirmed payments change account state. Strategy-linked requests activate an investment directly; ordinary deposits credit available cash.</p></div>
        <span className="deposits-secure-label">ADMIN VERIFIED</span>
      </section>

      {notice && <div className={`deposits-notice ${notice.type}`} role="status">{notice.text}</div>}

      <section className="deposits-metrics" aria-label="Deposit summary">
        <article className="deposits-metric pending">
          <span className="deposits-metric-icon"><Clock3 size={17} /></span><small>Pending requests</small><strong>{pending.length.toLocaleString("en-US")}</strong><span>Awaiting administrator review</span>
        </article>
        <article className="deposits-metric">
          <span className="deposits-metric-icon"><Wallet size={17} /></span><small>Pending value</small><strong>{formatMoney(totalPending)}</strong><span>Unconfirmed funding amount</span>
        </article>
        <article className="deposits-metric">
          <span className="deposits-metric-icon"><CheckCircle2 size={17} /></span><small>Confirmed records</small><strong>{confirmed.length.toLocaleString("en-US")}</strong><span>In the loaded history</span>
        </article>
        <article className="deposits-metric">
          <span className="deposits-metric-icon"><TrendingUp size={17} /></span><small>Loaded records</small><strong>{rows.length.toLocaleString("en-US")}</strong><span>Recent payment activity</span>
        </article>
      </section>

      <section className="admin-card deposits-queue-card">
        <div className="deposits-queue-heading">
          <div><span className="muted">MANUAL FUNDING</span><h2>Payment queue</h2><p>Search, inspect and action incoming payment requests.</p></div>
          <span className="deposits-pending-pill"><i /> {pending.length} pending</span>
        </div>
        <div className="deposits-toolbar">
          <label className="deposits-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, payment ref, strategy…" /></label>
          <label className="deposits-filter"><span className="sr-only">Filter by payment status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option><option value="rejected">Rejected</option><option value="void">Void</option></select><ChevronDown size={14} /></label>
          <span className="deposits-result-count">{filteredRows.length} of {rows.length} records</span>
        </div>

        <div className="deposits-list">
          {filteredRows.map((row) => {
            const status = String(row.status || "unknown").toLowerCase();
            const isPending = status === "pending";
            const person = row.full_name || row.email || row.user_id || "Unknown account";
            const paymentRef = row.payment_reference || row.reference;
            return (
              <article className="deposit-item" key={row.id}>
                <div className="deposit-item-main">
                  <div className={`deposit-avatar ${isPending ? "is-pending" : ""}`}>{isPending ? <Clock3 size={17} /> : <ArrowDownLeft size={17} />}</div>
                  <div className="deposit-item-details">
                    <div className="deposit-person-line"><strong>{person}</strong><span className={`deposit-status ${status.replace(/[^a-z-]/g, "")}`}>{statusLabel(status)}</span></div>
                    <div className="deposit-amount">{formatMoney(row.amount)}</div>
                    <div className="deposit-meta">{formatDate(row.created_at)}</div>
                    <div className="deposit-reference"><span>Payment ref</span><code>{paymentRef || "Not provided"}</code>{paymentRef && <button type="button" onClick={() => copyReference(paymentRef)} aria-label="Copy payment reference"><Copy size={13} /></button>}</div>
                    {row.strategy_name && <div className="deposit-context"><span>Strategy</span><b>{row.strategy_name}</b></div>}
                    {row.investment_intent && <div className="deposit-context investment"><span>Investment funding</span><b>Activates on confirmation</b></div>}
                    {row.user_note && <div className="deposit-note"><span>Customer note</span><p>{row.user_note}</p></div>}
                    {row.admin_note && <div className="deposit-note admin"><span>Admin note</span><p>{row.admin_note}</p></div>}
                  </div>
                </div>
                <div className="deposit-item-actions">
                  {isPending ? <>
                    <button className="approve" disabled={busy === row.id} onClick={() => process(row.id, true)}><CheckCircle2 size={14} />{busy === row.id ? "Processing…" : "Confirm payment"}</button>
                    <button className="reject" disabled={busy === row.id} onClick={() => process(row.id, false)}><XCircle size={14} />Reject</button>
                  </> : <span className="deposit-locked"><ShieldCheck size={13} /> No action required</span>}
                </div>
              </article>
            );
          })}
          {!filteredRows.length && <div className="deposits-empty"><div><Search size={21} /></div><strong>{rows.length ? "No matching payments" : "No payment requests yet"}</strong><p>{rows.length ? "Try another search term or status filter." : "New incoming payment requests will appear here."}</p></div>}
        </div>
        <div className="deposits-footer"><ShieldCheck size={14} /><span>Every confirmation is processed by the existing secured admin payment workflow.</span><a href="/admin">Admin overview <ExternalLink size={12} /></a></div>
      </section>
    </main>
  );
}
