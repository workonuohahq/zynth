import "./globals.css";
import "./public-site.css";
import "./zynth-motion.css";
import "./zynth-christmas.css";
import "@/components/app-lock.css";
import "./dashboard/dashboard-features.css";
import "./zynth-notifications.css";
import "./../components/security-center.css";
import "./strategy-intelligence.css";
import ZynthNotifications from "@/components/zynth-notifications";
import ZynthTrafficTracker from "@/components/zynth-traffic-tracker";
import ZynthChristmasExperience from "@/components/zynth-christmas-experience";
import PwaServiceWorker from "@/components/pwa-service-worker";
import type { Metadata, Viewport } from "next";
import Script from "next/script";

const siteUrl = "https://zynth.devs.surf";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "ZYNTH",
  title: {
    default: "ZYNTH — Structured Saving & Investment Platform",
    template: "%s | ZYNTH"
  },
  description: "Explore ZYNTH, a digital platform for structured saving cycles, portfolio visibility and secure account management.",
  openGraph: {
    type: "website",
    siteName: "ZYNTH",
    title: "ZYNTH — Structured Saving & Investment Platform",
    description: "Explore ZYNTH, a digital platform for structured saving cycles, portfolio visibility and secure account management.",
    images: [{ url: "/icons/zynth-icon.svg", alt: "ZYNTH" }]
  },
  twitter: {
    card: "summary",
    title: "ZYNTH — Structured Saving & Investment Platform",
    description: "Explore ZYNTH, a digital platform for structured saving cycles, portfolio visibility and secure account management.",
    images: ["/icons/zynth-icon.svg"]
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 }
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/zynth-icon.svg",
    apple: "/apple-icon"
  },
  appleWebApp: {
    capable: true,
    title: "ZYNTH",
    statusBarStyle: "black-translucent"
  }
};

export const viewport: Viewport = {
  themeColor: "#0b0d0f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head><Script id="zynth-theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{__html:'try{var savedTheme=localStorage.getItem("zynth-theme");document.documentElement.dataset.theme=savedTheme==="light"?"light":"dark"}catch(_){document.documentElement.dataset.theme="dark"}'}} /></head><body>{children}<ZynthTrafficTracker /><ZynthChristmasExperience /><PwaServiceWorker /><ZynthNotifications /></body></html>;
}
