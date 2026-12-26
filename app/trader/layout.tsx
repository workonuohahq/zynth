import type { Metadata } from "next";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import DashboardNav from "@/components/dashboard-nav";
import NotificationBell from "@/components/notification-bell";
import ThemeSwitcher from "@/components/theme-switcher";
import PwaWorkspaceGate from "@/components/pwa-workspace-gate";
import PwaFetchBridge from "@/components/pwa-fetch-bridge";
import PushNotificationManager from "@/components/push-notification-manager";

export const metadata: Metadata = {
 title: "Private trader workspace",
 robots: { index: false, follow: false, googleBot: { index: false, follow: false } }
};

export default async function TraderLayout({children}:{children:React.ReactNode}){
 const s=await createSupabaseServerClient();
 const {data:{user}}=await s.auth.getUser();
 if(!user)redirect("/login");
 const [{data:profile},{data:rolesData}]=await Promise.all([
  s.from("users").select("account_status").eq("id",user.id).maybeSingle(),
  s.rpc("zynth_get_my_roles",{p_user_id:user.id})
 ]);
 if(profile?.account_status==="suspended"||profile?.account_status==="deactivated")redirect("/account-disabled");
 const roles=Array.isArray(rolesData)?rolesData:[];
 if(profile?.account_status!=="active"||(!roles.includes("trader")&&!roles.includes("admin")))redirect("/dashboard");
 return <PwaWorkspaceGate><PwaFetchBridge/><PushNotificationManager/><div className="dashboard-frame"><DashboardNav/><NotificationBell/><ThemeSwitcher/><main className="dashboard-main">{children}</main></div></PwaWorkspaceGate>;
}
