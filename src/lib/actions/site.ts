"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireMainAdmin } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import {
  isWebPushConfigured,
  sendPushToSubscriptions,
  type StoredPushSubscription,
} from "@/lib/push";
import { isSafeHttpUrl, isValidUuid } from "@/lib/validators/content";

// Lightweight sliding-window rate limiter for public contact submissions
// (complements Vercel WAF edge rate limiting across regions).
const CONTACT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const CONTACT_MAX_PER_WINDOW = 5;
const contactHits = new Map<string, number[]>();

function isContactRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const recent = (contactHits.get(ipKey) ?? []).filter(
    (ts) => now - ts < CONTACT_WINDOW_MS
  );
  if (recent.length >= CONTACT_MAX_PER_WINDOW) {
    contactHits.set(ipKey, recent);
    return true;
  }
  recent.push(now);
  contactHits.set(ipKey, recent);
  if (contactHits.size > 2000) {
    for (const [k, list] of contactHits.entries()) {
      if (list.every((ts) => now - ts >= CONTACT_WINDOW_MS)) {
        contactHits.delete(k);
      }
    }
  }
  return false;
}

function isSafeSiteMediaPath(storagePath: string, prefix: "site/support/" | "site/team/"): boolean {
  if (!storagePath || storagePath.length > 300) return false;
  if (
    !storagePath.startsWith(prefix) ||
    storagePath.includes("..") ||
    storagePath.includes("\\") ||
    storagePath.includes("\0") ||
    storagePath.startsWith("/") ||
    /[\x00-\x1f\x7f]/.test(storagePath)
  ) {
    return false;
  }
  return true;
}

