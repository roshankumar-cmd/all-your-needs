import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { canAdminSeeEntitySection, getAdminBadgeCounts, requireAdmin } from "@/lib/auth";
import type { ContentEntityType } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Panel — All Your Needs",
  robots: { index: false, follow: false },
};

const ALL_CONTENT_ENTITY_TYPES: ContentEntityType[] = [
  "daily_updates",
  "class_notes",
  "assignments",
  "syllabus_topics",
  "important_questions",
  "exams",
  "opportunities",
  "announcements",
];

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

  const allowedEntityTypes = ALL_CONTENT_ENTITY_TYPES.filter((type) =>
    canAdminSeeEntitySection(admin, type)
  );

  return (
    <AdminShell
      profile={admin.profile}
      allowedEntityTypes={allowedEntityTypes}
      pendingCount={pendingCount}
      unreadMessagesCount={unreadMessagesCount}
    >
      {children}
    </AdminShell>
  );
}
