import type { MetadataRoute } from "next";

const siteUrl = "https://zynth.devs.surf";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/"],
        // Keep authenticated workspaces and private APIs out of crawler queues.
        // Public utility routes are allowed to be crawled so their noindex
        // metadata can be observed and respected by search engines.
        disallow: ["/admin", "/dashboard", "/trader", "/api"]
      }
    ],
    sitemap: `${siteUrl}/sitemap.xml`
  };
}
