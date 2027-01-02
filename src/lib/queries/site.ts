import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type {
  ContactMessage,
  CustomNotification,
  HomepageUpdate,
  SiteSettings,
  TeamMember,
} from "@/types/database";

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
    const { data } = await supabase
      .from("site_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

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
    const { data } = await supabase
      .from("site_settings")
      .select("support_enabled")
      .eq("id", "default")
      .maybeSingle();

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
    const { data } = await supabase
      .from("team_members")
      .select("*")
      .eq("is_visible", true)
      .order("is_creator", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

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
  const { data } = await supabase
    .from("team_members")
    .select("*")
    .order("is_creator", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-docs`
    : null;

  return ((data ?? []) as TeamMember[]).map((m) => resolveTeamPhotoUrl(m, base));
}

export async function getContactMessages(): Promise<ContactMessage[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("contact_messages")
    .select("*")
    .order("is_read", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(200);

  return (data ?? []) as ContactMessage[];
}

const fetchPublicHomepageUpdatesCached = unstable_cache(
  async (limit: number): Promise<HomepageUpdate[]> => {
    const supabase = createPublicSupabaseClient();
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());

    const { data, error } = await supabase
      .from("homepage_updates")
      .select("*")
      .eq("is_active", true)
      .or(`expires_on.is.null,expires_on.gte.${todayIst}`)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return data as HomepageUpdate[];
  },
  ["homepage-updates"],
  { revalidate: REVALIDATE_SECONDS, tags: ["homepage-updates"] }
);

export const getPublicHomepageUpdates = cache(
  async (limit = 3): Promise<HomepageUpdate[]> => {
    if (!isSupabaseConfigured()) return [];
    return fetchPublicHomepageUpdatesCached(limit);
  }
);

export async function getAllHomepageUpdates(): Promise<HomepageUpdate[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("homepage_updates")
    .select("*")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !data) return [];
  return data as HomepageUpdate[];
}

const fetchPublicNotificationsCached = unstable_cache(
  async (limit: number): Promise<CustomNotification[]> => {
    const supabase = createPublicSupabaseClient();
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());

    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("is_active", true)
      .or(`expires_on.is.null,expires_on.gte.${todayIst}`)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return data as CustomNotification[];
  },
  ["custom-notifications"],
  { revalidate: REVALIDATE_SECONDS, tags: ["custom-notifications"] }
);

export const getPublicNotifications = cache(
  async (limit = 30): Promise<CustomNotification[]> => {
    if (!isSupabaseConfigured()) return [];
    return fetchPublicNotificationsCached(limit);
  }
);

export async function getAllNotifications(): Promise<CustomNotification[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !data) return [];
  return data as CustomNotification[];
}

export interface PushSubscriberDevice {
  id: string;
  branch_code: string | null;
  semester_number: number | null;
  user_agent: string | null;
  created_at: string;
  updated_at: string;
}

export async function getPushSubscriberCount(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const supabase = await createServerSupabaseClient();
  const { count, error } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true });

  if (error) return 0;
  return count ?? 0;
}

export async function getPushSubscribers(): Promise<PushSubscriberDevice[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, branch_code, semester_number, user_agent, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error || !data) return [];
  return data as PushSubscriberDevice[];
}
