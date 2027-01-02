import { requireMainAdmin } from "@/lib/auth";
import { isWebPushConfigured } from "@/lib/push";
import {
  getAllNotifications,
  getPushSubscriberCount,
  getPushSubscribers,
} from "@/lib/queries/site";
import { getDirectoryOverview } from "@/lib/queries/student";
import { NotificationsManager } from "@/components/admin/notifications-manager";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireMainAdmin();
  const [items, { branches, semesters }, subscriberCount, subscribers] =
    await Promise.all([
      getAllNotifications(),
      getDirectoryOverview(),
      getPushSubscriberCount(),
      getPushSubscribers(),
    ]);

  return (
    <NotificationsManager
      initialItems={items}
      branches={branches}
      semesters={semesters}
      webPushConfigured={isWebPushConfigured()}
      subscriberCount={subscriberCount}
      subscribers={subscribers}
    />
  );
}
