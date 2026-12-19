"use client";

import { useEffect, useState } from "react";
import { Clock3, RefreshCw, ShieldCheck, UserRound, XCircle } from "lucide-react";

type Item = {
  user_id: string; registered_at: string; notice_at: string; deactivate_at: string;
  status: string; skip_reason?: string | null;
  user?: { id: string; email?: string | null; full_name?: string | null; account_status?: string } | null;
};

const date = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export default function AdminMemberDeactivation() {
  const [items, setItems] = useState<Item[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/member-deactivation", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load deactivation schedule.");
      setItems(payload.items || []); setCounts(payload.counts || {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load deactivation schedule.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function cancel(item: Item) {
    const reason = window.prompt("Why should this scheduled deactivation be cancelled? (Minimum 5 characters)");
    if (!reason || reason.trim().length < 5) return;
    setBusy(item.user_id); setNotice(""); setError("");
    try {
      const response = await fetch("/api/admin/member-deactivation", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel", userId: item.user_id, reason: reason.trim() })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Cancellation failed.");
      setNotice("Scheduled deactivation cancelled. The member's account remains active.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Cancellation failed.");
    } finally { setBusy(""); }
  }

  const active = items.filter(item => ["pending", "notice"].includes(item.status));
  return <section className="admin-section">
    <section className="admin-card">
      <div className="admin-card-head">
        <div><span className="muted">ACCOUNT LIFECYCLE</span><h2>Automatic member deactivation</h2>
          <p>Members who have not qualified as investors receive a five-day notice before automatic deactivation. No account or referral data is deleted.</p></div>
        <button className="ghost admin-refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Refresh</button>
      </div>
      <div className="admin-kpis">
        {[
          ["Awaiting notice", counts.pending || 0],
          ["Five-day notice", counts.notice || 0],
          ["Deactivated", counts.deactivated || 0],
          ["Cancelled", counts.cancelled || 0]
        ].map(([label, value]) => <div key={String(label)}><small>{label}</small><b>{Number(value).toLocaleString("en-NG")}</b></div>)}
      </div>
      {notice && <div className="admin-notice">{notice}</div>}
      {error && <div className="investor-directory-error" role="alert">{error}</div>}
      <div className="admin-table">
        <div className="admin-row"><b>Member</b><b>Registered</b><b>Notice / Deactivation</b><b>Status</b><b>Action</b></div>
        {active.map(item => <div className="admin-row" key={item.user_id}>
          <div className="admin-person"><span className="avatar"><UserRound size={15}/></span><span><b>{item.user?.full_name || "Unnamed member"}</b><small>{item.user?.email || item.user_id}</small></span></div>
          <span>{date(item.registered_at)}</span>
          <span><small>Notice: {date(item.notice_at)}</small><small>Deactivation: {date(item.deactivate_at)}</small></span>
          <strong>{item.status === "notice" ? "5-day notice" : "Awaiting notice"}</strong>
          <button className="reject" disabled={busy === item.user_id} onClick={() => void cancel(item)}><XCircle size={13}/>{busy === item.user_id ? "Cancelling…" : "Cancel"}</button>
        </div>)}
        {!active.length && !loading && <div className="admin-empty"><ShieldCheck size={22}/><p>No members are currently scheduled for deactivation.</p></div>}
        {loading && <div className="admin-empty"><Clock3 size={20}/>Loading schedule…</div>}
      </div>
      <div className="admin-card-head" style={{ marginTop: 24 }}><div><span className="muted">RECENT HISTORY</span><p>Completed, cancelled and skipped schedules remain visible for audit.</p></div></div>
      <div className="admin-table">
        {items.filter(item => !["pending", "notice"].includes(item.status)).map(item => <div className="admin-row" key={item.user_id}>
          <div className="admin-person"><span className="avatar"><UserRound size={15}/></span><span><b>{item.user?.full_name || "Unnamed member"}</b><small>{item.user?.email || item.user_id}</small></span></div>
          <span>{date(item.registered_at)}</span><span>{date(item.deactivate_at)}</span>
          <strong>{item.status}{item.skip_reason ? " · " + item.skip_reason.replaceAll("_", " ") : ""}</strong><span>—</span>
        </div>)}
      </div>
    </section>
  </section>;
}
