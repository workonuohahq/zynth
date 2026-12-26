"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Globe2, FileText, Search, ShieldCheck, Save, RefreshCw, Eye, EyeOff, Instagram, Facebook, Linkedin, Youtube, Link2 } from "lucide-react";
import { DEFAULT_PUBLIC_SITE_CONTENT, type PublicSiteContent } from "@/lib/public-site-content";
import "./admin-public-site-settings.css";

const PAGE_KEYS = ["about", "how-it-works", "strategies", "security", "faq", "contact", "terms", "privacy", "risk-disclosure"];
const PAGE_LABELS: Record<string, string> = {
  about: "About ZYNTH", "how-it-works": "How it works", strategies: "Strategies & saving cycles",
  security: "Security", faq: "Frequently asked questions", contact: "Contact",
  terms: "Terms of Service", privacy: "Privacy Policy", "risk-disclosure": "Investment risk disclosure"
};
const LEGAL = new Set(["terms", "privacy", "risk-disclosure"]);

function mergeContent(raw: any): PublicSiteContent {
  return {
    ...DEFAULT_PUBLIC_SITE_CONTENT,
    ...raw,
    brand: { ...DEFAULT_PUBLIC_SITE_CONTENT.brand, ...(raw?.brand || {}), social: { ...DEFAULT_PUBLIC_SITE_CONTENT.brand.social, ...(raw?.brand?.social || {}) } },
    seo: { ...DEFAULT_PUBLIC_SITE_CONTENT.seo, ...(raw?.seo || {}) },
    pages: Object.fromEntries(PAGE_KEYS.map((key) => [key, { ...DEFAULT_PUBLIC_SITE_CONTENT.pages[key], ...(raw?.pages?.[key] || {}) }])) as PublicSiteContent["pages"]
  };
}

