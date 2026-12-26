import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";
import { DEFAULT_PUBLIC_SITE_CONTENT, type PublicSiteContent } from "@/lib/public-site-content";

export const dynamic = "force-dynamic";

const PAGE_KEYS = ["about", "how-it-works", "strategies", "security", "faq", "contact", "terms", "privacy", "risk-disclosure"] as const;
const SOCIAL_KEYS = ["facebook", "instagram", "x", "linkedin", "youtube"] as const;
const LEGAL_KEYS = new Set(["terms", "privacy", "risk-disclosure"]);

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function validHttpsUrl(value: string) {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}
function mergeContent(raw: any): PublicSiteContent {
  const base = DEFAULT_PUBLIC_SITE_CONTENT;
  const brand = raw?.brand || {};
  const seo = raw?.seo || {};
  const pages = raw?.pages || {};
  return {
    brand: {
      ...base.brand,
      ...brand,
      social: { ...base.brand.social, ...(brand.social || {}) }
    },
    seo: { ...base.seo, ...seo },
    pages: Object.fromEntries(PAGE_KEYS.map((key) => [key, { ...base.pages[key], ...(pages[key] || {}) }])) as PublicSiteContent["pages"]
  };
}

function validateAndClean(raw: any): { content?: PublicSiteContent; error?: string } {
  const content = mergeContent(raw);
  const b = content.brand;
  const s = content.seo;
  if (!b.social || typeof b.social !== "object" || Array.isArray(b.social)) return { error: "Social profile settings are invalid." };
  const booleanKeys = ["publishCompanyDetails", "publishContactDetails", "publishRegulatoryDetails", "publishSocialLinks", "companyDetailsVerified", "contactDetailsVerified", "regulatoryDetailsVerified", "socialLinksVerified"];
  for (const key of booleanKeys) (b as any)[key] = (b as any)[key] === true;
  const allowedRegulatoryPositions = ["not_set", "not_licensed", "application_pending", "licensed", "other"];
  if (!allowedRegulatoryPositions.includes(b.regulatoryPosition)) return { error: "Select a valid regulatory position." };

  if (b.publishCompanyDetails) {
    if (!b.companyDetailsVerified || !text(b.legalEntityName, 180) || !text(b.registrationCountry, 100)) {
      return { error: "Confirm the company details and provide the legal entity name and registration country before publishing them." };
    }
  }
  if (b.publishContactDetails) {
    if (!b.contactDetailsVerified || (!text(b.supportEmail, 180) && !text(b.supportPhone, 60))) {
      return { error: "Confirm the contact details and provide at least one official support channel before publishing." };
    }
  }
  if (b.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.supportEmail)) {
    return { error: "Enter a valid support email address." };
  }
  if (b.publishRegulatoryDetails) {
    if (!b.regulatoryDetailsVerified || b.regulatoryPosition === "not_set") {
      return { error: "Confirm the regulatory details and select the accurate regulatory position before publishing." };
    }
    if (b.regulatoryPosition === "licensed" && (!text(b.regulator, 160) || !text(b.licenceNumber, 120))) {
      return { error: "A licensed status requires the regulator and licence number." };
    }
    if (b.regulatoryPosition === "application_pending" && !text(b.regulator, 160)) {
      return { error: "An application-pending status requires the relevant regulator." };
    }
  }
  if (b.publishSocialLinks) {
    if (!b.socialLinksVerified) return { error: "Confirm that the social links are official before publishing them." };
    const links = SOCIAL_KEYS.map((key) => text(b.social[key], 500)).filter(Boolean);
    if (!links.length || links.some((url) => !validHttpsUrl(url))) {
      return { error: "Add at least one valid HTTPS social profile URL before publishing." };
    }
  }

  for (const key of SOCIAL_KEYS) {
    const url = text(b.social[key], 500);
    if (!validHttpsUrl(url)) return { error: "Social profile links must use HTTPS URLs." };
    b.social[key] = url;
  }

  b.displayName = text(b.displayName, 80) || "ZYNTH";
  b.legalEntityName = text(b.legalEntityName, 180);
  b.registrationCountry = text(b.registrationCountry, 100);
  b.registrationNumber = text(b.registrationNumber, 120);
  b.businessAddress = text(b.businessAddress, 400);
  b.supportEmail = text(b.supportEmail, 180);
  b.supportPhone = text(b.supportPhone, 60);
  b.regulator = text(b.regulator, 160);
  b.licenceNumber = text(b.licenceNumber, 120);
  s.siteName = text(s.siteName, 80) || "ZYNTH";
  s.defaultTitle = text(s.defaultTitle, 160) || "ZYNTH — Structured Saving & Investment Platform";
  s.defaultDescription = text(s.defaultDescription, 320);

  for (const key of PAGE_KEYS) {
    const page = content.pages[key];
    page.title = text(page.title, 100);
    page.description = text(page.description, 240);
    page.body = text(page.body, 16000);
    page.published = page.published === true;
    page.reviewed = page.reviewed === true;
    if (page.published && (!page.title || !page.description || page.body.length < 40 || !page.reviewed)) {
      return { error: `Review the title, description and content for "${page.title || key}" before publishing it.` };
    }
    if (LEGAL_KEYS.has(key) && page.published && !page.reviewed) {
      return { error: `Legal review must be confirmed before publishing "${page.title || key}".` };
    }
  }

  return { content };
}

export async function GET() {
  const { supabase, user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const { data, error } = await supabase
    .from("zynth_public_site_content")
    .select("content, updated_at")
    .eq("id", true)
    .maybeSingle();
  if (error) {
    console.error("Public site content read failed", error);
    return NextResponse.json({ error: "Unable to load public site settings." }, { status: 503 });
  }
  return NextResponse.json({ content: mergeContent(data?.content || DEFAULT_PUBLIC_SITE_CONTENT), updatedAt: data?.updated_at || null });
}

export async function PATCH(request: Request) {
  const { supabase, user } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.content || typeof body.content !== "object") {
    return NextResponse.json({ error: "A valid public site content document is required." }, { status: 400 });
  }
  if (JSON.stringify(body.content).length > 180000) {
    return NextResponse.json({ error: "The public content exceeds the allowed size." }, { status: 413 });
  }
  const result = validateAndClean(body.content);
  if (!result.content) return NextResponse.json({ error: result.error || "Invalid public site content." }, { status: 400 });

  const { data, error } = await supabase
    .from("zynth_public_site_content")
    .upsert({
      id: true,
      content: result.content,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    }, { onConflict: "id" })
    .select("content, updated_at")
    .single();

  if (error) {
    console.error("Public site content update failed", error);
    return NextResponse.json({ error: "Unable to save public site settings. Check administrator permissions and try again." }, { status: 503 });
  }
  return NextResponse.json({ ok: true, content: mergeContent(data.content), updatedAt: data.updated_at });
}
