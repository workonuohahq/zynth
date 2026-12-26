import type { MetadataRoute } from "next";

const siteUrl = "https://zynth.devs.surf";

/**
 * Only include verified, public, canonical routes here.
 * Authenticated workspaces and utility flows are intentionally excluded.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      changeFrequency: "weekly",
      priority: 1
    }
  ];
}
