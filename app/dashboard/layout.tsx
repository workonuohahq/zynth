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

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (!user) {\n    if (authError?.message === "SECURITY_VALIDATION_UNAVAILABLE") redirect("/pwa-boot?reason=validation_unavailable&next=%2Fdashboard");\n    redirect(authError?.message === "SESSION_REPLACED" ? "/login?reason=session_replaced" : "/login");\n  }

  const { data: profile } = await supabase
    .from("users")
    .select("account_status")
    .eq("id", user.id)
    .single();

  if (profile?.account_status === "suspended" || profile?.account_status === "deactivated") {
    redirect("/account-disabled");
  }

  const { data: emailStatus } = await supabase.rpc("zynth_get_email_verification_status", { p_user_id: user.id });
  if (emailStatus?.verified === false) {
    redirect("/auth/verification-required");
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
