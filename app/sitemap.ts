import type { MetadataRoute } from "next";
import { getPublicSiteContent } from "@/lib/public-site-server";

const siteUrl = "https://zynth.devs.surf";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await getPublicSiteContent();
  const pages = Object.entries(site.pages || {})
    .filter(([slug, page]) => Boolean(page?.published && page?.title && page?.body))
    .map(([slug]) => ({
      url: `${siteUrl}/${slug}`,
      changeFrequency: "monthly" as const,
      priority: slug === "about" || slug === "how-it-works" ? 0.8 : 0.6
    }));

  return [
    { url: siteUrl, changeFrequency: "weekly", priority: 1 },
    ...pages
  ];
}
