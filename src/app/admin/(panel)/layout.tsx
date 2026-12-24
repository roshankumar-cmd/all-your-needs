import { AdminShell } from "@/components/admin/admin-shell";
import { getPendingApprovalsCount, requireAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
    const supabase = await createServerSupabaseClient();
    const [pendingTotal, messagesRes] = await Promise.all([
      getPendingApprovalsCount(),
      supabase
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false),
    ]);
    pendingCount = pendingTotal;
    unreadMessagesCount = messagesRes.count ?? 0;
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

