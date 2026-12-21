import { StorageHygieneManager } from "@/components/admin/storage-hygiene-manager";
import { scanStorageHygieneAction } from "@/lib/actions/admin";
import { requireMainAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminStoragePage() {
  await requireMainAdmin();
  const report = await scanStorageHygieneAction();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Storage Hygiene</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Track your 1 GB Supabase Storage usage and safely clear leftover files from rejected or replaced uploads.
        </p>
      </div>
      <StorageHygieneManager initialReport={report} />
    </div>
  );
}
