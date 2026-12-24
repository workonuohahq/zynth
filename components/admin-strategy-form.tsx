"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";

type Trader = { id: string; full_name?: string | null; email?: string | null };
type Strategy = {
  id: string;
  name?: string | null;
  description?: string | null;
  trader_id?: string | null;
  starting_balance?: number | string | null;
  minimum_investment?: number | string | null;
  maximum_investment?: number | string | null;
  total_units?: number | null;
  status?: string | null;
};

export default function AdminStrategyForm({
  traders,
  onSaved,
  editStrategy,
  onCancel,
}: {
  traders: Trader[];
  onSaved: () => void;
  editStrategy?: Strategy | null;
  onCancel?: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [traderId, setTraderId] = useState("");
  const [starting, setStarting] = useState("");
  const [minimum, setMinimum] = useState("5500");
  const [maximum, setMaximum] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(editStrategy?.name || "");
    setDescription(editStrategy?.description || "");
    setTraderId(editStrategy?.trader_id || "");
    setStarting(
      editStrategy?.starting_balance == null
        ? ""
        : String(editStrategy.starting_balance),
    );
    setMinimum(
      editStrategy?.minimum_investment == null
        ? "5500"
        : String(editStrategy.minimum_investment),
    );
    setMaximum(
      editStrategy?.maximum_investment == null
        ? ""
        : String(editStrategy.maximum_investment),
    );
    setMsg("");
  }, [editStrategy]);

  const selectedTrader = useMemo(
    () => traders.find((trader) => trader.id === traderId),
    [traders, traderId],
  );
  const editing = Boolean(editStrategy);
  const capitalLocked = editing && Number(editStrategy?.total_units || 0) > 0;

  const money = (value: string) => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return "—";
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  async function save() {
    if (busy) return;
    setBusy(true);
    setMsg("");

    const cleanName = name.trim();
    const cleanDescription = description.trim();
    const start = Number(starting);
    const min = Number(minimum);
    const max = maximum.trim() === "" ? null : Number(maximum);

    if (cleanName.length < 2 || cleanName.length > 120) {
      setMsg("Error: Strategy name must be between 2 and 120 characters.");
      setBusy(false);
      return;
    }
    if (!traderId) {
      setMsg("Error: Select an approved active trader.");
      setBusy(false);
      return;
    }
    if (!Number.isFinite(start) || start <= 0) {
      setMsg("Error: Enter the actual initial strategy capital.");
      setBusy(false);
      return;
    }
    if (!Number.isFinite(min) || min <= 0) {
      setMsg("Error: Minimum investment must be greater than zero.");
      setBusy(false);
      return;
    }
    if (max !== null && (!Number.isFinite(max) || max < min)) {
      setMsg("Error: Maximum investment cannot be below the minimum.");
      setBusy(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/strategies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          strategyId: editStrategy?.id || null,
          name: cleanName,
          description: cleanDescription,
          traderId,
          startingBalance: start,
          minimumInvestment: min,
          maximumInvestment: max,
          status:
            editStrategy?.status === "pending_review"
              ? "active"
              : editStrategy?.status || "active",
        }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result?.strategy?.id) {
        setMsg(
          "Error: " +
            (result?.error || "Unable to save the strategy. No success was confirmed."),
        );
        return;
      }

      setMsg(editing ? "Strategy updated successfully." : "Strategy published successfully.");
      if (!editing) {
        setName("");
        setDescription("");
        setTraderId("");
        setStarting("");
        setMinimum("5500");
        setMaximum("");
      }
      onSaved();
    } catch {
      setMsg("Error: Network error while saving. Please refresh and verify the strategy before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-card strategy-publisher">
      <div className="strategy-publisher-head">
        <div>
          <div className="strategy-publisher-kicker">
            <span className="strategy-publisher-mark"><Sparkles size={12} /></span>
            <span>{editing ? "STRATEGY EDITOR" : "STRATEGY OPERATIONS"}</span>
            <i>ADMIN CONTROL</i>
          </div>
          <h2>{editing ? "Edit strategy" : "Create a strategy"}</h2>
          <p>
            {editing
              ? "Update the core strategy profile. Existing risk, capacity and redemption policies are preserved."
              : "Set up the strategy, assign its trader and define its investment entry limits."}
          </p>
        </div>
        {editing && (
          <button className="ghost" onClick={onCancel} type="button">
            <X size={14} /> Close editor
          </button>
        )}
      </div>

      <div className="strategy-publisher-layout">
        <div className="strategy-publisher-form">
          <div className="strategy-form-section">
            <div className="strategy-section-title">
              <div className="strategy-section-icon"><FileText size={15} /></div>
              <div>
                <span>01 · STRATEGY PROFILE</span>
                <h3>Basic information</h3>
                <p>Keep the investor-facing strategy identity clear.</p>
              </div>
            </div>
            <div className="strategy-field-grid">
              <label className="strategy-field strategy-field-wide">
                <span>Strategy name <b>Required</b></span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={120}
                  placeholder="e.g. ZYNTH Alpha"
                />
                <small>2–120 characters.</small>
              </label>
              <label className="strategy-field strategy-field-wide">
                <span>Description</span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={1000}
                  placeholder="A short explanation of the strategy's objective and approach."
                />
                <small>Keep this concise and suitable for investors.</small>
              </label>
            </div>
          </div>

          <div className="strategy-form-section">
            <div className="strategy-section-title">
              <div className="strategy-section-icon"><UserRound size={15} /></div>
              <div>
                <span>02 · OWNERSHIP</span>
                <h3>Responsible trader</h3>
                <p>Assign one approved active trader to this strategy.</p>
              </div>
            </div>
            <label className="strategy-field">
              <span>Trader <b>Required</b></span>
              <select value={traderId} onChange={(event) => setTraderId(event.target.value)}>
                <option value="">Select an approved trader</option>
                {traders.map((trader) => (
                  <option key={trader.id} value={trader.id}>
                    {trader.full_name || trader.email || "Approved trader"}
                  </option>
                ))}
              </select>
            </label>
            {selectedTrader && (
              <div className="strategy-selected-trader">
                <div className="strategy-avatar"><UserRound size={15} /></div>
                <div>
                  <strong>{selectedTrader.full_name || "Approved trader"}</strong>
                  <span>{selectedTrader.email || "Trader profile selected"}</span>
                </div>
                <CheckCircle2 size={16} />
              </div>
            )}
          </div>

          <div className="strategy-form-section">
            <div className="strategy-section-title">
              <div className="strategy-section-icon"><CircleDollarSign size={15} /></div>
              <div>
                <span>03 · INVESTMENT TERMS</span>
                <h3>Capital and entry limits</h3>
                <p>Only the essential financial setup is required here.</p>
              </div>
            </div>
            <div className="strategy-field-grid strategy-money-grid">
              <label className="strategy-field">
                <span>Initial strategy capital <b>Required</b></span>
                <div className="strategy-money-input">
                  <em>₦</em>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={starting}
                    onChange={(event) => setStarting(event.target.value)}
                    placeholder="Enter actual capital"
                    disabled={capitalLocked}
                  />
                </div>
                {capitalLocked && <small>Locked because this strategy already has issued units.</small>}
              </label>
              <label className="strategy-field">
                <span>Minimum investment <b>Required</b></span>
                <div className="strategy-money-input">
                  <em>₦</em>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={minimum}
                    onChange={(event) => setMinimum(event.target.value)}
                  />
                </div>
              </label>
              <label className="strategy-field">
                <span>Maximum investment</span>
                <div className="strategy-money-input">
                  <em>₦</em>
                  <input
                    type="number"
                    min={minimum || "1"}
                    step="0.01"
                    value={maximum}
                    onChange={(event) => setMaximum(event.target.value)}
                    placeholder="No limit"
                  />
                </div>
                <small>Optional. Leave blank if no per-investment maximum applies.</small>
              </label>
            </div>
            <div className="strategy-capital-note">
              <ShieldCheck size={15} />
              <div>
                <strong>Existing financial controls are preserved</strong>
                <span>Creating or editing this profile does not reset strategy risk limits, capacity, redemption terms, NAV, investor units or settlement history.</span>
              </div>
            </div>
          </div>

          <div className="strategy-publish-bar">
            <div>
              <span className="strategy-publish-label">FINAL CHECK</span>
              <strong>{editing ? "Save strategy changes?" : "Ready to create this strategy?"}</strong>
              <small>
                {editing
                  ? "Only the core profile and entry limits above will be updated."
                  : "The strategy will use the existing platform defaults for advanced controls until configured separately."}
              </small>
            </div>
            <button
              className="strategy-publish-button"
              onClick={save}
              type="button"
              disabled={
                busy ||
                !name.trim() ||
                !traderId ||
                !starting.trim() ||
                !minimum.trim() ||
                Number(starting) <= 0 ||
                Number(minimum) <= 0 ||
                (maximum.trim() !== "" && Number(maximum) < Number(minimum))
              }
            >
              {busy ? "Saving…" : (
                <>
                  {editing ? <CheckCircle2 size={15} /> : <Plus size={15} />}
                  {editing ? "Save changes" : "Create strategy"}
                </>
              )}
            </button>
          </div>

          {msg && (
            <div className={"strategy-feedback " + (msg.startsWith("Error:") ? "is-error" : "is-success")}>
              {msg.startsWith("Error:") ? "!" : <CheckCircle2 size={15} />}
              <span>{msg}</span>
            </div>
          )}
        </div>

        <aside className="strategy-publisher-preview">
          <div className="strategy-preview-card">
            <span className="strategy-preview-kicker">STRATEGY PREVIEW</span>
            <div className="strategy-preview-title">
              <div className="strategy-preview-symbol">{name.trim() ? name.trim().slice(0, 1).toUpperCase() : "Z"}</div>
              <div>
                <strong>{name.trim() || "New strategy"}</strong>
                <span>{selectedTrader?.full_name || selectedTrader?.email || "Trader not assigned"}</span>
              </div>
            </div>
            <div className="strategy-preview-metrics">
              <div><span>Initial capital</span><strong>{money(starting)}</strong></div>
              <div><span>Minimum entry</span><strong>{money(minimum)}</strong></div>
              <div><span>Maximum entry</span><strong>{maximum.trim() ? money(maximum) : "No limit"}</strong></div>
            </div>
            <div className="strategy-preview-description">
              <span>INVESTOR DESCRIPTION</span>
              <p>{description.trim() || "The strategy description will appear here."}</p>
            </div>
            <div className="strategy-preview-status">
              <span className="strategy-live-dot" />
              <div>
                <strong>Controlled strategy</strong>
                <small>Admin confirmation · NAV settlement</small>
              </div>
            </div>
          </div>
          <div className="strategy-publisher-note">
            <ShieldCheck size={15} />
            <div>
              <strong>Accounting safeguards</strong>
              <p>Existing strategies cannot be hard-deleted once financial activity exists. Historical accounting remains protected.</p>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
