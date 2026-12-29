import { SiteManager } from "@/components/admin/site-manager";
import { requireMainAdmin } from "@/lib/auth";
import {
  getAllTeamMembers,
  getContactMessages,
  getSiteSettings,
} from "@/lib/queries/site";

export const dynamic = "force-dynamic";

export default async function AdminSitePage() {
  await requireMainAdmin();

  const [settings, team, messagesResult] = await Promise.all([
    getSiteSettings(),
    getAllTeamMembers(),
    getContactMessages(),
  ]);

  return (
    <SiteManager
      initialSettings={settings}
      initialTeam={team}
      initialMessages={messagesResult.messages}
      totalMessageCount={messagesResult.totalCount}
      totalUnreadCount={messagesResult.unreadCount}
    />
  );
}