export default function AdminPublicSiteSettings() {
  const [content, setContent] = useState<PublicSiteContent>(DEFAULT_PUBLIC_SITE_CONTENT);
  const [section, setSection] = useState<"brand" | "pages" | "seo">("brand");
  const [pageKey, setPageKey] = useState("about");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/public-site", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load public site settings.");
      setContent(mergeContent(result.content));
      setUpdatedAt(result.updatedAt || null);
    } catch (e: any) { setError(e.message || "Unable to load settings."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const updateBrand = (key: string, value: any) => {
    setContent((current) => ({ ...current, brand: { ...current.brand, [key]: value } }));
    setMessage("");
  };
  const updateSocial = (key: string, value: string) => {
    setContent((current) => ({ ...current, brand: { ...current.brand, social: { ...current.brand.social, [key]: value } } }));
    setMessage("");
  };
  const updateSeo = (key: string, value: string) => {
    setContent((current) => ({ ...current, seo: { ...current.seo, [key]: value } }));
    setMessage("");
  };
  const updatePage = (key: string, field: string, value: any) => {
    setContent((current) => ({ ...current, pages: { ...current.pages, [key]: { ...current.pages[key], [field]: value } } }));
    setMessage("");
  };

  async function save() {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/public-site", {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ content })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save public site settings.");
      setContent(mergeContent(result.content));
      setUpdatedAt(result.updatedAt || null);
      setMessage("Public identity and content saved. Published pages will be reflected in the sitemap.");
    } catch (e: any) { setError(e.message || "Save failed."); }
    finally { setSaving(false); }
  }

  const currentPage = content.pages[pageKey];
  const publishedCount = useMemo(() => PAGE_KEYS.filter((key) => content.pages[key]?.published).length, [content.pages]);

  if (loading) return <div className="aps-loading"><RefreshCw size={18} className="spin"/> Loading public identity settings…</div>;

  return (
    <div className="aps-wrap">
      <div className="aps-intro">
        <div className="aps-intro-icon"><Globe2 size={20}/></div>
        <div><span className="aps-kicker">PUBLIC BRAND & SEARCH VISIBILITY</span><h2>Public Identity Centre</h2><p>Manage the verified information, public pages and search previews shown outside the secure ZYNTH workspace.</p></div>
      </div>
      <div className="aps-stats">
        <div><span>PUBLIC PAGES</span><b>{publishedCount} / {PAGE_KEYS.length}</b></div>
        <div><span>BRAND</span><b>{content.brand.displayName || "ZYNTH"}</b></div>
        <div><span>LAST SAVED</span><b>{updatedAt ? new Date(updatedAt).toLocaleString() : "Not saved yet"}</b></div>
      </div>
      <div className="aps-notice"><ShieldCheck size={17}/><span>Only verified facts should be published. Legal documents remain drafts until you confirm that the content has been reviewed for ZYNTH's actual operations and applicable law.</span></div>
      <div className="aps-tabs">
        <button className={section === "brand" ? "active" : ""} onClick={() => setSection("brand")}><Globe2 size={15}/> Brand identity</button>
        <button className={section === "pages" ? "active" : ""} onClick={() => setSection("pages")}><FileText size={15}/> Public pages</button>
        <button className={section === "seo" ? "active" : ""} onClick={() => setSection("seo")}><Search size={15}/> SEO & social</button>
      </div>

      {section === "brand" && <div className="aps-card">
        <div className="aps-card-head"><div><h3>Business identity</h3><p>Brand name can be used immediately. Legal company details stay private until you confirm and publish them.</p></div><span className="aps-state">BRAND PROFILE</span></div>
        <div className="aps-grid">
          <label><span>Public brand name</span><input value={content.brand.displayName} onChange={(e) => updateBrand("displayName", e.target.value)} placeholder="ZYNTH"/></label>
          <label><span>Official legal entity name</span><input value={content.brand.legalEntityName} onChange={(e) => updateBrand("legalEntityName", e.target.value)} placeholder="Enter registered company name"/></label>
          <label><span>Country of registration</span><input value={content.brand.registrationCountry} onChange={(e) => updateBrand("registrationCountry", e.target.value)} placeholder="Enter verified country"/></label>
          <label><span>Company registration number (optional)</span><input value={content.brand.registrationNumber} onChange={(e) => updateBrand("registrationNumber", e.target.value)} placeholder="Enter official registration number"/></label>
        </div>
        <label className="aps-check"><input type="checkbox" checked={content.brand.companyDetailsVerified} onChange={(e) => updateBrand("companyDetailsVerified", e.target.checked)}/><span>I confirm that the company identity and registration details above are accurate and supported by official records.</span></label>
        <label className="aps-publish"><input type="checkbox" checked={content.brand.publishCompanyDetails} onChange={(e) => updateBrand("publishCompanyDetails", e.target.checked)}/><span><b>Publish company details</b><small>Only works after verification and required fields are completed.</small></span>{content.brand.publishCompanyDetails ? <Eye size={17}/> : <EyeOff size={17}/>}</label>

        <div className="aps-divider"/>
        <div className="aps-card-head"><div><h3>Regulatory position</h3><p>Do not select a status based on assumptions. Choose only the position that accurately describes the responsible legal entity.</p></div></div>
        <div className="aps-grid">
          <label><span>Current regulatory position</span><select value={content.brand.regulatoryPosition} onChange={(e) => updateBrand("regulatoryPosition", e.target.value as any)}>
            <option value="not_set">Not supplied / not confirmed</option><option value="not_licensed">Not licensed</option><option value="application_pending">Application pending</option><option value="licensed">Licensed / authorised</option><option value="other">Other — explain with regulator</option>
          </select></label>
          <label><span>Regulator / authority</span><input value={content.brand.regulator} onChange={(e) => updateBrand("regulator", e.target.value)} placeholder="Enter only if applicable"/></label>
          <label><span>Licence / authorisation number</span><input value={content.brand.licenceNumber} onChange={(e) => updateBrand("licenceNumber", e.target.value)} placeholder="Required for licensed status"/></label>
        </div>
        <label className="aps-check"><input type="checkbox" checked={content.brand.regulatoryDetailsVerified} onChange={(e) => updateBrand("regulatoryDetailsVerified", e.target.checked)}/><span>I have verified this regulatory information against official records and confirmed it applies to the correct legal entity and activities.</span></label>
        <label className="aps-publish"><input type="checkbox" checked={content.brand.publishRegulatoryDetails} onChange={(e) => updateBrand("publishRegulatoryDetails", e.target.checked)}/><span><b>Publish regulatory information</b><small>Unverified or incomplete regulatory claims are blocked from publication.</small></span>{content.brand.publishRegulatoryDetails ? <Eye size={17}/> : <EyeOff size={17}/>}</label>

        <div className="aps-divider"/>
        <div className="aps-card-head"><div><h3>Official contact information</h3><p>Provide public support details. Private customer service remains available inside signed-in accounts.</p></div></div>
        <div className="aps-grid">
          <label><span>Support email</span><input type="email" value={content.brand.supportEmail} onChange={(e) => updateBrand("supportEmail", e.target.value)} placeholder="support@yourdomain.com"/></label>
          <label><span>Support phone</span><input value={content.brand.supportPhone} onChange={(e) => updateBrand("supportPhone", e.target.value)} placeholder="Official support number"/></label>
          <label className="aps-span"><span>Public business address (optional)</span><textarea rows={2} value={content.brand.businessAddress} onChange={(e) => updateBrand("businessAddress", e.target.value)} placeholder="Only enter an address intended for public display"/></label>
        </div>
        <label className="aps-check"><input type="checkbox" checked={content.brand.contactDetailsVerified} onChange={(e) => updateBrand("contactDetailsVerified", e.target.checked)}/><span>I confirm these are official ZYNTH contact details and are approved for public display.</span></label>
        <label className="aps-publish"><input type="checkbox" checked={content.brand.publishContactDetails} onChange={(e) => updateBrand("publishContactDetails", e.target.checked)}/><span><b>Publish contact information</b><small>At least one official email or phone number is required.</small></span>{content.brand.publishContactDetails ? <Eye size={17}/> : <EyeOff size={17}/>}</label>
      </div>}

      {section === "pages" && <div className="aps-editor-layout">
        <aside className="aps-page-list"><span className="aps-kicker">CONTENT LIBRARY</span>{PAGE_KEYS.map((key) => <button key={key} className={pageKey === key ? "active" : ""} onClick={() => setPageKey(key)}><span>{PAGE_LABELS[key]}</span><small className={content.pages[key].published ? "is-published" : ""}>{content.pages[key].published ? "Published" : "Draft"}</small></button>)}</aside>
        <div className="aps-card aps-page-editor">
          <div className="aps-card-head"><div><span className="aps-kicker">{LEGAL.has(pageKey) ? "LEGAL DOCUMENT" : "PUBLIC INFORMATION PAGE"}</span><h3>{PAGE_LABELS[pageKey]}</h3><p>{LEGAL.has(pageKey) ? "Legal content is deliberately unpublished by default. Obtain a qualified review before publishing." : "Edit the content that visitors and search engines can read."}</p></div><span className={currentPage.published ? "aps-state published" : "aps-state"}>{currentPage.published ? "LIVE" : "DRAFT"}</span></div>
          <label><span>Page title</span><input value={currentPage.title} onChange={(e) => updatePage(pageKey, "title", e.target.value)}/></label>
          <label><span>Search description</span><textarea rows={2} value={currentPage.description} onChange={(e) => updatePage(pageKey, "description", e.target.value)} placeholder="A concise summary for visitors and search engines."/></label>
          <label><span>Page content</span><textarea className="aps-body-editor" rows={16} value={currentPage.body} onChange={(e) => updatePage(pageKey, "body", e.target.value)} placeholder="Write the page content. Separate paragraphs with a blank line."/></label>
          <label className="aps-check"><input type="checkbox" checked={currentPage.reviewed} onChange={(e) => updatePage(pageKey, "reviewed", e.target.checked)}/><span>{LEGAL.has(pageKey) ? "I confirm this legal document has been reviewed by qualified legal/compliance counsel and accurately reflects ZYNTH's actual operations." : "I have reviewed this page and confirm that it is accurate, current and suitable for public publication."}</span></label>
          <label className="aps-publish"><input type="checkbox" checked={currentPage.published} onChange={(e) => updatePage(pageKey, "published", e.target.checked)}/><span><b>Publish this page</b><small>{currentPage.published ? "Visible publicly and eligible for the sitemap." : "Hidden from public routes and excluded from the sitemap."}</small></span>{currentPage.published ? <Eye size={17}/> : <EyeOff size={17}/>}</label>
          <div className="aps-page-links"><a href={`/${pageKey}`} target="_blank" rel="noreferrer">Preview page <Eye size={13}/></a></div>
        </div>
      </div>}

      {section === "seo" && <div className="aps-card">
        <div className="aps-card-head"><div><h3>Search appearance</h3><p>These fields control the default site identity and search snippets. Each public page also has its own title and description.</p></div><span className="aps-state">SEARCH ENGINE</span></div>
        <div className="aps-grid">
          <label><span>Google site name</span><input value={content.seo.siteName} onChange={(e) => updateSeo("siteName", e.target.value)} placeholder="ZYNTH"/></label>
          <label className="aps-span"><span>Default page title</span><input value={content.seo.defaultTitle} onChange={(e) => updateSeo("defaultTitle", e.target.value)}/></label>
          <label className="aps-span"><span>Default search description</span><textarea rows={3} value={content.seo.defaultDescription} onChange={(e) => updateSeo("defaultDescription", e.target.value)}/></label>
        </div>
        <div className="aps-divider"/>
        <div className="aps-card-head"><div><h3>Official social profiles</h3><p>Only add accounts owned or officially controlled by ZYNTH. Every link must use HTTPS.</p></div></div>
        <div className="aps-grid">
          <label><span><Facebook size={13}/> Facebook URL</span><input value={content.brand.social.facebook} onChange={(e) => updateSocial("facebook", e.target.value)} placeholder="https://facebook.com/…"/></label>
          <label><span><Instagram size={13}/> Instagram URL</span><input value={content.brand.social.instagram} onChange={(e) => updateSocial("instagram", e.target.value)} placeholder="https://instagram.com/…"/></label>
          <label><span><Link2 size={13}/> X URL</span><input value={content.brand.social.x} onChange={(e) => updateSocial("x", e.target.value)} placeholder="https://x.com/…"/></label>
          <label><span><Linkedin size={13}/> LinkedIn URL</span><input value={content.brand.social.linkedin} onChange={(e) => updateSocial("linkedin", e.target.value)} placeholder="https://linkedin.com/company/…"/></label>
          <label><span><Youtube size={13}/> YouTube URL</span><input value={content.brand.social.youtube} onChange={(e) => updateSocial("youtube", e.target.value)} placeholder="https://youtube.com/…"/></label>
        </div>
        <label className="aps-check"><input type="checkbox" checked={content.brand.socialLinksVerified} onChange={(e) => updateBrand("socialLinksVerified", e.target.checked)}/><span>I confirm these links point to official ZYNTH-controlled social profiles.</span></label>
        <label className="aps-publish"><input type="checkbox" checked={content.brand.publishSocialLinks} onChange={(e) => updateBrand("publishSocialLinks", e.target.checked)}/><span><b>Publish social profiles</b><small>Official verified links can appear on public pages and in organization structured data.</small></span>{content.brand.publishSocialLinks ? <Eye size={17}/> : <EyeOff size={17}/>}</label>
        <div className="aps-preview"><span className="aps-kicker">SEARCH PREVIEW</span><b>{content.seo.defaultTitle || "ZYNTH"}</b><small>https://zynth.devs.surf</small><p>{content.seo.defaultDescription}</p></div>
      </div>}

      {error && <div className="aps-error"><AlertTriangle size={16}/>{error}</div>}
      {message && <div className="aps-success"><CheckCircle2 size={16}/>{message}</div>}
      <div className="aps-savebar"><span>Changes are saved only when you press Save. Drafts remain hidden from public visitors.</span><button onClick={save} disabled={saving}><Save size={15}/>{saving ? "Saving…" : "Save public site settings"}</button></div>
    </div>
  );
}
