import { AdminShell } from "@/components/admin/admin-shell";
import { getAdminBadgeCounts, requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await requireAdmin();
  let pendingCount = 0;
  let unreadMessagesCount = 0;

  if (admin.profile.role === "main_admin") {
    const counts = await getAdminBadgeCounts();
    pendingCount = counts.pendingApprovals;
    unreadMessagesCount = counts.unreadContacts;
  }

  return (
    <AdminShell
      profile={admin.profile}
      pendingCount={pendingCount}
      unreadMessagesCount={unreadMessagesCount}
    >
      {children}
    </AdminShell>
  );
}

