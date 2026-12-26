import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DashboardNav from "@/components/dashboard-nav";
import NotificationBell from "@/components/notification-bell";
import ThemeSwitcher from "@/components/theme-switcher";
import SupportLauncher from "@/components/support-launcher";
import PwaWorkspaceGate from "@/components/pwa-workspace-gate";
import AppLockGate from "@/components/app-lock-gate";
import PwaFetchBridge from "@/components/pwa-fetch-bridge";
import PushNotificationManager from "@/components/push-notification-manager";

export const metadata: Metadata = {
  title: "Private dashboard",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } }
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (!user) {
    if (authError?.message === "SECURITY_VALIDATION_UNAVAILABLE") redirect("/pwa-boot?reason=validation_unavailable&next=%2Fdashboard");
    redirect(authError?.message === "SESSION_REPLACED" ? "/login?reason=session_replaced" : "/login");
  }

  const { data: profile } = await supabase
    .from("users")
    .select("account_status")
    .eq("id", user.id)
    .single();

  if (profile?.account_status === "suspended" || profile?.account_status === "deactivated") {
    redirect("/account-disabled");
  }

  return (
    <PwaWorkspaceGate>
      <AppLockGate userId={user.id}>
      <PwaFetchBridge />
      <PushNotificationManager />
      <div className="dashboard-frame">
        <DashboardNav />
        <NotificationBell />
        <ThemeSwitcher />
        <SupportLauncher />
        <main className="dashboard-main">{children}</main>
      </div>
      </AppLockGate>
    </PwaWorkspaceGate>
  );
}
