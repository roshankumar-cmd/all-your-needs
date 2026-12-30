import { requireMainAdmin } from "@/lib/auth";
import { getAllHomepageUpdates } from "@/lib/queries/site";
import { WhatsNewManager } from "@/components/admin/whats-new-manager";

export const dynamic = "force-dynamic";

export default async function AdminWhatsNewPage() {
  await requireMainAdmin();
  const items = await getAllHomepageUpdates();

  return <WhatsNewManager initialItems={items} />;
}
