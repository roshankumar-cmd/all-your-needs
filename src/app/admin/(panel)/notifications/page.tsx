import { requireMainAdmin } from "@/lib/auth";
import { getAllNotifications } from "@/lib/queries/site";
import { getDirectoryOverview } from "@/lib/queries/student";
import { NotificationsManager } from "@/components/admin/notifications-manager";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireMainAdmin();
  const [items, { branches, semesters }] = await Promise.all([
    getAllNotifications(),
    getDirectoryOverview(),
  ]);

  return (
    <NotificationsManager
      initialItems={items}
      branches={branches}
      semesters={semesters}
    />
  );
}
