import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_PUBLIC_SITE_CONTENT } from "@/lib/public-site-content";

export type PublicSiteProjection = {
  brand?: {
    displayName?: string;
    legalEntityName?: string;
    registrationCountry?: string;
    registrationNumber?: string;
    businessAddress?: string;
    supportEmail?: string;
    supportPhone?: string;
    regulatoryPosition?: string;
    regulator?: string;
    licenceNumber?: string;
    social?: Record<string, string>;
  };
  seo?: { siteName?: string; defaultTitle?: string; defaultDescription?: string };
  pages?: Record<string, { title?: string; description?: string; body?: string; published?: boolean }>;
};

export async function getPublicSiteContent(): Promise<PublicSiteProjection> {
  try {
    const supabase = await createSupabaseServerClient({ skipSingleDeviceCheck: true });
    const { data, error } = await supabase.from("zynth_public_site_publication").select("content").eq("id", true).maybeSingle();
    if (error || !data?.content) {
      return {
        brand: { displayName: "ZYNTH" },
        seo: DEFAULT_PUBLIC_SITE_CONTENT.seo,
        pages: {}
      };
    }
    return data.content as PublicSiteProjection;
  } catch {
    return {
      brand: { displayName: "ZYNTH" },
      seo: DEFAULT_PUBLIC_SITE_CONTENT.seo,
      pages: {}
    };
  }
}
