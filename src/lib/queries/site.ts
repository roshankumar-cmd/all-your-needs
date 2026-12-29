import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { ContactMessage, SiteSettings, TeamMember } from "@/types/database";

const REVALIDATE_SECONDS = 300;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: "default",
  about_tagline: "Built by students, for every lecture day.",
  about_story:
    "All Your Needs was created to keep daily class overviews, notes, homework, assignments, syllabus progress, important questions, exams, hackathons, and announcements in one calm, organized place.",
  contact_email: "krroshan24122008@gmail.com",
  contact_phone: null,
  contact_location: null,
  response_hours: "Usually replies within 24 hours",
  github_url: null,
  linkedin_url: null,
  instagram_url: null,
  website_url: null,
  support_enabled: true,
  support_account_name: "Roshan Kumar",
  support_upi_id: null,
  support_qr_path: null,
  support_qr_url: null,
  updated_at: new Date(0).toISOString(),
};

export const DEFAULT_TEAM_MEMBERS: TeamMember[] = [
  {
    id: "preview-creator",
    full_name: "Roshan Kumar",
    role_title: "Creator & Main Admin",
    branch_label: "B.Tech CSE",
    bio: "Creator of All Your Needs. Update this bio and upload your photo anytime from Admin -> About & Contact.",
    photo_path: null,
    photo_url: null,
    is_creator: true,
    email: "krroshan24122008@gmail.com",
    github_url: null,
    linkedin_url: null,
    instagram_url: null,
    sort_order: 0,
    is_visible: true,
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
  },
];

function encodeStoragePath(storagePath: string): string {
  return storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function resolveTeamPhotoUrl(
  member: TeamMember,
  supabasePublicBase: string | null
): TeamMember {
  if (member.photo_path && supabasePublicBase) {
    return {
      ...member,
      photo_url: `${supabasePublicBase}/${encodeStoragePath(member.photo_path)}`,
    };
  }
  return member;
}

const fetchSiteSettingsCached = unstable_cache(
  async (): Promise<SiteSettings> => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) throw new Error(`Failed to fetch site settings: ${error.message}`);
    if (!data) return DEFAULT_SITE_SETTINGS;
    const raw = data as Partial<SiteSettings>;
    const settings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      ...raw,
      support_enabled: raw.support_enabled ?? true,
    };
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-docs`
      : null;

    if (settings.support_qr_path && base) {
      return {
        ...settings,
        support_qr_url: `${base}/${encodeStoragePath(settings.support_qr_path)}`,
      };
    }
    return settings;
  },
  ["site-settings"],
  { revalidate: REVALIDATE_SECONDS, tags: ["site-settings"] }
);

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  if (!isSupabaseConfigured()) return DEFAULT_SITE_SETTINGS;
  return fetchSiteSettingsCached();
});

const fetchSupportEnabledCached = unstable_cache(
  async (): Promise<boolean> => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("support_enabled")
      .eq("id", "default")
      .maybeSingle();

    if (error) throw new Error(`Failed to fetch support flag: ${error.message}`);
    if (!data || typeof data.support_enabled !== "boolean") return true;
    return data.support_enabled;
  },
  ["support-enabled"],
  { revalidate: REVALIDATE_SECONDS, tags: ["site-settings"] }
);

export const getSupportEnabled = cache(async (): Promise<boolean> => {
  if (!isSupabaseConfigured()) return DEFAULT_SITE_SETTINGS.support_enabled;
  return fetchSupportEnabledCached();
});

const fetchPublicTeamMembersCached = unstable_cache(
  async (): Promise<TeamMember[]> => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("team_members")
      .select("*")
      .eq("is_visible", true)
      .order("is_creator", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) throw new Error(`Failed to fetch team members: ${error.message}`);
    if (!data || data.length === 0) return [];

    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-docs`
      : null;

    return (data as TeamMember[]).map((m) => resolveTeamPhotoUrl(m, base));
  },
  ["public-team-members"],
  { revalidate: REVALIDATE_SECONDS, tags: ["team-members"] }
);

export const getPublicTeamMembers = cache(async (): Promise<TeamMember[]> => {
  if (!isSupabaseConfigured()) return DEFAULT_TEAM_MEMBERS;
  return fetchPublicTeamMembersCached();
});

export async function getAllTeamMembers(): Promise<TeamMember[]> {
  if (!isSupabaseConfigured()) return DEFAULT_TEAM_MEMBERS;

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("team_members")
    .select("*")
    .order("is_creator", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[getAllTeamMembers]", error);
    throw new Error("Failed to load team members.");
  }

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-docs`
    : null;

  return ((data ?? []) as TeamMember[]).map((m) => resolveTeamPhotoUrl(m, base));
}

export interface ContactMessagesResult {
  messages: ContactMessage[];
  totalCount: number;
  unreadCount: number;
}

export async function getContactMessages(): Promise<ContactMessagesResult> {
  if (!isSupabaseConfigured()) {
    return { messages: [], totalCount: 0, unreadCount: 0 };
  }

  const supabase = await createServerSupabaseClient();
  const [listRes, unreadRes] = await Promise.all([
    supabase
      .from("contact_messages")
      .select("*", { count: "exact" })
      .order("is_read", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200),
    supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false),
  ]);

  if (listRes.error || unreadRes.error) {
    console.error("[getContactMessages]", listRes.error ?? unreadRes.error);
    throw new Error("Failed to load contact messages.");
  }

  const messages = (listRes.data ?? []) as ContactMessage[];
  return {
    messages,
    totalCount: listRes.count ?? messages.length,
    unreadCount: unreadRes.count ?? messages.filter((m) => !m.is_read).length,
  };
}
