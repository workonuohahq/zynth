import "./globals.css";
import "./zynth-motion.css";
import "./zynth-christmas.css";
import "@/components/app-lock.css";
import "./dashboard/dashboard-features.css";
import "./zynth-notifications.css";
import "./../components/security-center.css";
import "./strategy-intelligence.css";
import ZynthNotifications from "@/components/zynth-notifications";
import ZynthChristmasExperience from "@/components/zynth-christmas-experience";
import PwaServiceWorker from "@/components/pwa-service-worker";
import type { Metadata, Viewport } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  title: "ZYNTH — Strategy Performance Platform",
  description: "Investor portfolios, strategy performance and controlled daily settlement.",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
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
  return <html lang="en" suppressHydrationWarning><head><Script id="zynth-theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{__html:'try{var savedTheme=localStorage.getItem("zynth-theme");document.documentElement.dataset.theme=savedTheme==="light"?"light":"dark"}catch(_){document.documentElement.dataset.theme="dark"}'}} /></head><body>{children}<ZynthChristmasExperience /><PwaServiceWorker /><ZynthNotifications /></body></html>;
}
