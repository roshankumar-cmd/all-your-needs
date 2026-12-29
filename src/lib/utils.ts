import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

const IST_TIMEZONE = "Asia/Kolkata";
const IST_ISO_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatISODateIST(date: Date): string {
  return IST_ISO_FORMATTER.format(date);
}

export function toISTDateInput(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const trimmed = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  return formatISODateIST(parsed);
}

const IST_DATETIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function toISTDateTimeInput(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const trimmed = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  const parts = IST_DATETIME_FORMATTER.formatToParts(parsed);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export function getNextDayISO(isoDate: string): string {
  const base = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(base.getTime())) return getTomorrowISO();
  base.setTime(base.getTime() + 24 * 60 * 60 * 1000);
  return formatISODateIST(base);
}

export function getTodayISO(now: Date = new Date()): string {
  return formatISODateIST(now);
}

export function getTomorrowISO(now: Date = new Date()): string {
  const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return formatISODateIST(next);
}

export function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "TBD";
  const safe = dateStr.length === 10 ? `${dateStr}T00:00:00+05:30` : dateStr;
  const date = new Date(safe);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDayHeading(dateStr: string, todayISO?: string): string {
  const today = todayISO ?? getTodayISO();
  const tomorrow = todayISO ? getNextDayISO(today) : getTomorrowISO();
  if (dateStr === today) return "Today";
  if (dateStr === tomorrow) return "Tomorrow";
  const safe = dateStr.length === 10 ? `${dateStr}T00:00:00+05:30` : dateStr;
  const date = new Date(safe);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-IN", {
    timeZone: IST_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getDueMeta(
  dueAt: string | null | undefined,
  now: Date = new Date()
): {
  label: string;
  tone: "neutral" | "soon" | "urgent" | "closed";
  daysLeft: number | null;
} {
  if (!dueAt) return { label: "No due date", tone: "neutral", daysLeft: null };
  const target = new Date(dueAt.length === 10 ? `${dueAt}T23:59:59+05:30` : dueAt);
  if (Number.isNaN(target.getTime())) {
    return { label: dueAt, tone: "neutral", daysLeft: null };
  }
  const diffMs = target.getTime() - now.getTime();
  if (diffMs < 0) {
    const overdueDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    return { label: "Past due", tone: "closed", daysLeft: overdueDays };
  }

  const targetDateIST = formatISODateIST(target);
  const todayISO = getTodayISO(now);
  const tomorrowISO = getNextDayISO(todayISO);

  if (targetDateIST === todayISO) {
    return { label: "Due today", tone: "urgent", daysLeft: 0 };
  }
  if (targetDateIST === tomorrowISO) {
    return { label: "Due tomorrow", tone: "urgent", daysLeft: 1 };
  }

  const targetMidnight = new Date(`${targetDateIST}T00:00:00+05:30`);
  const todayMidnight = new Date(`${todayISO}T00:00:00+05:30`);
  const daysLeft = Math.max(
    1,
    Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24))
  );
  if (daysLeft <= 3) return { label: `${daysLeft} days left`, tone: "soon", daysLeft };
  return { label: `${daysLeft} days left`, tone: "neutral", daysLeft };
}

export function getExamCountdown(
  examDate: string,
  todayISO?: string
): {
  label: string;
  days: number;
  isPast: boolean;
} {
  const target = new Date(`${examDate}T00:00:00+05:30`);
  if (Number.isNaN(target.getTime())) {
    return { label: examDate || "TBD", days: 0, isPast: false };
  }
  const today = new Date(`${todayISO ?? getTodayISO()}T00:00:00+05:30`);
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays < 0) return { label: "Completed", days: diffDays, isPast: true };
  if (diffDays === 0) return { label: "Today", days: 0, isPast: false };
  if (diffDays === 1) return { label: "Tomorrow", days: 1, isPast: false };
  return { label: `In ${diffDays} days`, days: diffDays, isPast: false };
}

export function sanitizeFileName(name: string, mimeType = "application/pdf"): string {
  const extByMime: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };
  const match = /\.([a-zA-Z0-9]+)$/.exec(name);
  const rawExt = match?.[1]?.toLowerCase() === "jpeg" ? "jpg" : match?.[1]?.toLowerCase();
  const safeExt =
    extByMime[mimeType] ??
    (rawExt && ["pdf", "jpg", "png", "webp", "gif"].includes(rawExt) ? rawExt : "pdf");
  const base = name.replace(/\.[^.]+$/, "");
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${cleaned || "attachment"}.${safeExt}`;
}

export function parseSemSlug(slug: string): number | null {
  const match = /^sem-([1-8])$/.exec(slug);
  if (!match) return null;
  return Number(match[1]);
}

export function buildStudentHref(
  branchCode: string,
  semNumber: number,
  subPath = ""
): string {
  return `/${branchCode}/sem-${semNumber}${subPath}`;
}

export function buildDownloadUrl(publicUrl: string, fileName: string): string | null {
  try {
    const parsed = new URL(publicUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    parsed.searchParams.set("download", fileName);
    return parsed.toString();
  } catch {
    return null;
  }
}