function buildPublicDocsUrl(storagePath: string): string {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${baseUrl}/storage/v1/object/public/public-docs/${encodedPath}`;
}

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || isSafeHttpUrl(v),
    "Links must be valid http:// or https:// URLs."
  );

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    "Please enter a valid email address."
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.slice(0, max) : null));

// ----------------------------------------------------------------------------
// Public Contact Form Submission
// ----------------------------------------------------------------------------
const contactMessageSchema = z.object({
  sender_name: z.string().trim().min(1, "Please enter your name.").max(120),
  sender_email: optionalEmail,
  batch_label: optionalText(60),
  subject: z.string().trim().min(1, "Please enter a subject.").max(160),
  message: z
    .string()
    .trim()
    .min(5, "Please write at least a short message (5+ characters).")
    .max(2500, "Message is too long (max 2500 characters)."),
});

export async function submitContactMessageAction(input: {
  sender_name: string;
  sender_email?: string;
  batch_label?: string;
  subject: string;
  message: string;
  website?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Contact form is unavailable right now.",
    };
  }

  // Silent honeypot trap for automated spam bots
  if (input.website && input.website.trim().length > 0) {
    return {
      ok: true,
      message: "Message sent! We will get back to you soon.",
    };
  }

  const hdrs = await headers();
  const clientIp =
    hdrs.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip")?.trim() ||
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null;
  if (clientIp && isContactRateLimited(clientIp)) {
    return {
      ok: false,
      message: "Too many messages sent recently. Please wait a few minutes and try again.",
    };
  }

  const parsed = contactMessageSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check your inputs.",
    };
  }

  const adminClient = createAdminSupabaseClient();
  const { error } = await adminClient.from("contact_messages").insert({
    sender_name: parsed.data.sender_name,
    sender_email: parsed.data.sender_email,
    batch_label: parsed.data.batch_label,
    subject: parsed.data.subject,
    message: parsed.data.message,
    is_read: false,
  });

  if (error) {
    console.error("[submitContactMessageAction]", error);
    return { ok: false, message: "Could not send message. Please try again." };
  }

  revalidateTag("admin-badges");
  revalidatePath("/admin/site");
  return {
    ok: true,
    message: "Message sent! We will get back to you soon.",
  };
}

// ----------------------------------------------------------------------------
// Main Admin: Site Settings (About story & Contact info)
// ----------------------------------------------------------------------------
const siteSettingsSchema = z.object({
  about_tagline: z.string().trim().min(1, "Enter a short tagline.").max(180),
  about_story: z.string().trim().min(1, "Enter an About description.").max(3000),
  contact_email: optionalEmail,
  contact_phone: optionalText(40),
  contact_location: optionalText(160),
  response_hours: optionalText(120),
  github_url: optionalUrl,
  linkedin_url: optionalUrl,
  instagram_url: optionalUrl,
  website_url: optionalUrl,
});

export async function updateSiteSettingsAction(input: {
  about_tagline: string;
  about_story: string;
  contact_email?: string;
  contact_phone?: string;
  contact_location?: string;
  response_hours?: string;
  github_url?: string;
  linkedin_url?: string;
  instagram_url?: string;
  website_url?: string;
}): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const parsed = siteSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the fields.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("site_settings").upsert(
    {
      id: "default",
      ...parsed.data,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("[updateSiteSettingsAction]", error);
    return { ok: false, message: "Could not save About & Contact details." };
  }

  revalidateTag("site-settings");
  revalidatePath("/about");
  revalidatePath("/contact");
  revalidatePath("/admin/site");
  return { ok: true, message: "About & Contact details saved." };
}

// ----------------------------------------------------------------------------
// Main Admin: Support (UPI QR & UPI ID) Settings
// (QR images upload directly from browser -> public-docs/site/support/...)
// ----------------------------------------------------------------------------
const supportSettingsSchema = z.object({
  support_enabled: z.boolean().default(true),
  support_account_name: optionalText(120),
  support_upi_id: optionalText(120),
  support_qr_path: optionalText(300),
});

export async function updateSupportSettingsAction(input: {
  support_enabled: boolean;
  support_account_name?: string;
  support_upi_id?: string;
  support_qr_path?: string | null;
  support_qr_url?: string | null;
}): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const parsed = supportSettingsSchema.safeParse({
    support_enabled: input.support_enabled,
    support_account_name: input.support_account_name ?? "",
    support_upi_id: input.support_upi_id ?? "",
    support_qr_path: input.support_qr_path ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the support fields.",
    };
  }

  const fields = parsed.data;
  if (fields.support_qr_path && !isSafeSiteMediaPath(fields.support_qr_path, "site/support/")) {
    return { ok: false, message: "Invalid QR image path." };
  }

  // Always derive public QR URL server-side from verified storage path
  const derivedQrUrl = fields.support_qr_path
    ? buildPublicDocsUrl(fields.support_qr_path)
    : null;

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("site_settings")
    .select("support_qr_path")
    .eq("id", "default")
    .maybeSingle();

  const { error } = await supabase.from("site_settings").upsert(
    {
      id: "default",
      ...fields,
      support_qr_url: derivedQrUrl,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("[updateSupportSettingsAction]", error);
    return { ok: false, message: "Could not save support settings." };
  }

  // Remove replaced or cleared QR image from storage cleanly
  if (
    existing?.support_qr_path &&
    existing.support_qr_path !== fields.support_qr_path &&
    isSafeSiteMediaPath(existing.support_qr_path, "site/support/")
  ) {
    await supabase.storage.from("public-docs").remove([existing.support_qr_path]);
  }

  revalidateTag("site-settings");
  revalidatePath("/", "layout");
  revalidatePath("/support");
  revalidatePath("/admin/site");
  return {
    ok: true,
    message: fields.support_enabled
      ? "Support (UPI) details saved and visible on the public site."
      : "Support (UPI) details saved and hidden from the public site.",
  };
}

// ----------------------------------------------------------------------------
// Main Admin: Create / Update / Delete Team Members
// (Photos upload directly from browser -> public-docs/site/team/...)
// ----------------------------------------------------------------------------
const teamMemberSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  full_name: z.string().trim().min(1, "Enter a name.").max(120),
  role_title: z.string().trim().min(1, "Enter a role title.").max(100),
  branch_label: optionalText(60),
  bio: optionalText(1000),
  photo_path: optionalText(300),
  is_creator: z.boolean().default(false),
  email: optionalEmail,
  github_url: optionalUrl,
  linkedin_url: optionalUrl,
  instagram_url: optionalUrl,
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
  is_visible: z.boolean().default(true),
});

export async function upsertTeamMemberAction(input: {
  id?: string | null;
  full_name: string;
  role_title: string;
  branch_label?: string;
  bio?: string;
  photo_path?: string | null;
  photo_url?: string | null;
  is_creator: boolean;
  email?: string;
  github_url?: string;
  linkedin_url?: string;
  instagram_url?: string;
  sort_order: number;
  is_visible: boolean;
}): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const parsed = teamMemberSchema.safeParse({
    ...input,
    photo_path: input.photo_path ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check member details.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { id, ...fields } = parsed.data;

  // Reject unsafe photo paths
  if (fields.photo_path && !isSafeSiteMediaPath(fields.photo_path, "site/team/")) {
    return { ok: false, message: "Invalid photo path." };
  }

  // Always derive public photo URL server-side from verified storage path
  const derivedPhotoUrl = fields.photo_path
    ? buildPublicDocsUrl(fields.photo_path)
    : null;

  const rowPayload = {
    ...fields,
    photo_url: derivedPhotoUrl,
  };

  if (id) {
    const { data: existing } = await supabase
      .from("team_members")
      .select("photo_path")
      .eq("id", id)
      .maybeSingle();

    const { error } = await supabase
      .from("team_members")
      .update(rowPayload)
      .eq("id", id);
    if (error) {
      console.error("[upsertTeamMemberAction:update]", error);
      return { ok: false, message: "Could not update member." };
    }

    // Remove replaced storage photo cleanly
    if (
      existing?.photo_path &&
      existing.photo_path !== fields.photo_path &&
      isSafeSiteMediaPath(existing.photo_path, "site/team/")
    ) {
      await supabase.storage.from("public-docs").remove([existing.photo_path]);
    }
  } else {
    const { error } = await supabase.from("team_members").insert(rowPayload);
    if (error) {
      console.error("[upsertTeamMemberAction:insert]", error);
      return { ok: false, message: "Could not add member." };
    }
  }

  revalidateTag("team-members");
  revalidatePath("/about");
  revalidatePath("/admin/site");
  return {
    ok: true,
    message: id ? "Member updated." : "Member added to About page.",
  };
}

export async function deleteTeamMemberAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid member identifier." };
  }
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("team_members")
    .select("photo_path, full_name")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase.from("team_members").delete().eq("id", id);
  if (error) {
    console.error("[deleteTeamMemberAction]", error);
    return { ok: false, message: "Could not delete member." };
  }

  if (existing?.photo_path && isSafeSiteMediaPath(existing.photo_path, "site/team/")) {
    await supabase.storage.from("public-docs").remove([existing.photo_path]);
  }

  revalidateTag("team-members");
  revalidatePath("/about");
  revalidatePath("/admin/site");
  return {
    ok: true,
    message: `Removed ${existing?.full_name ?? "member"} from About page.`,
  };
}

// ----------------------------------------------------------------------------
// Main Admin: Contact Inbox Actions
// ----------------------------------------------------------------------------
export async function markContactMessageReadAction(
  id: string,
  isRead: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid message identifier." };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("contact_messages")
    .update({ is_read: isRead })
    .eq("id", id);
  if (error) {
    console.error("[markContactMessageReadAction]", error);
    return { ok: false, message: "Could not update message status." };
  }
  revalidateTag("admin-badges");
  revalidatePath("/admin/site");
  revalidatePath("/admin", "layout");
  return { ok: true, message: isRead ? "Marked as read." : "Marked as unread." };
}

export async function deleteContactMessageAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid message identifier." };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("contact_messages").delete().eq("id", id);
  if (error) {
    console.error("[deleteContactMessageAction]", error);
    return { ok: false, message: "Could not delete message." };
  }
  revalidateTag("admin-badges");
  revalidatePath("/admin/site");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Message deleted." };
}

// ----------------------------------------------------------------------------
// Homepage "What's New" Mini Feed (Main Admin)
// ----------------------------------------------------------------------------
function isSafeHomepageCtaUrl(url: string): boolean {
  if (url.startsWith("/")) {
    return (
      !url.startsWith("//") &&
      !url.includes("\\") &&
      !/[\x00-\x1f\x7f]/.test(url) &&
      url.length <= 500
    );
  }
  return isSafeHttpUrl(url);
}

const homepageUpdateSchema = z.object({
  badge: z.enum(["NEW UPLOAD", "SITE UPDATE", "PROMO", "NOTICE"]),
  message: z
    .string()
    .trim()
    .min(3, "Please write at least a short update message.")
    .max(220, "Keep the message concise (max 220 characters)."),
  cta_label: optionalText(32),
  cta_url: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || isSafeHomepageCtaUrl(v),
      "Link must be an internal path starting with / (e.g. /cse/1/notes) or a valid https:// URL."
    ),
  is_pinned: z.boolean().default(false),
  is_active: z.boolean().default(true),
  expires_on: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
      "Expiry date must be in YYYY-MM-DD format."
    ),
});

export type HomepageUpdateInput = {
  badge: "NEW UPLOAD" | "SITE UPDATE" | "PROMO" | "NOTICE";
  message: string;
  cta_label?: string;
  cta_url?: string;
  is_pinned?: boolean;
  is_active?: boolean;
  expires_on?: string;
};

export async function createHomepageUpdateAction(
  input: HomepageUpdateInput
): Promise<{ ok: boolean; message: string }> {
  const { profile } = await requireMainAdmin();
  const parsed = homepageUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the form fields.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("homepage_updates").insert({
    badge: parsed.data.badge,
    message: parsed.data.message,
    cta_label: parsed.data.cta_url ? parsed.data.cta_label ?? "Click here" : null,
    cta_url: parsed.data.cta_url,
    is_pinned: parsed.data.is_pinned,
    is_active: parsed.data.is_active,
    expires_on: parsed.data.expires_on,
    created_by: profile.user_id,
  });

  if (error) {
    console.error("[createHomepageUpdateAction]", error);
    return {
      ok: false,
      message:
        error.code === "42P01"
          ? "Homepage updates table not found. Please run migration 027 in Supabase first."
          : "Could not save update.",
    };
  }

  revalidateTag("homepage-updates");
  revalidatePath("/");
  revalidatePath("/admin/whats-new");
  return { ok: true, message: "Update published to What's New." };
}

export async function updateHomepageUpdateAction(
  id: string,
  input: HomepageUpdateInput
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid update identifier." };
  }

  const parsed = homepageUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the form fields.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("homepage_updates")
    .update({
      badge: parsed.data.badge,
      message: parsed.data.message,
      cta_label: parsed.data.cta_url ? parsed.data.cta_label ?? "Click here" : null,
      cta_url: parsed.data.cta_url,
      is_pinned: parsed.data.is_pinned,
      is_active: parsed.data.is_active,
      expires_on: parsed.data.expires_on,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    console.error("[updateHomepageUpdateAction]", error);
    return { ok: false, message: "Could not update item." };
  }

  revalidateTag("homepage-updates");
  revalidatePath("/");
  revalidatePath("/admin/whats-new");
  return { ok: true, message: "Update saved." };
}

export async function toggleHomepageUpdatePinAction(
  id: string,
  isPinned: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid update identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("homepage_updates")
    .update({ is_pinned: isPinned, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error("[toggleHomepageUpdatePinAction]", error);
    return { ok: false, message: "Could not update pin state." };
  }

  revalidateTag("homepage-updates");
  revalidatePath("/");
  revalidatePath("/admin/whats-new");
  return { ok: true, message: isPinned ? "Pinned to top." : "Unpinned." };
}

export async function toggleHomepageUpdateActiveAction(
  id: string,
  isActive: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid update identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("homepage_updates")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error("[toggleHomepageUpdateActiveAction]", error);
    return { ok: false, message: "Could not update visibility." };
  }

  revalidateTag("homepage-updates");
  revalidatePath("/");
  revalidatePath("/admin/whats-new");
  return {
    ok: true,
    message: isActive ? "Visible on homepage." : "Hidden from homepage.",
  };
}

export async function deleteHomepageUpdateAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid update identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("homepage_updates")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteHomepageUpdateAction]", error);
    return { ok: false, message: "Could not delete update." };
  }

  revalidateTag("homepage-updates");
  revalidatePath("/");
  revalidatePath("/admin/whats-new");
  return { ok: true, message: "Update deleted." };
}

// ============================================================================
// Custom Targeted Notifications (100% Manual — Bell + Future Web Push)
// ============================================================================

const customNotificationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Headline must be at least 2 characters.")
    .max(120, "Headline must be under 120 characters."),
  message: z
    .string()
    .trim()
    .max(300, "Message must be under 300 characters.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  badge: z.enum(["URGENT", "EXAM", "NOTES", "NOTICE", "UPDATE", "EVENT"]),
  branch_ids: z
    .array(z.string().uuid())
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  semester_id: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || isValidUuid(v),
      "Invalid semester selected."
    ),
  link_url: z
    .string()
    .trim()
    .max(500, "Link URL is too long.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) =>
        v === null ||
        v.startsWith("/") ||
        v.startsWith("https://") ||
        v.startsWith("http://"),
      "Link must start with /, https://, or http://"
    ),
  is_pinned: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  expires_on: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
      "Expiry date must be in YYYY-MM-DD format."
    ),
});

export type CustomNotificationInput = {
  title: string;
  message?: string;
  badge: "URGENT" | "EXAM" | "NOTES" | "NOTICE" | "UPDATE" | "EVENT";
  branch_ids?: string[] | null;
  semester_id?: string | null;
  link_url?: string;
  is_pinned?: boolean;
  is_active?: boolean;
  expires_on?: string;
  send_push?: boolean;
};

async function dispatchPushForNotification(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  notification: {
    id: string;
    title: string;
    message: string | null;
    link_url: string | null;
    branch_ids: string[] | null;
    semester_id: string | null;
  }
): Promise<{ ok: boolean; sent: number; failed: number; message: string }> {
  if (!isWebPushConfigured()) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      message: "Web Push is not configured yet (add VAPID keys first).",
    };
  }

  let targetBranchCodes: string[] | null = null;
  if (notification.branch_ids && notification.branch_ids.length > 0) {
    const { data: branchRows, error: branchErr } = await supabase
      .from("branches")
      .select("code")
      .in("id", notification.branch_ids);
    if (branchErr) {
      console.error("[dispatchPush:branches]", branchErr);
      return {
        ok: false,
        sent: 0,
        failed: 0,
        message: "Could not resolve target branches for push.",
      };
    }
    targetBranchCodes = (branchRows ?? []).map((b) => String(b.code).toLowerCase());
    if (targetBranchCodes.length === 0) {
      return {
        ok: true,
        sent: 0,
        failed: 0,
        message: "No subscribed devices match this audience yet.",
      };
    }
  }

  let targetSemesterNumber: number | null = null;
  if (notification.semester_id) {
    const { data: semRow, error: semErr } = await supabase
      .from("semesters")
      .select("number")
      .eq("id", notification.semester_id)
      .maybeSingle();
    if (semErr) {
      console.error("[dispatchPush:semester]", semErr);
      return {
        ok: false,
        sent: 0,
        failed: 0,
        message: "Could not resolve target semester for push.",
      };
    }
    if (!semRow) {
      return {
        ok: true,
        sent: 0,
        failed: 0,
        message: "No subscribed devices match this audience yet.",
      };
    }
    targetSemesterNumber = Number(semRow.number);
  }

  let subQuery = supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, branch_code, semester_number");

  if (targetBranchCodes) {
    subQuery = subQuery.in("branch_code", targetBranchCodes);
  }
  if (targetSemesterNumber !== null) {
    subQuery = subQuery.eq("semester_number", targetSemesterNumber);
  }

  const { data: subRows, error: subErr } = await subQuery;
  if (subErr) {
    console.error("[dispatchPush:subscriptions]", subErr);
    return {
      ok: false,
      sent: 0,
      failed: 0,
      message:
        subErr.code === "42P01"
          ? "Push subscriptions table not found. Please run migration 030 in Supabase first."
          : "Could not load push subscribers.",
    };
  }

  const subscriptions = (subRows ?? []) as StoredPushSubscription[];
  if (subscriptions.length === 0) {
    return {
      ok: true,
      sent: 0,
      failed: 0,
      message: "No subscribed devices match this audience yet.",
    };
  }

  let result: Awaited<ReturnType<typeof sendPushToSubscriptions>>;
  try {
    result = await sendPushToSubscriptions(subscriptions, {
      title: notification.title,
      body: notification.message ?? "",
      url: notification.link_url ?? "/",
      tag: `ayn-notif-${notification.id}`,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Push delivery crashed.";
    console.error("[dispatchPush:sendPushToSubscriptions]", err);
    return {
      ok: false,
      sent: 0,
      failed: subscriptions.length,
      message: `Push delivery error: ${detail}`,
    };
  }

  if (result.expiredEndpoints.length > 0) {
    await supabase
      .from("push_subscriptions")
      .delete()
      .in("endpoint", result.expiredEndpoints);
  }

  if (result.sent > 0) {
    await supabase
      .from("notifications")
      .update({
        push_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", notification.id);
  }

  return {
    ok: result.sent > 0,
    sent: result.sent,
    failed: result.failed,
    message:
      result.sent > 0
        ? `Push sent to ${result.sent} device${result.sent === 1 ? "" : "s"}${result.failed > 0 ? ` (${result.failed} failed${result.lastError ? `: ${result.lastError}` : ""})` : ""}.`
        : `Push failed for ${result.failed} device${result.failed === 1 ? "" : "s"}${result.lastError ? ` — ${result.lastError}` : ""}.`,
  };
}

export async function createNotificationAction(
  input: CustomNotificationInput
): Promise<{ ok: boolean; message: string }> {
  const { profile } = await requireMainAdmin();
  const parsed = customNotificationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the form fields.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: inserted, error } = await supabase
    .from("notifications")
    .insert({
      title: parsed.data.title,
      message: parsed.data.message,
      badge: parsed.data.badge,
      branch_ids: parsed.data.branch_ids,
      semester_id: parsed.data.semester_id,
      link_url: parsed.data.link_url,
      is_pinned: parsed.data.is_pinned,
      is_active: parsed.data.is_active,
      expires_on: parsed.data.expires_on,
      created_by: profile.user_id,
    })
    .select("id, title, message, link_url, branch_ids, semester_id")
    .single();

  if (error || !inserted) {
    console.error("[createNotificationAction]", error);
    return {
      ok: false,
      message:
        error?.code === "42P01"
          ? "Notifications table not found. Please run migration 029 in Supabase first."
          : "Could not publish notification.",
    };
  }

  let message = "Notification published.";
  if (input.send_push) {
    const pushRes = await dispatchPushForNotification(supabase, inserted);
    message = pushRes.ok
      ? `Notification published. ${pushRes.message}`
      : `Notification published, but push failed: ${pushRes.message}`;
  }

  revalidateTag("custom-notifications");
  revalidatePath("/");
  revalidatePath("/admin/notifications");
  return { ok: true, message };
}

export async function sendPushForNotificationAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid notification identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: notification, error } = await supabase
    .from("notifications")
    .select("id, title, message, link_url, branch_ids, semester_id")
    .eq("id", id)
    .maybeSingle();

  if (error || !notification) {
    return { ok: false, message: "Notification not found." };
  }

  const pushRes = await dispatchPushForNotification(supabase, notification);
  revalidatePath("/admin/notifications");
  return { ok: pushRes.ok, message: pushRes.message };
}

export async function updateNotificationAction(
  id: string,
  input: CustomNotificationInput
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid notification identifier." };
  }

  const parsed = customNotificationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the form fields.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .update({
      title: parsed.data.title,
      message: parsed.data.message,
      badge: parsed.data.badge,
      branch_ids: parsed.data.branch_ids,
      semester_id: parsed.data.semester_id,
      link_url: parsed.data.link_url,
      is_pinned: parsed.data.is_pinned,
      is_active: parsed.data.is_active,
      expires_on: parsed.data.expires_on,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    console.error("[updateNotificationAction]", error);
    return { ok: false, message: "Could not update notification." };
  }

  revalidateTag("custom-notifications");
  revalidatePath("/");
  revalidatePath("/admin/notifications");
  return { ok: true, message: "Notification updated." };
}

export async function toggleNotificationPinAction(
  id: string,
  isPinned: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid notification identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_pinned: isPinned, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error("[toggleNotificationPinAction]", error);
    return { ok: false, message: "Could not update pin state." };
  }

  revalidateTag("custom-notifications");
  revalidatePath("/");
  revalidatePath("/admin/notifications");
  return { ok: true, message: isPinned ? "Pinned to top." : "Unpinned." };
}

export async function toggleNotificationActiveAction(
  id: string,
  isActive: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid notification identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error("[toggleNotificationActiveAction]", error);
    return { ok: false, message: "Could not update visibility." };
  }

  revalidateTag("custom-notifications");
  revalidatePath("/");
  revalidatePath("/admin/notifications");
  return {
    ok: true,
    message: isActive ? "Notification active." : "Notification hidden.",
  };
}

export async function deleteNotificationAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid notification identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteNotificationAction]", error);
    return { ok: false, message: "Could not delete notification." };
  }

  revalidateTag("custom-notifications");
  revalidatePath("/");
  revalidatePath("/admin/notifications");
  return { ok: true, message: "Notification deleted." };
}
