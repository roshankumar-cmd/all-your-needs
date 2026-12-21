import { notFound } from "next/navigation";
import { AnnouncementsView } from "@/components/student/announcements-view";
import { getAnnouncements, getStudentContext } from "@/lib/queries/student";

export const dynamic = "force-dynamic";

export default async function AnnouncementsPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const announcements = await getAnnouncements(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Announcements</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Important updates, notices, schedule changes, and circulars for your batch.
        </p>
      </div>
      <AnnouncementsView announcements={announcements} />
    </div>
  );
}
