"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  createHomepageUpdateAction,
  deleteHomepageUpdateAction,
  toggleHomepageUpdateActiveAction,
  toggleHomepageUpdatePinAction,
  updateHomepageUpdateAction,
} from "@/lib/actions/site";
import type { HomepageUpdate, HomepageUpdateBadge } from "@/types/database";

const BADGE_OPTIONS: { value: HomepageUpdateBadge; label: string; hint: string }[] = [
  { value: "NEW UPLOAD", label: "NEW UPLOAD", hint: "Notes, PDFs, assignments" },
  { value: "SITE UPDATE", label: "SITE UPDATE", hint: "New features & fixes" },
  { value: "PROMO", label: "PROMO", hint: "Events, hackathons, highlights" },
  { value: "NOTICE", label: "NOTICE", hint: "General announcements" },
];

const QUICK_ROUTES = [
  { label: "CSE Notes", url: "/cse/1/notes" },
  { label: "CSE Assignments", url: "/cse/1/assignments" },
  { label: "CSE Exams", url: "/cse/1/exams" },
  { label: "Support", url: "/support" },
  { label: "Contact", url: "/contact" },
];

function getBadgeStyle(badge: HomepageUpdateBadge): React.CSSProperties {
  if (badge === "PROMO") {
    return {
      backgroundColor: "var(--status-warn-bg)",
      color: "var(--status-warn)",
      border: "1px solid color-mix(in srgb, var(--status-warn) 28%, transparent)",
    };
  }
  if (badge === "SITE UPDATE") {
    return {
      backgroundColor: "var(--status-success-bg)",
      color: "var(--status-success)",
      border: "1px solid color-mix(in srgb, var(--status-success) 28%, transparent)",
    };
  }
  if (badge === "NOTICE") {
    return {
      backgroundColor: "var(--surface-muted)",
      color: "var(--fg-muted)",
      border: "1px solid var(--border)",
    };
  }
  return {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent)",
    border: "1px solid var(--accent-border)",
  };
}

function getTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

