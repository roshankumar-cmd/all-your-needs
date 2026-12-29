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
    .max(max, `Must be at most ${max} characters.`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

async function writeSiteAuditLog(entry: {
  actor_id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!isServiceRoleConfigured()) return;
  try {
    const adminClient = createAdminSupabaseClient();
    const { error } = await adminClient.from("audit_logs").insert({
      actor_id: entry.actor_id,
      actor_email: entry.actor_email,
      action: entry.action,
      entity_type: entry.entity_type,
      entity_id: entry.entity_id ?? null,
      metadata: entry.metadata ?? {},
    });
    if (error) console.error("[writeSiteAuditLog]", error);
  } catch (err) {
    console.error("[writeSiteAuditLog]", err);
  }
}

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
const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || /^\+?[0-9\s().-]{7,25}$/.test(v), {
    message: "Enter a valid phone number (digits, spaces, +, -, or parentheses).",
  });

const siteSettingsSchema = z.object({
  about_tagline: z.string().trim().min(1, "Enter a short tagline.").max(180),
  about_story: z.string().trim().min(1, "Enter an About description.").max(3000),
  contact_email: optionalEmail,
  contact_phone: optionalPhone,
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
  const admin = await requireMainAdmin();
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

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "update_site_settings",
    entity_type: "site_settings",
    entity_id: "default",
  });

  revalidateTag("site-settings");
  revalidatePath("/about");
  revalidatePath("/contact");
  revalidatePath("/admin/site");
  return { ok: true, message: "About & Contact details saved." };
}

const aboutSettingsSchema = z.object({
  about_tagline: z.string().trim().min(1, "Enter a short tagline.").max(180),
  about_story: z.string().trim().min(1, "Enter an About description.").max(3000),
});

export async function updateAboutSettingsAction(input: {
  about_tagline: string;
  about_story: string;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const parsed = aboutSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the About fields.",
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
    console.error("[updateAboutSettingsAction]", error);
    return { ok: false, message: "Could not save About details." };
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "update_about_settings",
    entity_type: "site_settings",
    entity_id: "default",
  });

  revalidateTag("site-settings");
  revalidatePath("/about");
  revalidatePath("/admin/site");
  return { ok: true, message: "About details saved." };
}

const contactSettingsSchema = z.object({
  contact_email: optionalEmail,
  contact_phone: optionalPhone,
  contact_location: optionalText(160),
  response_hours: optionalText(120),
  github_url: optionalUrl,
  linkedin_url: optionalUrl,
  instagram_url: optionalUrl,
  website_url: optionalUrl,
});

export async function updateContactSettingsAction(input: {
  contact_email?: string;
  contact_phone?: string;
  contact_location?: string;
  response_hours?: string;
  github_url?: string;
  linkedin_url?: string;
  instagram_url?: string;
  website_url?: string;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const parsed = contactSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check the Contact fields.",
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
    console.error("[updateContactSettingsAction]", error);
    return { ok: false, message: "Could not save Contact details." };
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "update_contact_settings",
    entity_type: "site_settings",
    entity_id: "default",
  });

  revalidateTag("site-settings");
  revalidatePath("/contact");
  revalidatePath("/about");
  revalidatePath("/admin/site");
  return { ok: true, message: "Contact details saved." };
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
  const admin = await requireMainAdmin();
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

  // Remove replaced or cleared QR image from storage cleanly (non-blocking)
  if (
    existing?.support_qr_path &&
    existing.support_qr_path !== fields.support_qr_path &&
    isSafeSiteMediaPath(existing.support_qr_path, "site/support/")
  ) {
    try {
      const { error: rmErr } = await supabase.storage
        .from("public-docs")
        .remove([existing.support_qr_path]);
      if (rmErr) console.error("[updateSupportSettingsAction:cleanupQr]", rmErr);
    } catch (rmErr) {
      console.error("[updateSupportSettingsAction:cleanupQr]", rmErr);
    }
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "update_support_settings",
    entity_type: "site_settings",
    entity_id: "default",
    metadata: { support_enabled: fields.support_enabled, has_qr: Boolean(fields.support_qr_path) },
  });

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

export async function toggleSupportEnabledAction(
  enabled: boolean
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (typeof enabled !== "boolean") {
    return { ok: false, message: "Invalid toggle value." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("site_settings").upsert(
    {
      id: "default",
      support_enabled: enabled,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error("[toggleSupportEnabledAction]", error);
    return { ok: false, message: "Could not update support page visibility." };
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "toggle_support_enabled",
    entity_type: "site_settings",
    entity_id: "default",
    metadata: { support_enabled: enabled },
  });

  revalidateTag("site-settings");
  revalidatePath("/", "layout");
  revalidatePath("/support");
  revalidatePath("/admin/site");
  return {
    ok: true,
    message: enabled
      ? "Support page is now visible on the public site."
      : "Support page is now hidden from the public site.",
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
  sort_order: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? 0 : v),
    z.coerce.number().int().min(0).max(999)
  ),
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
  const admin = await requireMainAdmin();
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

    // Remove replaced storage photo cleanly (non-blocking)
    if (
      existing?.photo_path &&
      existing.photo_path !== fields.photo_path &&
      isSafeSiteMediaPath(existing.photo_path, "site/team/")
    ) {
      try {
        const { error: rmErr } = await supabase.storage
          .from("public-docs")
          .remove([existing.photo_path]);
        if (rmErr) console.error("[upsertTeamMemberAction:cleanupPhoto]", rmErr);
      } catch (rmErr) {
        console.error("[upsertTeamMemberAction:cleanupPhoto]", rmErr);
      }
    }
  } else {
    const { error } = await supabase.from("team_members").insert(rowPayload);
    if (error) {
      console.error("[upsertTeamMemberAction:insert]", error);
      return { ok: false, message: "Could not add member." };
    }
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: id ? "update_team_member" : "create_team_member",
    entity_type: "team_members",
    entity_id: id ?? null,
    metadata: { full_name: fields.full_name, is_visible: fields.is_visible },
  });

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
  const admin = await requireMainAdmin();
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
    try {
      const { error: rmErr } = await supabase.storage
        .from("public-docs")
        .remove([existing.photo_path]);
      if (rmErr) console.error("[deleteTeamMemberAction:cleanupPhoto]", rmErr);
    } catch (rmErr) {
      console.error("[deleteTeamMemberAction:cleanupPhoto]", rmErr);
    }
  }

  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "delete_team_member",
    entity_type: "team_members",
    entity_id: id,
    metadata: { full_name: existing?.full_name ?? null },
  });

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
  const admin = await requireMainAdmin();
  if (!isValidUuid(id)) {
    return { ok: false, message: "Invalid message identifier." };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("contact_messages").delete().eq("id", id);
  if (error) {
    console.error("[deleteContactMessageAction]", error);
    return { ok: false, message: "Could not delete message." };
  }
  await writeSiteAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "delete_contact_message",
    entity_type: "contact_messages",
    entity_id: id,
  });
  revalidateTag("admin-badges");
  revalidatePath("/admin/site");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Message deleted." };
}
