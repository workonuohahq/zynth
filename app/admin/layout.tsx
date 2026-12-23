import PushNotificationManager from "@/components/push-notification-manager";
import { getAdminContext } from "@/lib/admin/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await getAdminContext();
  return (
    <>
      {user ? <PushNotificationManager /> : null}
      {children}
    </>
  );
}
