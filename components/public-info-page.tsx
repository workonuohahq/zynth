import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowUpRight, ShieldCheck } from "lucide-react";
import { getPublicSiteContent } from "@/lib/public-site-server";
import "./public-info-page.css";
import PrivacySettingsLink from "@/components/privacy-settings-link";

const SITE_URL = "https://zynth.devs.surf";
const PAGE_LINKS = [
  ["about", "About"], ["how-it-works", "How it works"], ["strategies", "Strategies"],
  ["security", "Security"], ["faq", "FAQ"], ["contact", "Contact"],
  ["terms", "Terms"], ["privacy", "Privacy"], ["risk-disclosure", "Risk disclosure"]
] as const;

export async function generatePublicInfoMetadata(slug: string): Promise<Metadata> {
  const site = await getPublicSiteContent();
  const page = site.pages?.[slug];
  if (!page?.published) return { title: "Page unavailable", robots: { index: false, follow: false } };
  return {
    title: page.title || site.seo?.defaultTitle || "ZYNTH",
    description: page.description || site.seo?.defaultDescription || "",
    alternates: { canonical: `/${slug}` },
    openGraph: {
      type: "website",
      url: `${SITE_URL}/${slug}`,
      siteName: site.seo?.siteName || "ZYNTH",
      title: page.title || "ZYNTH",
      description: page.description || ""
    },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true } }
  };
}

export default async function PublicInfoPage({ slug }: { slug: string }) {
  const site = await getPublicSiteContent();
  const page = site.pages?.[slug];
  if (!page?.published || !page.title || !page.body) notFound();
  const brand = site.brand || {};
  const paragraphs = String(page.body).split(/\n\s*\n/).map((value) => value.trim()).filter(Boolean);
  const visibleLinks = PAGE_LINKS.filter(([key]) => site.pages?.[key]?.published);

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: page.title,
    description: page.description || "",
    url: `${SITE_URL}/${slug}`,
    isPartOf: { "@type": "WebSite", name: site.seo?.siteName || "ZYNTH", url: SITE_URL }
  };

  return (
    <main className="zynth-public-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}/>
      <header className="zynth-public-nav">
        <Link href="/" className="zynth-public-brand"><span className="zynth-public-mark">Z</span><span>{brand.displayName || "ZYNTH"}</span></Link>
        <div><Link href="/" className="zynth-public-back"><ArrowLeft size={14}/> Home</Link><Link href="/login" className="zynth-public-signin">Sign in <ArrowUpRight size={14}/></Link></div>
      </header>
      <section className="zynth-public-hero">
        <span className="zynth-public-eyebrow"><ShieldCheck size={13}/> {brand.displayName || "ZYNTH"} · OFFICIAL INFORMATION</span>
        <h1>{page.title}</h1>
        {page.description && <p>{page.description}</p>}
      </section>
      <article className="zynth-public-article">
        {slug === "privacy" && <PrivacySettingsLink/>}
        {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        {slug === "contact" && (brand.supportEmail || brand.supportPhone || brand.businessAddress) && <div className="zynth-public-contact">
          {brand.supportEmail && <div><small>SUPPORT EMAIL</small><a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></div>}
          {brand.supportPhone && <div><small>SUPPORT PHONE</small><a href={`tel:${brand.supportPhone.replace(/[^+\d]/g, "")}`}>{brand.supportPhone}</a></div>}
          {brand.businessAddress && <div><small>PUBLIC ADDRESS</small><span>{brand.businessAddress}</span></div>}
        </div>}
        {slug === "about" && brand.legalEntityName && <div className="zynth-public-identity">
          <small>LEGAL ENTITY</small><b>{brand.legalEntityName}</b>
          {brand.registrationCountry && <span>Registration country: {brand.registrationCountry}</span>}
          {brand.registrationNumber && <span>Registration number: {brand.registrationNumber}</span>}
        </div>}
        {slug === "about" && brand.regulatoryPosition && <div className="zynth-public-identity">
          <small>REGULATORY INFORMATION</small>
          <b>{brand.regulatoryPosition === "licensed" ? "Licensed / authorised" : brand.regulatoryPosition === "application_pending" ? "Application pending" : brand.regulatoryPosition === "not_licensed" ? "Not licensed" : "Other regulatory position"}</b>
          {brand.regulator && <span>Authority: {brand.regulator}</span>}
          {brand.licenceNumber && <span>Licence number: {brand.licenceNumber}</span>}
        </div>}
      </article>
      <footer className="zynth-public-footer">
        <div><b>{brand.displayName || "ZYNTH"}</b><span>Structured saving and strategy-based financial services.</span></div>
        <nav>{visibleLinks.map(([key, label]) => <Link href={`/${key}`} key={key}>{label}</Link>)}{brand.social && Object.entries(brand.social).filter(([, url]) => Boolean(url)).map(([network, url]) => <a href={url} key={network} target="_blank" rel="noopener noreferrer">{network.toUpperCase()}</a>)}</nav>
        <small>© {new Date().getFullYear()} {brand.displayName || "ZYNTH"}. Product availability and terms may change.</small>
      </footer>
    </main>
  );
}
