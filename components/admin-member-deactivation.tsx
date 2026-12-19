"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle, CheckCircle2, Clock3, RefreshCw, Search, ShieldCheck,
  UserRound, XCircle, CalendarClock, Users, Ban
} from "lucide-react";

type Item = {
  user_id: string;
  registered_at: string;
  notice_at: string;
  deactivate_at: string;
  status: string;
  skip_reason?: string | null;
  user?: { id: string; email?: string | null; full_name?: string | null; account_status?: string } | null;
};

const date = (value: string) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : parsed.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
};

const statusLabel = (status: string) => ({
  pending: "Awaiting notice",
  notice: "Notice period",
  deactivated: "Deactivated",
  cancelled: "Cancelled",
  skipped: "Excluded",
}[status] || status.replaceAll("_", " "));

function StatusPill({ status }: { status: string }) {
  return <span className={`deactivation-status deactivation-status--${status}`}>
    <i />{statusLabel(status)}
  </span>;
}

function MemberIdentity({ item }: { item: Item }) {
  return <div className="deactivation-member">
    <span className="deactivation-avatar"><UserRound size={16} /></span>
    <span className="deactivation-member-copy">
      <b>{item.user?.full_name || "Unnamed member"}</b>
      <small>{item.user?.email || item.user_id}</small>
    </span>
  </div>;
}

