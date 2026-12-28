import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ClipboardList, FileText, Megaphone, Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { LocalCheck } from "@/components/ui/local-check";
import { UpdateNote } from "@/components/ui/update-note";
import {
  getAnnouncements,
  getAssignments,
  getClassNotes,
  getDailyUpdates,
  getOpportunities,
  getStudentContext,
} from "@/lib/queries/student";
import { OPPORTUNITY_TYPE_LABELS } from "@/lib/constants";
import {
  buildStudentHref,
  formatShortDate,
  getDueMeta,
  getTodayISO,
  getTomorrowISO,
} from "@/lib/utils";

export const revalidate = 300;

export default async function StudentDashboardPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const [daily, notes, assignments, opportunities, announcements] = await Promise.all([
    getDailyUpdates(ctx),
    getClassNotes(ctx),
    getAssignments(ctx),
    getOpportunities(ctx),
    getAnnouncements(ctx),
  ]);

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();

  const todayUpdates = daily.filter((d) => d.update_date === today);
  const displayUpdates = todayUpdates.length > 0 ? todayUpdates : daily.slice(0, 3);
  const isShowingFallbackDate = todayUpdates.length === 0 && daily.length > 0;

  const todayNotes = notes.filter((n) => n.topic_date === today);
  const displayNotes = todayNotes.length > 0 ? todayNotes : notes.slice(0, 2);

  const findAttachedNote = (subjectId: string, updateDate: string) => {
    const matching = notes.filter(
      (n) =>
        n.subject_id === subjectId &&
        n.topic_date === updateDate &&
        (n.documents?.length ?? 0) > 0
    );
    if (matching.length === 0) return null;
    return matching.find((n) => !n.is_chapter_complete) ?? matching[0];
  };

  const homeworkItems = daily.filter(
    (d) =>
      d.homework_text &&
      (d.homework_due_date === today ||
        d.homework_due_date === tomorrow ||
        d.update_date === today)
  );
  const urgentAssignments = assignments
    .filter((a) => getDueMeta(a.due_at).tone !== "closed")
    .slice(0, 3);
  const openOpportunities = opportunities
    .filter((o) => !o.registration_deadline || getDueMeta(o.registration_deadline).tone !== "closed")
    .slice(0, 2);
  const pinnedAnnouncements = announcements
    .filter((a) => (!a.expires_on || a.expires_on >= today) && (a.is_pinned || a.priority === "urgent"))
    .slice(0, 1);

  return (
    <div className="space-y-8">
      {/* Header summary */}
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs font-medium uppercase" style={{ color: "var(--accent)" }}>
            {ctx.branch.name} · {ctx.semester.label}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Today&apos;s Overview
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            {formatShortDate(today)} · {ctx.subjects.length} active subjects
          </p>
        </div>
      </div>

      {!ctx.semester.is_active && (
        <div
          role="status"
          className="surface-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
          style={{
            borderColor: "var(--accent-border)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          <p className="font-medium">
            {ctx.branch.short_label} · {ctx.semester.label} is coming soon — notes and updates will appear here once this semester starts.
          </p>
        </div>
      )}

      {pinnedAnnouncements.map((notice) => (
        <Link
          key={notice.id}
          href={`${basePath}/announcements`}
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
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium" style={{ color: "var(--accent)" }}>
            Read notice
            <ArrowRight className="h-3 w-3" />
          </span>
        </Link>
      ))}

      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        {/* Main column: Today's Class Overview + Notes */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="min-w-0 space-y-3">
            <h2 className="text-base font-semibold tracking-tight">
              {isShowingFallbackDate ? "Latest Class Overviews" : "Today's Class Overview"}
            </h2>

            {displayUpdates.length === 0 ? (
              <div className="surface-card px-5 py-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
                No class overview has been posted yet for {ctx.branch.short_label} Sem {ctx.semester.number}.
              </div>
            ) : (
              <div className="grid min-w-0 gap-3">
                {displayUpdates.map((item) => {
                  const attachedNote = findAttachedNote(item.subject_id, item.update_date);
                  const fileCount = attachedNote?.documents?.length ?? 0;
                  const hasHomework = Boolean(item.homework_text && item.homework_text.trim());

                  return (
                    <article key={item.id} className="surface-card min-w-0 overflow-hidden p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="accent">{item.subject?.short_name ?? "Subject"}</Badge>
                            {item.update_date !== today && (
                              <Badge tone="neutral" className="font-mono">
                                {formatShortDate(item.update_date)}
                              </Badge>
                            )}
                          </div>
                          {item.class_overview && (
                            <p className="mt-2.5 break-words text-sm leading-relaxed">
                              {item.class_overview}
                            </p>
                          )}
                        </div>
                        {(attachedNote || hasHomework) && (
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            {attachedNote && (
                              <Link
                                href={`${basePath}/notes?note=${attachedNote.id}`}
                                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--surface-muted)]"
                                style={{
                                  borderColor: "var(--accent-border)",
                                  backgroundColor: "var(--accent-soft)",
                                  color: "var(--accent)",
                                }}
                              >
                                <Paperclip className="h-3 w-3 shrink-0" />
                                <span>{fileCount > 1 ? `Notes (${fileCount})` : "View note"}</span>
                                <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                              </Link>
                            )}
                            {hasHomework && (
                              <Link
                                href={`${basePath}/homework?hw=${item.id}`}
                                className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--surface-muted)]"
                                style={{
                                  borderColor: "var(--accent-border)",
                                  backgroundColor: "var(--accent-soft)",
                                  color: "var(--accent)",
                                }}
                              >
                                <ClipboardList className="h-3 w-3 shrink-0" />
                                <span>View homework</span>
                                <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                      {item.highlights && (
                        <p
                          className="mt-2 rounded-lg border px-3 py-1.5 text-xs"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            borderColor: "var(--accent-border)",
                            color: "var(--accent)",
                          }}
                        >
                          {item.highlights}
                        </p>
                      )}
                      <UpdateNote note={item.update_note} compact />
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
                <FileText className="h-4 w-4" style={{ color: "var(--accent)" }} />
                {todayNotes.length > 0 ? "Today's Class Notes" : "Recent Class Notes"}
              </h2>
              <Link
                href={`${basePath}/notes`}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Browse archive <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {displayNotes.length === 0 ? (
              <div className="surface-card px-5 py-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
                No class notes uploaded yet.
              </div>
            ) : (
              <div className="grid min-w-0 gap-3">
                {displayNotes.map((note) => (
                  <article key={note.id} className="surface-card min-w-0 overflow-hidden p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{note.subject?.short_name ?? "Subject"}</Badge>
                      <Badge tone="neutral" className="font-mono">
                        {formatShortDate(note.topic_date)}
                      </Badge>
                    </div>
                    <h3 className="mt-2 break-words text-sm font-semibold">{note.title}</h3>
                    {note.summary && (
                      <p className="mt-1 break-words text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>
                        {note.summary}
                      </p>
                    )}
                    <UpdateNote note={note.update_note} compact />
                    <AttachmentList documents={note.documents} />
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right rail: Tomorrow's Homework + Urgent Assignments */}
        <aside className="min-w-0 space-y-6">
          <section className="surface-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight">Today &amp; Tomorrow&apos;s Homework</h2>
              <Link
                href={`${basePath}/homework`}
                className="text-xs font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                View all
              </Link>
            </div>

            {homeworkItems.length === 0 ? (
              <p className="mt-3 text-xs" style={{ color: "var(--fg-muted)" }}>
                No homework due today or tomorrow yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {homeworkItems.map((hw) => (
                  <li
                    key={hw.id}
                    className="rounded-lg border p-3"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <Badge tone="accent">{hw.subject?.short_name ?? "Subject"}</Badge>
                    <p className="mt-1.5 text-xs leading-relaxed">{hw.homework_text}</p>
                    <div className="mt-2">
                      <LocalCheck storageKey={`ayn:hw:${hw.id}`} label="Mark done" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight">Upcoming Assignments</h2>
              <Link
                href={`${basePath}/assignments`}
                className="text-xs font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                View all
              </Link>
            </div>

            {urgentAssignments.length === 0 ? (
              <p className="mt-3 text-xs" style={{ color: "var(--fg-muted)" }}>
                No pending assignments right now.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {urgentAssignments.map((a) => {
                  const due = getDueMeta(a.due_at);
                  return (
                    <li
                      key={a.id}
                      className="rounded-lg border p-3"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-[11px] font-medium" style={{ color: "var(--accent)" }}>
                          {a.subject?.short_name}
                        </span>
                        <Badge tone={due.tone === "urgent" ? "danger" : due.tone === "soon" ? "warn" : "neutral"}>
                          {due.label}
                        </Badge>
                      </div>
                      <Link
                        href={`${basePath}/assignments`}
                        className="mt-1 block text-xs font-semibold hover:underline"
                      >
                        {a.title}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                        Last date: {formatShortDate(a.due_at)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {openOpportunities.length > 0 && (
            <section className="surface-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-tight">
                  Upcoming Opportunities
                </h2>
                <Link
                  href={`${basePath}/opportunities`}
                  className="text-xs font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  View all
                </Link>
              </div>
              <ul className="mt-3 space-y-3">
                {openOpportunities.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-lg border p-3"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <Badge tone="accent">
                        {OPPORTUNITY_TYPE_LABELS[o.opportunity_type]}
                      </Badge>
                      {o.registration_deadline && (
                        <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                          {getDueMeta(o.registration_deadline).label}
                        </span>
                      )}
                    </div>
                    <Link
                      href={`${basePath}/opportunities`}
                      className="mt-1.5 block text-xs font-semibold hover:underline"
                    >
                      {o.title}
                    </Link>
                    {o.prize_pool && (
                      <p className="mt-0.5 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                        {o.prize_pool}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

