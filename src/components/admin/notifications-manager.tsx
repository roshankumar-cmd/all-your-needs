"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Monitor,
  Pencil,
  Pin,
  Plus,
  Send,
  Smartphone,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  createNotificationAction,
  deleteNotificationAction,
  sendPushForNotificationAction,
  toggleNotificationActiveAction,
  toggleNotificationPinAction,
  updateNotificationAction,
} from "@/lib/actions/site";
import type { PushSubscriberDevice } from "@/lib/queries/site";
import type {
  Branch,
  CustomNotification,
  CustomNotificationBadge,
  Semester,
} from "@/types/database";

const BADGE_OPTIONS: { value: CustomNotificationBadge; label: string }[] = [
  { value: "NOTICE", label: "Notice" },
  { value: "URGENT", label: "Urgent" },
  { value: "EXAM", label: "Exam" },
  { value: "NOTES", label: "Notes" },
  { value: "UPDATE", label: "Update" },
  { value: "EVENT", label: "Event" },
];

function getBadgeStyle(badge: CustomNotificationBadge): React.CSSProperties {
  if (badge === "URGENT" || badge === "EXAM") {
    return {
      backgroundColor: "var(--status-warn-bg)",
      color: "var(--status-warn)",
      border: "1px solid color-mix(in srgb, var(--status-warn) 28%, transparent)",
    };
  }
  if (badge === "UPDATE") {
    return {
      backgroundColor: "var(--status-success-bg)",
      color: "var(--status-success)",
      border: "1px solid color-mix(in srgb, var(--status-success) 28%, transparent)",
    };
  }
  return {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent)",
    border: "1px solid var(--accent-border)",
  };
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function parseDeviceLabel(ua: string | null): {
  platform: string;
  browser: string;
  isMobile: boolean;
} {
  const raw = ua ?? "";
  let platform = "Unknown device";
  let isMobile = false;
  if (/android/i.test(raw)) {
    platform = "Android";
    isMobile = true;
  } else if (/iphone/i.test(raw)) {
    platform = "iPhone";
    isMobile = true;
  } else if (/ipad/i.test(raw)) {
    platform = "iPad";
    isMobile = true;
  } else if (/windows/i.test(raw)) {
    platform = "Windows";
  } else if (/mac os x|macintosh/i.test(raw)) {
    platform = "macOS";
  } else if (/linux/i.test(raw)) {
    platform = "Linux";
  }

  let browser = "Browser";
  if (/edg\//i.test(raw) || /edga\//i.test(raw)) browser = "Edge";
  else if (/opr\//i.test(raw) || /opera/i.test(raw)) browser = "Opera";
  else if (/samsungbrowser/i.test(raw)) browser = "Samsung Internet";
  else if (/firefox|fxios/i.test(raw)) browser = "Firefox";
  else if (/chrome|crios/i.test(raw)) browser = "Chrome";
  else if (/safari/i.test(raw)) browser = "Safari";

  return { platform, browser, isMobile };
}

export function NotificationsManager({
  initialItems,
  branches,
  semesters,
  webPushConfigured,
  subscriberCount,
  subscribers = [],
}: {
  initialItems: CustomNotification[];
  branches: Branch[];
  semesters: Semester[];
  webPushConfigured: boolean;
  subscriberCount: number;
  subscribers?: PushSubscriberDevice[];
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [badge, setBadge] = useState<CustomNotificationBadge>("NOTICE");
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [semesterId, setSemesterId] = useState<string>("");
  const [linkUrl, setLinkUrl] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [expiresOn, setExpiresOn] = useState("");
  const [sendPush, setSendPush] = useState(false);
  const [showDevices, setShowDevices] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  const branchById = useMemo(
    () => new Map(branches.map((b) => [b.id, b])),
    [branches]
  );
  const semById = useMemo(
    () => new Map(semesters.map((s) => [s.id, s])),
    [semesters]
  );

  const formatAudience = (
    branchIds: string[] | null,
    semId: string | null
  ): string => {
    const matchedBranches = (branchIds ?? [])
      .map((id) => branchById.get(id))
      .filter((b): b is Branch => Boolean(b));
    const branchLabel =
      matchedBranches.length === 0 || matchedBranches.length >= branches.length
        ? "All Branches"
        : matchedBranches.map((b) => b.short_label).join(", ");
    const sem = semId ? semById.get(semId) : undefined;
    if (branchLabel === "All Branches" && !sem) return "All Students";
    if (!sem) return `${branchLabel} · All Semesters`;
    return `${branchLabel} · Sem ${sem.number}`;
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setMessage("");
    setBadge("NOTICE");
    setSelectedBranchIds([]);
    setSemesterId("");
    setLinkUrl("");
    setIsPinned(false);
    setIsActive(true);
    setExpiresOn("");
    setSendPush(false);
  };

  const startEdit = (item: CustomNotification) => {
    setEditingId(item.id);
    setTitle(item.title);
    setMessage(item.message ?? "");
    setBadge(item.badge);
    setSelectedBranchIds(item.branch_ids ?? []);
    setSemesterId(item.semester_id ?? "");
    setLinkUrl(item.link_url ?? "");
    setIsPinned(item.is_pinned);
    setIsActive(item.is_active);
    setExpiresOn(item.expires_on ?? "");
    setSendPush(false);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleBranch = (id: string) => {
    setSelectedBranchIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const normalizedBranchIds =
      selectedBranchIds.length === 0 ||
      selectedBranchIds.length >= branches.length
        ? null
        : selectedBranchIds;

    const payload = {
      title,
      message,
      badge,
      branch_ids: normalizedBranchIds,
      semester_id: semesterId || null,
      link_url: linkUrl,
      is_pinned: isPinned,
      is_active: isActive,
      expires_on: expiresOn,
      send_push: !editingId && webPushConfigured && sendPush,
    };

    try {
      const res = editingId
        ? await updateNotificationAction(editingId, payload)
        : await createNotificationAction(payload);
      if (!res.ok) {
        setFeedback({ tone: "danger", text: res.message });
        return;
      }
      setFeedback({ tone: "success", text: res.message });
      resetForm();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSendPush = async (item: CustomNotification) => {
    const audience = formatAudience(item.branch_ids, item.semester_id);
    const promptText = item.push_sent_at
      ? `Re-send phone push notification "${item.title}" to ${audience}?`
      : `Send phone push notification "${item.title}" to ${audience}?`;
    if (!window.confirm(promptText)) return;

    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await sendPushForNotificationAction(item.id);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (item: CustomNotification) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await toggleNotificationPinAction(item.id, !item.is_pinned);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (item: CustomNotification) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await toggleNotificationActiveAction(item.id, !item.is_active);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: CustomNotification) => {
    if (!window.confirm(`Delete notification "${item.title}"?`)) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await deleteNotificationAction(item.id);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        if (editingId === item.id) resetForm();
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const liveAudienceLabel = formatAudience(
    selectedBranchIds.length === 0 || selectedBranchIds.length >= branches.length
      ? null
      : selectedBranchIds,
    semesterId || null
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <h1 className="text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
        </div>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Send 100% custom, targeted notifications to the homepage bell and
          phone Web Push. Uploading Notes, Overview, or Exams never sends
          automatic notifications.
        </p>
      </div>

      {/* Web Push Status Banner + Collapsible Subscribed Devices */}
      <div
        className="overflow-hidden rounded-lg border text-xs"
        style={{
          borderColor: webPushConfigured
            ? "color-mix(in srgb, var(--status-success) 30%, transparent)"
            : "var(--border)",
          backgroundColor: webPushConfigured
            ? "var(--status-success-bg)"
            : "var(--surface-muted)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Smartphone
              className="h-4 w-4 shrink-0"
              style={{
                color: webPushConfigured
                  ? "var(--status-success)"
                  : "var(--fg-muted)",
              }}
            />
            <span className="font-medium">
              {webPushConfigured
                ? `Phone Web Push Ready · ${subscriberCount} subscribed ${subscriberCount === 1 ? "device" : "devices"}`
                : "Phone Web Push not configured yet"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {webPushConfigured && subscribers.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowDevices((prev) => !prev)}
                aria-expanded={showDevices}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90"
                style={{
                  borderColor: "color-mix(in srgb, var(--status-success) 35%, transparent)",
                  backgroundColor: "var(--surface)",
                  color: "var(--fg)",
                }}
              >
                <span>{showDevices ? "Hide devices" : "View devices"}</span>
                <ChevronDown
                  className="h-3.5 w-3.5 transition-transform duration-200"
                  style={{
                    transform: showDevices ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                />
              </button>
            ) : (
              <span style={{ color: "var(--fg-muted)" }}>
                {webPushConfigured
                  ? "Push only sends when you check the box or click Send Push."
                  : "Add NEXT_PUBLIC_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY in Vercel to enable."}
              </span>
            )}
          </div>
        </div>

        {showDevices && subscribers.length > 0 && (() => {
          const groupCounts = new Map<string, number>();
          for (const sub of subscribers) {
            const bLabel = sub.branch_code ? sub.branch_code.toUpperCase() : "Any branch";
            const sLabel = sub.semester_number ? `Sem ${sub.semester_number}` : "Any sem";
            const key = `${bLabel} · ${sLabel}`;
            groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
          }
          const breakdown = Array.from(groupCounts.entries()).sort((a, b) => b[1] - a[1]);

          return (
            <div
              className="space-y-3 border-t p-3.5"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--surface)",
              }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {breakdown.map(([label, count]) => (
                  <span
                    key={label}
                    className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium"
                    style={{
                      borderColor: "var(--border)",
                      backgroundColor: "var(--surface-muted)",
                      color: "var(--fg)",
                    }}
                  >
                    {label}: {count}
                  </span>
                ))}
              </div>

              <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {subscribers.map((sub) => {
                  const dev = parseDeviceLabel(sub.user_agent);
                  const audience =
                    sub.branch_code || sub.semester_number
                      ? `${sub.branch_code ? sub.branch_code.toUpperCase() : "All"}${sub.semester_number ? ` · Sem ${sub.semester_number}` : ""}`
                      : "All / Unset";
                  return (
                    <li
                      key={sub.id}
                      title={sub.user_agent ?? undefined}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                      style={{
                        borderColor: "var(--border)",
                        backgroundColor: "var(--bg)",
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {dev.isMobile ? (
                          <Smartphone
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        ) : (
                          <Monitor
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                        <span className="font-medium">
                          {dev.platform} · {dev.browser}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 font-mono text-[10.5px]"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          {audience}
                        </span>
                      </div>
                      <span
                        className="font-mono text-[11px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {formatDateTime(sub.updated_at)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })()}
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success"
                ? "var(--status-success-bg)"
                : "var(--status-danger-bg)",
            color:
              feedback.tone === "success"
                ? "var(--status-success)"
                : "var(--status-danger)",
            borderColor:
              feedback.tone === "success"
                ? "color-mix(in srgb, var(--status-success) 25%, transparent)"
                : "color-mix(in srgb, var(--status-danger) 25%, transparent)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Create / Edit form */}
      <form onSubmit={handleSubmit} className="surface-card space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight">
            {editingId ? "Edit Notification" : "Create Custom Notification"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
              style={{ color: "var(--fg-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium">
              Headline *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Mid-Sem Exam Timetable Released"
              className="field-input"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">Badge</label>
            <select
              value={badge}
              onChange={(e) =>
                setBadge(e.target.value as CustomNotificationBadge)
              }
              className="field-input"
            >
              {BADGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium">
            Short Message (optional)
          </label>
          <textarea
            rows={2}
            maxLength={300}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Optional 1-2 line detail shown below the headline..."
            className="field-input resize-none"
          />
        </div>

        {/* Audience Targeting */}
        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--surface-muted)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Users className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              Target Audience (Who sees this)
            </span>
            <span
              className="rounded-full px-2 py-0.5 font-mono text-[11px] font-medium"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {liveAudienceLabel}
            </span>
          </div>

          <div>
            <p
              className="mb-1.5 text-[11px] font-medium"
              style={{ color: "var(--fg-muted)" }}
            >
              Branches (leave empty or tap All for every branch)
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedBranchIds([])}
                className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                style={{
                  backgroundColor:
                    selectedBranchIds.length === 0
                      ? "var(--accent)"
                      : "var(--surface)",
                  color:
                    selectedBranchIds.length === 0
                      ? "var(--accent-fg)"
                      : "var(--fg)",
                  borderColor:
                    selectedBranchIds.length === 0
                      ? "var(--accent)"
                      : "var(--border)",
                }}
              >
                All Branches
              </button>
              {branches.map((branch) => {
                const active = selectedBranchIds.includes(branch.id);
                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => toggleBranch(branch.id)}
                    className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-soft)"
                        : "var(--surface)",
                      color: active ? "var(--accent)" : "var(--fg)",
                      borderColor: active
                        ? "var(--accent-border)"
                        : "var(--border)",
                    }}
                  >
                    {branch.short_label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full sm:max-w-xs">
            <label
              className="mb-1 block text-[11px] font-medium"
              style={{ color: "var(--fg-muted)" }}
            >
              Semester
            </label>
            <select
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="field-input"
            >
              <option value="">All Semesters</option>
              {semesters.map((sem) => (
                <option key={sem.id} value={sem.id}>
                  Semester {sem.number}
                  {sem.is_active ? " (Active)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium">
              Link URL (optional)
            </label>
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="/cse/sem-1/exams or https://..."
              className="field-input"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">
              Auto-hide after date (optional)
            </label>
            <input
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              className="field-input"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Pin to top of bell</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Active (visible now)</span>
            </label>
            {!editingId && (
              <label
                className={`inline-flex items-center gap-2 font-medium ${
                  webPushConfigured
                    ? "cursor-pointer"
                    : "cursor-not-allowed opacity-50"
                }`}
                style={{
                  color: webPushConfigured ? "var(--accent)" : "var(--fg-muted)",
                }}
                title={
                  webPushConfigured
                    ? "Send a real phone notification to matching subscribers"
                    : "Add VAPID keys in environment variables to enable Web Push"
                }
              >
                <input
                  type="checkbox"
                  checked={sendPush}
                  disabled={!webPushConfigured}
                  onChange={(e) => setSendPush(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>Also send Phone Push</span>
              </label>
            )}
          </div>

          <button type="submit" disabled={saving} className="btn-primary w-full justify-center sm:w-auto">
            <Plus className="h-4 w-4" />
            {saving
              ? "Saving..."
              : editingId
                ? "Save Changes"
                : sendPush && webPushConfigured
                  ? "Publish & Send Push"
                  : "Publish Notification"}
          </button>
        </div>
      </form>

      {/* Published Notifications List */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold tracking-tight">
          Published Notifications ({initialItems.length})
        </h2>

        {initialItems.length === 0 ? (
          <div
            className="surface-card px-5 py-8 text-center text-sm"
            style={{ color: "var(--fg-muted)" }}
          >
            No custom notifications yet. Create one above to show it in the
            homepage bell.
          </div>
        ) : (
          <div className="space-y-2.5">
            {initialItems.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <article
                  key={item.id}
                  className="surface-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-start"
                  style={{ opacity: item.is_active ? 1 : 0.6 }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
                        style={getBadgeStyle(item.badge)}
                      >
                        {item.badge}
                      </span>
                      <span
                        className="rounded-full border px-2 py-0.5 font-mono text-[10px]"
                        style={{
                          borderColor: "var(--border)",
                          color: "var(--fg-muted)",
                        }}
                      >
                        {formatAudience(item.branch_ids, item.semester_id)}
                      </span>
                      {item.is_pinned && (
                        <span
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px]"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            color: "var(--fg-muted)",
                          }}
                        >
                          <Pin className="h-2.5 w-2.5" />
                          Pinned
                        </span>
                      )}
                      {!item.is_active && (
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[10px]"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            color: "var(--fg-muted)",
                          }}
                        >
                          Hidden
                        </span>
                      )}
                      {item.push_sent_at && (
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
                          style={{
                            backgroundColor: "var(--status-success-bg)",
                            color: "var(--status-success)",
                          }}
                        >
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          Push sent · {formatDate(item.push_sent_at)}
                        </span>
                      )}
                      <span
                        className="font-mono text-[10px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {formatDate(item.created_at)}
                        {item.expires_on ? ` · Expires ${item.expires_on}` : ""}
                      </span>
                    </div>

                    <p className="text-sm font-semibold">{item.title}</p>

                    {item.message && (
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {item.message}
                      </p>
                    )}

                    {item.link_url && (
                      <p
                        className="inline-flex items-center gap-1 truncate font-mono text-[11px]"
                        style={{ color: "var(--accent)" }}
                      >
                        <ArrowUpRight className="h-3 w-3 shrink-0" />
                        {item.link_url}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy || !webPushConfigured}
                      onClick={() => handleSendPush(item)}
                      title={
                        webPushConfigured
                          ? item.push_sent_at
                            ? "Re-send Phone Push"
                            : "Send Phone Push"
                          : "Configure VAPID keys to send Phone Push"
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-45"
                      style={{
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }}
                    >
                      <Send className="h-3 w-3" />
                      <span className="hidden sm:inline">
                        {item.push_sent_at ? "Re-push" : "Send Push"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTogglePin(item)}
                      title={item.is_pinned ? "Unpin" : "Pin to top"}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--surface-muted)]"
                      style={{
                        borderColor: "var(--border)",
                        color: item.is_pinned
                          ? "var(--accent)"
                          : "var(--fg-muted)",
                      }}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(item)}
                      title={item.is_active ? "Hide" : "Show"}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--surface-muted)]"
                      style={{
                        borderColor: "var(--border)",
                        color: "var(--fg-muted)",
                      }}
                    >
                      {item.is_active ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEdit(item)}
                      title="Edit"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--surface-muted)]"
                      style={{
                        borderColor: "var(--border)",
                        color: "var(--fg-muted)",
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      title="Delete"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--status-danger-bg)]"
                      style={{
                        borderColor: "var(--border)",
                        color: "var(--status-danger)",
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
