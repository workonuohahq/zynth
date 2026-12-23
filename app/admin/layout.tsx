import PushNotificationManager from "@/components/push-notification-manager";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PushNotificationManager />
      {children}
    </>
  );
}
