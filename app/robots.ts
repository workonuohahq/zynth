import type { MetadataRoute } from "next";

const siteUrl = "https://zynth.devs.surf";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/"],
        disallow: [
          "/admin",
          "/dashboard",
          "/trader",
          "/api",
          "/login",
          "/install",
          "/pwa-boot",
          "/account-disabled",
          "/join/zpa"
        ]
      }
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl
  };
}