export function WhatsNewManager({
  initialItems,
}: {
  initialItems: HomepageUpdate[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [badge, setBadge] = useState<HomepageUpdateBadge>("NEW UPLOAD");
  const [message, setMessage] = useState("");
  const [ctaLabel, setCtaLabel] = useState("Click here");
  const [ctaUrl, setCtaUrl] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [expiresOn, setExpiresOn] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);

  // Compute which items are currently live on homepage (top 3 active + non-expired)
  const liveIds = useMemo(() => {
    const active = initialItems.filter(
      (item) => item.is_active && (!item.expires_on || item.expires_on >= todayIso)
    );
    return new Set(active.slice(0, 3).map((item) => item.id));
  }, [initialItems, todayIso]);

  const resetForm = () => {
    setEditingId(null);
    setBadge("NEW UPLOAD");
    setMessage("");
    setCtaLabel("Click here");
    setCtaUrl("");
    setIsPinned(false);
    setIsActive(true);
    setExpiresOn("");
  };

  const startEdit = (item: HomepageUpdate) => {
    setEditingId(item.id);
    setBadge(item.badge);
    setMessage(item.message);
    setCtaLabel(item.cta_label ?? "Click here");
    setCtaUrl(item.cta_url ?? "");
    setIsPinned(item.is_pinned);
    setIsActive(item.is_active);
    setExpiresOn(item.expires_on ?? "");
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const payload = {
        badge,
        message,
        cta_label: ctaUrl.trim() ? ctaLabel : "",
        cta_url: ctaUrl,
        is_pinned: isPinned,
        is_active: isActive,
        expires_on: expiresOn,
      };

      const res = editingId
        ? await updateHomepageUpdateAction(editingId, payload)
        : await createHomepageUpdateAction(payload);

      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        resetForm();
        router.refresh();
      }
    });
  };

  const handlePin = (item: HomepageUpdate) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleHomepageUpdatePinAction(item.id, !item.is_pinned);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleToggleActive = (item: HomepageUpdate) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleHomepageUpdateActiveAction(item.id, !item.is_active);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleDelete = (item: HomepageUpdate) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteHomepageUpdateAction(item.id);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        if (editingId === item.id) resetForm();
        router.refresh();
      }
    });
  };

  const previewUrl = ctaUrl.trim();
  const previewExternal = /^https?:\/\//i.test(previewUrl);
  const previewLabel = ctaLabel.trim() || "Click here";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Homepage What&apos;s New
            </h1>
          </div>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            Post upload alerts, site updates, or promotions directly below the homepage{" "}
            <strong>Open</strong> button. Up to 3 active items appear automatically (pinned first).
          </p>
        </div>
        <Badge tone="accent" className="font-mono">
          {liveIds.size}/3 live on homepage
        </Badge>
      </div>

      {feedback && (
        <div
          className="rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            backgroundColor: feedback.ok
              ? "var(--status-success-bg)"
              : "var(--status-danger-bg)",
            borderColor: feedback.ok
              ? "color-mix(in srgb, var(--status-success) 30%, transparent)"
              : "color-mix(in srgb, var(--status-danger) 30%, transparent)",
            color: feedback.ok ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Create / Edit Card */}
      <form onSubmit={handleSubmit} className="surface-card space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="text-sm font-semibold">
            {editingId ? "Edit Homepage Update" : "New Homepage Update"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium hover:bg-[var(--surface-muted)]"
              style={{ color: "var(--fg-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="wn-badge" className="block text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Badge Tag
            </label>
            <select
              id="wn-badge"
              value={badge}
              onChange={(e) => setBadge(e.target.value as HomepageUpdateBadge)}
              className="mt-1.5 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
            >
              {BADGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.hint}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wn-expires" className="block text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Auto-expire after date (optional)
            </label>
            <input
              id="wn-expires"
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              className="mt-1.5 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="wn-message" className="block text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Message
            </label>
            <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
              {message.length}/220
            </span>
          </div>
          <textarea
            id="wn-message"
            rows={2}
            maxLength={220}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="e.g. Engineering Physics Unit 3 notes & solved PYQ PDF are now live for Sem 1."
            className="mt-1.5 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="wn-cta-label" className="block text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Button Text (optional)
            </label>
            <input
              id="wn-cta-label"
              type="text"
              maxLength={32}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Click here"
              className="mt-1.5 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
            />
          </div>

          <div>
            <label htmlFor="wn-cta-url" className="block text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Link URL (leave blank for text-only)
            </label>
            <input
              id="wn-cta-url"
              type="text"
              maxLength={500}
              value={ctaUrl}
              onChange={(e) => setCtaUrl(e.target.value)}
              placeholder="/cse/1/notes or https://..."
              className="mt-1.5 w-full rounded-lg border px-3 py-2 font-mono text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)" }}
            />
          </div>
        </div>

        {/* Quick internal route helpers */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span style={{ color: "var(--fg-muted)" }}>Quick link:</span>
          {QUICK_ROUTES.map((r) => (
            <button
              key={r.url}
              type="button"
              onClick={() => setCtaUrl(r.url)}
              className="rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors hover:bg-[var(--surface-muted)]"
              style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Pin + Active toggles */}
        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Pin to top</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Visible on homepage</span>
          </label>
        </div>

        {/* Live Homepage Card Preview */}
        <div className="border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <p className="mb-2 font-mono text-[10px] font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
            Homepage preview
          </p>
          <div
            className="rounded-xl border px-3 py-2.5"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: isPinned ? "var(--accent-border)" : "var(--border)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span
                  className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase"
                  style={getBadgeStyle(badge)}
                >
                  {badge}
                </span>
                <span
                  className={isPinned ? "font-mono text-[10px] font-medium" : "text-[10px]"}
                  style={{ color: isPinned ? "var(--accent)" : "var(--fg-muted)" }}
                >
                  · {isPinned ? "Pinned" : "Today"}
                </span>
              </div>
              {previewUrl && (
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                    borderColor: "var(--accent-border)",
                  }}
                >
                  <span>{previewLabel}</span>
                  {previewExternal ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowRight className="h-3 w-3" />
                  )}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-snug sm:text-[13px]" style={{ color: "var(--fg)" }}>
              {message.trim() || "Your homepage update message will appear here..."}
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button type="submit" disabled={isPending} className="btn-primary">
            <Plus className="h-4 w-4" />
            {isPending
              ? "Saving..."
              : editingId
                ? "Save Changes"
                : "Publish Update"}
          </button>
        </div>
      </form>

      {/* Existing Updates List */}
      <div className="surface-card p-4 sm:p-6">
        <h2 className="text-sm font-semibold">All Homepage Updates ({initialItems.length})</h2>
        {initialItems.length === 0 ? (
          <p className="mt-3 text-sm" style={{ color: "var(--fg-muted)" }}>
            No homepage updates yet. Publish one above and it will appear directly below the Open button on the homepage.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {initialItems.map((item) => {
              const isExpired = Boolean(item.expires_on && item.expires_on < todayIso);
              const isLive = liveIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className="rounded-xl border p-3.5 transition-colors"
                  style={{
                    backgroundColor: "var(--bg)",
                    borderColor: item.is_pinned ? "var(--accent-border)" : "var(--border)",
                    opacity: !item.is_active || isExpired ? 0.72 : 1,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase"
                        style={getBadgeStyle(item.badge)}
                      >
                        {item.badge}
                      </span>
                      {item.is_pinned && (
                        <Badge tone="accent" className="text-[10px]">
                          Pinned
                        </Badge>
                      )}
                      {isLive ? (
                        <Badge tone="success" className="text-[10px]">
                          Live on homepage
                        </Badge>
                      ) : isExpired ? (
                        <Badge tone="warn" className="text-[10px]">
                          Expired ({item.expires_on})
                        </Badge>
                      ) : !item.is_active ? (
                        <Badge tone="neutral" className="text-[10px]">
                          Hidden
                        </Badge>
                      ) : (
                        <Badge tone="neutral" className="text-[10px]">
                          Queued (below top 3)
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handlePin(item)}
                        title={item.is_pinned ? "Unpin" : "Pin to top"}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: "var(--border)", color: item.is_pinned ? "var(--accent)" : "var(--fg-muted)" }}
                      >
                        {item.is_pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleActive(item)}
                        title={item.is_active ? "Hide from homepage" : "Show on homepage"}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
                      >
                        {item.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => startEdit(item)}
                        title="Edit"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDelete(item)}
                        title="Delete"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--status-danger-bg)]"
                        style={{ borderColor: "var(--border)", color: "var(--status-danger)" }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-2 text-sm leading-snug">{item.message}</p>

                  {(item.cta_url || item.expires_on) && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                      {item.cta_url && (
                        <span>
                          Button: <strong>{item.cta_label || "Click here"}</strong> →{" "}
                          <code className="font-mono text-[11px]">{item.cta_url}</code>
                        </span>
                      )}
                      {item.expires_on && !isExpired && (
                        <span>Expires: {item.expires_on}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
