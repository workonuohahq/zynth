"use client";

import { useEffect, useState } from "react";
import AdminDepositBoost from "@/components/admin-deposit-boost";
import { ArrowLeft, RefreshCw, Save, ShieldCheck, ChevronDown, Coins, FileText, Landmark, Gift, SlidersHorizontal, LockKeyhole } from "lucide-react";
import "./payment-settings.css";

type Settings = Record<string, any>;

function PaymentSection({ icon: Icon, eyebrow, title, description, children, defaultOpen = false, trailing }: any) {
  const [isOpen, setIsOpen] = useState(Boolean(defaultOpen));
  return (
    <details className="ps-section" open={isOpen} onToggle={event => setIsOpen(event.currentTarget.open)}>
      <summary className="ps-summary">
        <span className="ps-icon"><Icon size={18} /></span>
        <span className="ps-summary-copy"><small>{eyebrow}</small><b>{title}</b><span>{description}</span></span>
        {trailing}
        <ChevronDown className="ps-chevron" size={17} />
      </summary>
      <div className="ps-content">{children}</div>
    </details>
  );
}

function PaymentField({ form, set, k, label, area = false, hint }: { form: Settings; set: (key: string, value: any) => void; k: string; label: string; area?: boolean; hint?: string }) {
  return (
    <label className="ps-field">
      <span>{label}</span>
      {area
        ? <textarea value={form[k] || ""} onChange={event => set(k, event.target.value)} rows={4} />
        : <input value={form[k] || ""} onChange={event => set(k, event.target.value)} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export default function PaymentSettings({ initialData }: { initialData: Settings }) {
  const [form, setForm] = useState({ ...initialData });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [crypto, setCrypto] = useState<any>(null);
  const [cryptoCurrencies, setCryptoCurrencies] = useState<any[]>([]);
  const [cryptoForm, setCryptoForm] = useState<any>({ enabled: false, zynth_enabled_currencies: [], api_key: "", ipn_secret: "" });
  const [cryptoBusy, setCryptoBusy] = useState(false);
  const [cryptoNotice, setCryptoNotice] = useState("");

  const set = (key: string, value: any) => setForm((current: Settings) => ({ ...current, [key]: value }));
  const setCryptoField = (key: string, value: any) => setCryptoForm((current: Settings) => ({ ...current, [key]: value }));

  useEffect(() => {
    fetch("/api/admin/payment-provider", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load crypto settings.");
        setCrypto(data.settings);
        setCryptoCurrencies(data.currencies || []);
        setCryptoForm({
          enabled: Boolean(data.settings?.enabled),
          zynth_enabled_currencies: Array.isArray(data.settings?.supported_currencies) ? data.settings.supported_currencies : [],
          api_key: "",
          ipn_secret: ""
        });
      })
      .catch(error => setCryptoNotice(error.message || "Unable to load crypto settings."));
  }, []);

  async function save() {
    setBusy(true);
    setNotice("");
    const body = {
      minDeposit: Number(form.global_min_deposit || 0),
      // Keep legacy values intact while they remain part of the existing settings RPC contract.
      yieldPct: Number(form.current_yield_pct || 0),
      exitFeePct: Number(form.exit_fee_pct || 0),
      commissionPct: Number(form.instant_commission_pct || 0),
      depositsEnabled: Boolean(form.deposits_enabled),
      depositPageTitle: form.deposit_page_title,
      depositPageSubtitle: form.deposit_page_subtitle,
      depositPageNotice: form.deposit_page_notice,
      depositInstructions: form.deposit_instructions,
      flutterwaveEnabled: Boolean(form.flutterwave_enabled),
      flutterwaveTitle: form.flutterwave_title,
      flutterwaveAccountName: form.flutterwave_account_name,
      flutterwaveAccountNumber: form.flutterwave_account_number,
      flutterwaveBankName: form.flutterwave_bank_name,
      flutterwaveExtra: form.flutterwave_extra,
      paystackEnabled: Boolean(form.paystack_enabled),
      paystackTitle: form.paystack_title,
      paystackAccountName: form.paystack_account_name,
      paystackAccountNumber: form.paystack_account_number,
      paystackBankName: form.paystack_bank_name,
      paystackExtra: form.paystack_extra
    };
    try {
      const response = await fetch("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error || "Unable to save."); return; }
      setForm((current: Settings) => ({ ...current, ...data.settings }));
      setNotice("Payment configuration saved.");
    } catch {
      setNotice("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCrypto() {
    setCryptoBusy(true);
    setCryptoNotice("");
    try {
      const response = await fetch("/api/admin/payment-provider", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cryptoForm) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save NOWPayments settings.");
      setCrypto(data.settings);
      setCryptoCurrencies(data.currencies || []);
      setCryptoForm((current: Settings) => ({ ...current, api_key: "", ipn_secret: "" }));
      setCryptoNotice("NOWPayments settings saved. FX and crypto quotes are retrieved automatically at checkout.");
    } catch (error: any) {
      setCryptoNotice(error.message || "Unable to save NOWPayments settings.");
    } finally {
      setCryptoBusy(false);
    }
  }

  async function syncCrypto() {
    setCryptoBusy(true);
    setCryptoNotice("");
    try {
      const response = await fetch("/api/admin/payment-provider", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "NOWPayments sync failed.");
      const fresh = await fetch("/api/admin/payment-provider", { cache: "no-store" }).then(result => result.json());
      if (fresh.settings) {
        setCrypto(fresh.settings);
        setCryptoCurrencies(fresh.currencies || []);
        setCryptoForm((current: Settings) => ({ ...current, zynth_enabled_currencies: fresh.settings.supported_currencies || [] }));
      }
      setCryptoNotice(data.message || "NOWPayments merchant catalog synced.");
    } catch (error: any) {
      setCryptoNotice(error.message || "NOWPayments sync failed.");
    } finally {
      setCryptoBusy(false);
    }
  }

  const toggleCurrency = (code: string) => {
    const selected = new Set(cryptoForm.zynth_enabled_currencies || []);
    selected.has(code) ? selected.delete(code) : selected.add(code);
    setCryptoForm((current: Settings) => ({ ...current, zynth_enabled_currencies: Array.from(selected) }));
  };



  return (
    <main className="admin-main payment-settings-page">
      <header className="admin-topbar ps-topbar">
        <div>
          <div className="eyebrow-row"><span className="eyebrow">ZYNTH / ADMIN</span><span className="live-dot"><i />CONTROL ONLINE</span></div>
          <h1>Payment settings</h1>
          <p>Manage funding methods, customer instructions and deposit controls.</p>
        </div>
        <a className="ghost admin-refresh" href="/admin"><ArrowLeft size={15} /> Overview</a>
      </header>

      <div className="ps-intro">
        <div className="ps-intro-icon"><SlidersHorizontal size={19} /></div>
        <div><b>Payment operations</b><span>Settings are grouped by what they control. Open a section to review or edit its configuration.</span></div>
        <span className="ps-secure"><LockKeyhole size={13} /> Admin only</span>
      </div>

      {notice && <div className="ps-feedback" role="status">{notice}</div>}

      <div className="ps-sections">
        <PaymentSection icon={Coins} eyebrow="AUTOMATED CRYPTO FUNDING" title="NOWPayments" description="Provider connection, merchant assets and automatic checkout pricing." defaultOpen>
          <div className="ps-provider-head">
            <div><b>Crypto deposits</b><span>Only assets enabled by your NOWPayments merchant account can be offered.</span></div>
            <button className="ghost ps-sync" onClick={syncCrypto} disabled={cryptoBusy}><RefreshCw size={14} /> Sync assets</button>
          </div>
          {cryptoNotice && <div className="ps-feedback" role="status">{cryptoNotice}</div>}
          <label className="ps-switch-row">
            <span><b>Enable crypto funding</b><small>Allow customers to create crypto deposit requests.</small></span>
            <input type="checkbox" checked={Boolean(cryptoForm.enabled)} onChange={event => setCryptoField("enabled", event.target.checked)} />
          </label>
          <div className="ps-subhead"><b>Available merchant assets</b><span>{cryptoForm.zynth_enabled_currencies?.length || 0} selected</span></div>
          <div className="ps-assets">
            {cryptoCurrencies.filter(item => item.provider_available).map(item => (
              <label className="ps-asset" key={item.currency_code}>
                <input type="checkbox" checked={(cryptoForm.zynth_enabled_currencies || []).includes(item.currency_code)} onChange={() => toggleCurrency(item.currency_code)} />
                <span><b>{item.symbol || item.currency_code.toUpperCase()}</b><small>{item.network || item.name || "Digital asset"}</small></span>
              </label>
            ))}
            {!cryptoCurrencies.some(item => item.provider_available) && <div className="ps-empty">No merchant assets loaded yet. Use Sync assets after configuring the provider connection.</div>}
          </div>
          <div className="ps-form-grid">
            <label className="ps-field"><span>NOWPayments API key</span><input type="password" autoComplete="new-password" placeholder={crypto?.api_key_configured ? "Configured · leave blank to keep" : "Enter API key"} value={cryptoForm.api_key || ""} onChange={event => setCryptoField("api_key", event.target.value)} /></label>
            <label className="ps-field"><span>IPN secret</span><input type="password" autoComplete="new-password" placeholder={crypto?.ipn_secret_configured ? "Configured · leave blank to keep" : "Enter IPN secret"} value={cryptoForm.ipn_secret || ""} onChange={event => setCryptoField("ipn_secret", event.target.value)} /></label>
          </div>
          <div className="ps-provider-foot"><span><ShieldCheck size={14} /> Secrets are stored encrypted. Leave a secret blank to keep the current value.</span><button className="primary" onClick={saveCrypto} disabled={cryptoBusy}>{cryptoBusy ? "Saving…" : <><Save size={15} /> Save crypto settings</>}</button></div>
          <p className="ps-footnote">FX is automatic. ZYNTH snapshots the live USD/NGN rate and checks provider minimums before creating each payment.</p>
        </PaymentSection>

        <PaymentSection icon={FileText} eyebrow="CUSTOMER-FACING CONTENT" title="Payment page & instructions" description="The heading, notices and guidance customers see when funding their account.">
          <div className="ps-form-grid">
            <PaymentField form={form} set={set} k="deposit_page_title" label="Page title" />
            <PaymentField form={form} set={set} k="deposit_page_subtitle" label="Short description" />
            <PaymentField form={form} set={set} k="deposit_page_notice" label="Important payment notice" area hint="Keep this concise and explain any action the customer must take." />
            <PaymentField form={form} set={set} k="deposit_instructions" label="Payment instructions" area hint="Use clear steps. These instructions appear on the customer funding page." />
          </div>
        </PaymentSection>

        <PaymentSection icon={Landmark} eyebrow="MANUAL PAYMENT METHODS" title="Bank transfer channels" description="Optional manual transfer details shown to customers. These are not live gateway integrations.">
          <div className="ps-manual-note">Only enable a method when its account details are current and monitored by your operations team.</div>
          <div className="ps-channel">
            <label className="ps-switch-row"><span><b>Manual channel 1</b><small>Currently labelled: {form.flutterwave_title || "Flutterwave"}</small></span><input type="checkbox" checked={Boolean(form.flutterwave_enabled)} onChange={event => set("flutterwave_enabled", event.target.checked)} /></label>
            <div className="ps-form-grid">
              <PaymentField form={form} set={set} k="flutterwave_title" label="Customer-facing method name" />
              <PaymentField form={form} set={set} k="flutterwave_account_name" label="Account name" />
              <PaymentField form={form} set={set} k="flutterwave_account_number" label="Account / wallet number" />
              <PaymentField form={form} set={set} k="flutterwave_bank_name" label="Bank / channel" />
              <PaymentField form={form} set={set} k="flutterwave_extra" label="Additional instructions" area />
            </div>
          </div>
          <div className="ps-channel">
            <label className="ps-switch-row"><span><b>Manual channel 2</b><small>Currently labelled: {form.paystack_title || "Paystack"}</small></span><input type="checkbox" checked={Boolean(form.paystack_enabled)} onChange={event => set("paystack_enabled", event.target.checked)} /></label>
            <div className="ps-form-grid">
              <PaymentField form={form} set={set} k="paystack_title" label="Customer-facing method name" />
              <PaymentField form={form} set={set} k="paystack_account_name" label="Account name" />
              <PaymentField form={form} set={set} k="paystack_account_number" label="Account / wallet number" />
              <PaymentField form={form} set={set} k="paystack_bank_name" label="Bank / channel" />
              <PaymentField form={form} set={set} k="paystack_extra" label="Additional instructions" area />
            </div>
          </div>
        </PaymentSection>

        <PaymentSection icon={Gift} eyebrow="CUSTOMER PROMOTIONS" title="Deposit Boost campaigns" description="Create and manage qualifying deposit bonuses.">
          <AdminDepositBoost />
        </PaymentSection>

        <PaymentSection icon={SlidersHorizontal} eyebrow="FUNDING GUARDRAILS" title="Deposit controls" description="Set the minimum amount and control whether new deposits can be initiated." defaultOpen>
          <div className="ps-form-grid ps-compact-grid">
            <label className="ps-field"><span>Minimum deposit (NGN)</span><input type="number" min="1" step="1" value={form.global_min_deposit ?? ""} onChange={event => set("global_min_deposit", event.target.value)} /></label>
          </div>
          <label className="ps-switch-row ps-deposit-switch">
            <span><b>Accept new deposits</b><small>Turn this off to stop customers from creating new funding requests.</small></span>
            <input type="checkbox" checked={Boolean(form.deposits_enabled)} onChange={event => set("deposits_enabled", event.target.checked)} />
          </label>
        </PaymentSection>
      </div>

      <div className="ps-savebar">
        <span><ShieldCheck size={15} /> Manual deposits still require admin confirmation before balances are credited.</span>
        <button className="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : <><Save size={15} /> Save payment settings</>}</button>
      </div>
    </main>
  );
}
