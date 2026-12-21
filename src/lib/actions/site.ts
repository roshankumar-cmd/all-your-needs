"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMainAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { sanitizeFileName } from "@/lib/utils";

const ALLOWED_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^https?:\/\//i.test(v),
    "Links must start with http:// or https://"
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
}): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Contact form is unavailable in Preview Mode.",
    };
  }

  const parsed = contactMessageSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Please check your inputs.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("contact_messages").insert({
    sender_name: parsed.data.sender_name,
    sender_email: parsed.data.sender_email,
    batch_label: parsed.data.batch_label,
    subject: parsed.data.subject,
    message: parsed.data.message,
    is_read: false,
  });

  if (error) {
    return { ok: false, message: "Could not send message. Please try again." };
  }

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

  if (error) return { ok: false, message: error.message };

  revalidatePath("/about");
  revalidatePath("/contact");
  revalidatePath("/admin/site");
  return { ok: true, message: "About & Contact details saved." };
}

// ----------------------------------------------------------------------------
// Main Admin: Team Member Photo Upload (public-docs/site/team/...)
// ----------------------------------------------------------------------------
export async function uploadTeamPhotoAction(formData: FormData): Promise<{
  ok: boolean;
  message: string;
  photo_path?: string;
  photo_url?: string;
}> {
  await requireMainAdmin();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, message: "Please select an image file." };
  }
  if (!ALLOWED_PHOTO_TYPES.includes(file.type as (typeof ALLOWED_PHOTO_TYPES)[number])) {
    return {
      ok: false,
      message: "Only JPEG, PNG, WebP, or GIF images are allowed.",
    };
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return { ok: false, message: "Photo must be 5 MB or smaller." };
  }

  const safeName = sanitizeFileName(file.name, file.type);
  const path = `site/team/${crypto.randomUUID()}-${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.storage
    .from("public-docs")
    .upload(path, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (error) return { ok: false, message: error.message };

  const { data: pub } = supabase.storage.from("public-docs").getPublicUrl(path);
  return {
    ok: true,
    message: "Photo uploaded.",
    photo_path: path,
    photo_url: pub.publicUrl,
  };
}

// ----------------------------------------------------------------------------
// Main Admin: Create / Update / Delete Team Members
// ----------------------------------------------------------------------------
const teamMemberSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  full_name: z.string().trim().min(1, "Enter a name.").max(120),
  role_title: z.string().trim().min(1, "Enter a role title.").max(100),
  branch_label: optionalText(60),
  bio: optionalText(1000),
  photo_path: optionalText(300),
  photo_url: optionalUrl,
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
    photo_url: input.photo_url ?? "",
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
  if (
    fields.photo_path &&
    (fields.photo_path.includes("..") || !fields.photo_path.startsWith("site/team/"))
  ) {
    return { ok: false, message: "Invalid photo path." };
  }

  if (id) {
    const { data: existing } = await supabase
      .from("team_members")
      .select("photo_path")
      .eq("id", id)
      .maybeSingle();

    const { error } = await supabase
      .from("team_members")
      .update(fields)
      .eq("id", id);
    if (error) return { ok: false, message: error.message };

    // Remove replaced storage photo cleanly
    if (
      existing?.photo_path &&
      existing.photo_path !== fields.photo_path &&
      existing.photo_path.startsWith("site/team/")
    ) {
      await supabase.storage.from("public-docs").remove([existing.photo_path]);
    }
  } else {
    const { error } = await supabase.from("team_members").insert(fields);
    if (error) return { ok: false, message: error.message };
  }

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
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("team_members")
    .select("photo_path, full_name")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase.from("team_members").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  if (existing?.photo_path && existing.photo_path.startsWith("site/team/")) {
    await supabase.storage.from("public-docs").remove([existing.photo_path]);
  }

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
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("contact_messages")
    .update({ is_read: isRead })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/site");
  revalidatePath("/admin", "layout");
  return { ok: true, message: isRead ? "Marked as read." : "Marked as unread." };
}

export async function deleteContactMessageAction(
  id: string
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("contact_messages").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/site");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Message deleted." };
}
