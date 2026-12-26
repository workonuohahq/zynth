import type { Metadata } from "next";
import PushNotificationManager from "@/components/push-notification-manager";
import { getAdminContext } from "@/lib/admin/auth";

export const metadata: Metadata = {
  title: "Administration",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } }
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await getAdminContext();
  return (
    <>
      {user ? <PushNotificationManager /> : null}
      {children}
    </>
  );
}
