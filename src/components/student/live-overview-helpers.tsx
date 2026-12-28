"use client";

import Link from "next/link";
import { ArrowRight, Megaphone } from "lucide-react";
import { useIstClock } from "@/lib/use-ist-clock";
import { formatShortDate } from "@/lib/utils";
import type { Announcement } from "@/types/database";

export function LiveOverviewDate({
  renderedAt,
  subjectCount,
}: {
  renderedAt: string;
  subjectCount: number;
}) {
  const { today } = useIstClock(renderedAt);
  return (
    <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
      {formatShortDate(today)} · {subjectCount} active subjects
    </p>
  );
}

export function PinnedAnnouncementBanner({
  announcements,
  basePath,
  renderedAt,
}: {
  announcements: Announcement[];
  basePath: string;
  renderedAt: string;
}) {
  const { today } = useIstClock(renderedAt);

  const active = announcements.filter(
    (a) => (!a.expires_on || a.expires_on >= today) && (a.is_pinned || a.priority === "urgent")
  );
  // Prioritize urgent notices ahead of pinned non-urgent notices
  const notice = active.find((a) => a.priority === "urgent") ?? active[0];
  if (!notice) return null;

  return (
    <Link
      href={`${basePath}/announcements?item=${encodeURIComponent(notice.id)}`}
      className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-muted)]"
      style={{
        borderColor:
          notice.priority === "urgent"
            ? "color-mix(in srgb, var(--status-danger) 40%, var(--border))"
            : "var(--accent-border)",
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Megaphone
          className="h-4 w-4 shrink-0"
          style={{
            color: notice.priority === "urgent" ? "var(--status-danger)" : "var(--status-warn)",
          }}
        />
        <span className="truncate text-sm font-medium">{notice.title}</span>
      </div>
      <span
        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium"
        style={{ color: "var(--accent)" }}
      >
        Read notice
        <ArrowRight className="h-3 w-3" />
      </span>
    </Link>
  );
}