export default function AdminMemberDeactivation() {
  const [items, setItems] = useState<Item[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/member-deactivation", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load the deactivation schedule.");
      setItems(payload.items || []);
      setCounts(payload.counts || {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load the deactivation schedule.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function cancel(item: Item) {
    const reason = window.prompt("Why should this scheduled deactivation be cancelled? (Minimum 5 characters)");
    if (!reason || reason.trim().length < 5) return;
    setBusy(item.user_id);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/admin/member-deactivation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel", userId: item.user_id, reason: reason.trim() })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Cancellation failed.");
      setNotice("Scheduled deactivation cancelled. The member's account remains active.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Cancellation failed.");
    } finally {
      setBusy("");
    }
  }

  const active = useMemo(() => items.filter(item => ["pending", "notice"].includes(item.status)), [items]);
  const history = useMemo(() => items.filter(item => !["pending", "notice"].includes(item.status)), [items]);
  const matches = (item: Item) => {
    const value = query.trim().toLowerCase();
    return !value || [item.user?.full_name, item.user?.email, item.user_id]
      .some(part => String(part || "").toLowerCase().includes(value));
  };
  const visibleActive = active.filter(matches);
  const visibleHistory = history.filter(matches);

  return <section className="admin-section deactivation-dashboard">
    <div className="deactivation-hero">
      <div className="deactivation-hero-copy">
        <span className="deactivation-eyebrow"><ShieldCheck size={13} /> ACCOUNT LIFECYCLE CONTROL</span>
        <h2>Automatic deactivation</h2>
        <p>Review inactive member accounts, manage the five-day notice window, and keep a clear audit trail.</p>
      </div>
      <button className="deactivation-refresh" onClick={() => void load()} disabled={loading}>
        <RefreshCw size={15} className={loading ? "deactivation-spin" : ""} />
        {loading ? "Refreshing" : "Refresh"}
      </button>
    </div>

    <div className="deactivation-policy">
      <span className="deactivation-policy-icon"><CalendarClock size={18} /></span>
      <div><b>14-day conversion window <span>＋</span> 5-day notice</b>
        <p>New members are reviewed after 14 days. If still eligible, a five-day notice begins before the account is deactivated.</p>
      </div>
      <span className="deactivation-policy-safe"><ShieldCheck size={14} /> Data is retained</span>
    </div>

    <div className="deactivation-metrics">
      <article className="deactivation-metric">
        <span className="deactivation-metric-icon metric-pending"><Users size={17} /></span>
        <small>Awaiting notice</small>
        <strong>{Number(counts.pending || 0).toLocaleString("en-NG")}</strong>
        <span>Within conversion window</span>
      </article>
      <article className="deactivation-metric">
        <span className="deactivation-metric-icon metric-notice"><Clock3 size={17} /></span>
        <small>Notice period</small>
        <strong>{Number(counts.notice || 0).toLocaleString("en-NG")}</strong>
        <span>Admin cancellation available</span>
      </article>
      <article className="deactivation-metric">
        <span className="deactivation-metric-icon metric-done"><CheckCircle2 size={17} /></span>
        <small>Deactivated</small>
        <strong>{Number(counts.deactivated || 0).toLocaleString("en-NG")}</strong>
        <span>Accounts retained, access disabled</span>
      </article>
      <article className="deactivation-metric">
        <span className="deactivation-metric-icon metric-cancelled"><Ban size={17} /></span>
        <small>Cancelled / excluded</small>
        <strong>{(Number(counts.cancelled || 0) + Number(counts.skipped || 0)).toLocaleString("en-NG")}</strong>
        <span>Protected from automation</span>
      </article>
    </div>

    {notice && <div className="deactivation-feedback deactivation-feedback--success" role="status"><CheckCircle2 size={16} />{notice}</div>}
    {error && <div className="deactivation-feedback deactivation-feedback--error" role="alert"><AlertCircle size={16} />{error}</div>}

    <section className="deactivation-panel">
      <div className="deactivation-panel-head">
        <div><span className="deactivation-section-label">ACTION REQUIRED</span><h3>Scheduled members</h3>
          <p>Only members in the notice period can be cancelled from this dashboard.</p></div>
        <span className="deactivation-count">{active.length} active {active.length === 1 ? "schedule" : "schedules"}</span>
      </div>
      <div className="deactivation-toolbar">
        <label className="deactivation-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search member, email or ID" /></label>
        <span>{visibleActive.length} of {active.length} shown</span>
      </div>
      <div className="deactivation-table-wrap">
        <div className="deactivation-table deactivation-table--active">
          <div className="deactivation-table-head"><span>MEMBER</span><span>REGISTERED</span><span>SCHEDULE</span><span>STATUS</span><span>ACTION</span></div>
          {visibleActive.map(item => <div className="deactivation-table-row" key={item.user_id}>
            <MemberIdentity item={item} />
            <span className="deactivation-date">{date(item.registered_at)}</span>
            <span className="deactivation-schedule"><small>Notice begins</small><b>{date(item.notice_at)}</b><small>Deactivation date</small><b>{date(item.deactivate_at)}</b></span>
            <span><StatusPill status={item.status} /></span>
            <span className="deactivation-action-cell">
              {item.status === "notice" ? <button className="deactivation-cancel" disabled={busy === item.user_id} onClick={() => void cancel(item)}>
                <XCircle size={14} />{busy === item.user_id ? "Cancelling…" : "Cancel notice"}
              </button> : <span className="deactivation-action-muted">No action needed</span>}
            </span>
          </div>)}
        </div>
        {!loading && !visibleActive.length && <div className="deactivation-empty"><ShieldCheck size={25} /><b>{query ? "No matching members" : "All clear"}</b><p>{query ? "Try another name, email or member ID." : "There are no members currently scheduled for deactivation."}</p></div>}
        {loading && <div className="deactivation-empty"><RefreshCw size={20} className="deactivation-spin" /><p>Loading member schedules…</p></div>}
      </div>
    </section>

    <section className="deactivation-panel deactivation-history-panel">
      <div className="deactivation-panel-head">
        <div><span className="deactivation-section-label">AUDIT TRAIL</span><h3>Recent history</h3>
          <p>Completed, cancelled and excluded schedules remain available for review.</p></div>
        <span className="deactivation-count">{history.length} records</span>
      </div>
      <div className="deactivation-history-list">
        {visibleHistory.map(item => <div className="deactivation-history-row" key={item.user_id}>
          <MemberIdentity item={item} />
          <span className="deactivation-history-date"><small>Last scheduled date</small><b>{date(item.deactivate_at)}</b></span>
          <StatusPill status={item.status} />
          <span className="deactivation-history-reason">{item.skip_reason ? item.skip_reason.replaceAll("_", " ") : item.status === "cancelled" ? "Cancelled by an administrator" : "—"}</span>
        </div>)}
        {!loading && !visibleHistory.length && <div className="deactivation-history-empty">{query ? "No history matches this search." : "No completed or cancelled schedules yet."}</div>}
      </div>
    </section>
  </section>;
}
