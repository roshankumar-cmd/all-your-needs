import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTomorrowISO(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "TBD";
  const safe = dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr;
  const date = new Date(safe);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDayHeading(dateStr: string): string {
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();
  if (dateStr === today) return "Today";
  if (dateStr === tomorrow) return "Tomorrow";
  const safe = dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr;
  const date = new Date(safe);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-IN", {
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

export function getDueMeta(dueAt: string | null | undefined): {
  label: string;
  tone: "neutral" | "soon" | "urgent" | "closed";
  daysLeft: number | null;
} {
  if (!dueAt) return { label: "No due date", tone: "neutral", daysLeft: null };
  const target = new Date(dueAt.length === 10 ? `${dueAt}T23:59:59` : dueAt);
  if (Number.isNaN(target.getTime())) {
    return { label: dueAt, tone: "neutral", daysLeft: null };
  }
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffMs < 0) return { label: "Past due", tone: "closed", daysLeft };
  if (daysLeft === 0) return { label: "Due today", tone: "urgent", daysLeft: 0 };
  if (daysLeft === 1) return { label: "Due tomorrow", tone: "urgent", daysLeft: 1 };
  if (daysLeft <= 3) return { label: `${daysLeft} days left`, tone: "soon", daysLeft };
  return { label: `${daysLeft} days left`, tone: "neutral", daysLeft };
}

export function getExamCountdown(examDate: string): {
  label: string;
  days: number;
  isPast: boolean;
} {
  const target = new Date(`${examDate}T00:00:00`);
  const today = new Date(`${getTodayISO()}T00:00:00`);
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

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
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

