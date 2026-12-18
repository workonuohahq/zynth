"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search, UserRound, UsersRound } from "lucide-react";

type Row = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
  roles?: { key: string; name: string }[];
  portfolio_value?: number;
  investment_count?: number;
  active_investments?: number;
  account_status?: string;
  kycVerified?: boolean;
  created_at: string;
};

const money = (value: number) =>
  `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

export default function AdminUsers({
  initialUsers,
  refreshKey,
  segment = "investors",
}: {
  initialUsers: Row[];
  refreshKey?: number;
  segment?: "investors" | "members";
}) {
  const [rows, setRows] = useState<Row[]>(initialUsers || []);
  const [total, setTotal] = useState(initialUsers?.length || 0);
  const [activeTotal, setActiveTotal] = useState(0);
  const [verifiedTotal, setVerifiedTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ segment });
      if (query.trim()) params.set("q", query.trim());
      const response = await fetch("/api/admin/users?" + params.toString(), {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || (segment === "members" ? "Unable to load members." : "Unable to load investors."));
      }
      setRows(Array.isArray(payload.items) ? payload.items : []);
      setTotal(Number(payload.total || 0));
      setActiveTotal(Number(payload.active_total || 0));
      setVerifiedTotal(Number(payload.verified_total || 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (segment === "members" ? "Unable to load members." : "Unable to load investors."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [refreshKey, segment]);

  const portfolioTotal = rows.reduce((sum, row) => sum + Number(row.portfolio_value || 0), 0);
  const activePositions = rows.reduce((sum, row) => sum + Number(row.active_investments || 0), 0);
  const isMembers = segment === "members";

  return (
    <div className="investor-directory">
      <div className="investor-directory-metrics">
        {isMembers ? (
          <>
            <div><small>REGISTERED MEMBERS</small><strong>{total.toLocaleString("en-NG")}</strong></div>
            <div><small>ACTIVE ACCOUNTS</small><strong>{activeTotal.toLocaleString("en-NG")}</strong></div>
            <div><small>IDENTITY VERIFIED</small><strong>{verifiedTotal.toLocaleString("en-NG")}</strong></div>
          </>
        ) : (
          <>
            <div><small>QUALIFIED INVESTORS</small><strong>{total.toLocaleString("en-NG")}</strong></div>
            <div><small>VISIBLE PORTFOLIO VALUE</small><strong>{money(portfolioTotal)}</strong></div>
            <div><small>ACTIVE POSITIONS</small><strong>{activePositions.toLocaleString("en-NG")}</strong></div>
          </>
        )}
      </div>

      <div className="investor-directory-search">
        <label className="investor-search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && void load()}
            placeholder={isMembers ? "Search member name, email or account ID" : "Search investor name, email or account ID"}
            aria-label={isMembers ? "Search members" : "Search qualified investors"}
          />
        </label>
        <button className="primary investor-search-button" onClick={() => void load()} disabled={loading}>
          {loading ? "Searching…" : "Search"}
        </button>
      </div>

      {error && <div className="investor-directory-error" role="alert">{error}</div>}

      <div className="investor-table" role="table" aria-label={isMembers ? "Members" : "Qualified investors"}>
        <div className="investor-table-head" role="row">
          <span role="columnheader">{isMembers ? "Member account" : "Investor account"}</span>
          {isMembers ? (
            <>
              <span role="columnheader">Account status</span>
              <span role="columnheader">Verification</span>
            </>
          ) : (
            <>
              <span role="columnheader">Portfolio value</span>
              <span role="columnheader">Active positions</span>
            </>
          )}
          <span role="columnheader" className="investor-action-heading">Action</span>
        </div>

        {rows.map((row) => (
          <div className="investor-table-row" role="row" key={row.id}>
            <div className="investor-account-cell" role="cell">
              <span className="investor-avatar"><UserRound size={17} /></span>
              <span className="investor-account-copy">
                <b>{row.full_name || "Unnamed account"}</b>
                <small>{row.email || row.id}</small>
                <em>{isMembers ? "Member" : "Investor"}</em>
              </span>
            </div>
            {isMembers ? (
              <>
                <div className="investor-value-cell" role="cell">
                  <small>Account status</small>
                  <b>{(row.account_status || "unknown").replaceAll("_", " ")}</b>
                </div>
                <div className="investor-position-cell" role="cell">
                  <small>Verification</small>
                  <b>{row.kycVerified ? "Verified" : "Not verified"}</b>
                </div>
              </>
            ) : (
              <>
                <div className="investor-value-cell" role="cell">
                  <small>Portfolio value</small>
                  <b>{money(Number(row.portfolio_value || 0))}</b>
                </div>
                <div className="investor-position-cell" role="cell">
                  <small>Active positions</small>
                  <b>{Number(row.active_investments || 0).toLocaleString("en-NG")}</b>
                </div>
              </>
            )}
            <div className="investor-manage-cell" role="cell">
              <Link className="investor-manage-button" href={"/admin/users/" + row.id}>
                Manage <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        ))}

        {!rows.length && !loading && (
          <div className="investor-directory-empty">
            <UsersRound size={24} />
            <b>{isMembers ? "No members found" : "No qualified investors found"}</b>
            <p>
              {isMembers
                ? "Standard registered accounts appear here until they qualify for Investor access or receive another approved platform role."
                : "Only accounts with an active investment that has completed the ZPA qualification period appear here."}
            </p>
          </div>
        )}
        {loading && !rows.length && (
          <div className="investor-directory-loading">
            {isMembers ? "Loading members…" : "Loading qualified investors…"}
          </div>
        )}
      </div>
    </div>
  );
}
