import { cache } from "react";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  VERIFIED_USER_HEADER,
  verifyVerifiedUserHeader,
} from "@/lib/supabase/middleware";
import type { AdminProfile, AdminScope, ContentEntityType } from "@/types/database";

export interface AuthenticatedAdmin {
  userId: string;
  email: string;
  profile: AdminProfile;
  scopes: AdminScope[];
}

export const getCurrentAdmin = cache(async (): Promise<AuthenticatedAdmin | null> => {
  if (!isSupabaseConfigured()) return null;

  const [supabase, reqHeaders] = await Promise.all([
    createServerSupabaseClient(),
    headers(),
  ]);

  let userId = await verifyVerifiedUserHeader(reqHeaders.get(VERIFIED_USER_HEADER));
  if (!userId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }

  if (!userId) return null;

  const [{ data: profile, error: profileErr }, { data: scopes, error: scopesErr }] =
    await Promise.all([
      supabase
        .from("admin_profiles")
        .select("*")
        .eq("user_id", userId)
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("admin_scopes")
        .select("*")
        .eq("user_id", userId),
    ]);

  if (profileErr) {
    console.error("[getCurrentAdmin:profile]", profileErr);
    return null;
  }
  if (!profile) return null;

  const isUnrestricted = profile.role === "main_admin" || profile.has_all_access;
  if (!isUnrestricted && scopesErr) {
    console.error("[getCurrentAdmin:scopes]", scopesErr);
    return null;
  }

  return {
    userId,
    email: profile.email,
    profile: profile as AdminProfile,
    scopes: isUnrestricted ? [] : ((scopes ?? []) as AdminScope[]),
  };
});

export interface AdminBadgeCounts {
  pendingApprovals: number;
  unreadContacts: number;
}

const fetchCachedAdminBadgeCounts = unstable_cache(
  async (): Promise<AdminBadgeCounts> => {
    if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
      return { pendingApprovals: 0, unreadContacts: 0 };
    }
    const adminClient = createAdminSupabaseClient();
    const [pendingRes, unreadRes] = await Promise.all([
      adminClient
        .from("pending_edits")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      adminClient
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false),
    ]);
    if (pendingRes.error) {
      throw new Error(`Failed to fetch pending approvals count: ${pendingRes.error.message}`);
    }
    if (unreadRes.error) {
      throw new Error(`Failed to fetch unread contacts count: ${unreadRes.error.message}`);
    }
    return {
      pendingApprovals: pendingRes.count ?? 0,
      unreadContacts: unreadRes.count ?? 0,
    };
  },
  ["admin-badge-counts"],
  { revalidate: 60, tags: ["admin-badges"] }
);

export const getAdminBadgeCounts = cache(async (): Promise<AdminBadgeCounts> => {
  if (isServiceRoleConfigured()) {
    return fetchCachedAdminBadgeCounts();
  }
  const supabase = await createServerSupabaseClient();
  const [pendingRes, unreadRes] = await Promise.all([
    supabase
      .from("pending_edits")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false),
  ]);
  if (pendingRes.error) console.error("[getAdminBadgeCounts:pending]", pendingRes.error);
  if (unreadRes.error) console.error("[getAdminBadgeCounts:unread]", unreadRes.error);
  return {
    pendingApprovals: pendingRes.count ?? 0,
    unreadContacts: unreadRes.count ?? 0,
  };
});

export const getPendingApprovalsCount = cache(async (): Promise<number> => {
  const counts = await getAdminBadgeCounts();
  return counts.pendingApprovals;
});

export async function requireAdmin(): Promise<AuthenticatedAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) {
    redirect("/admin/login");
  }
  return admin;
}

export async function requireMainAdmin(): Promise<AuthenticatedAdmin> {
  const admin = await requireAdmin();
  if (admin.profile.role !== "main_admin") {
    redirect("/admin");
  }
  return admin;
}

export function canAdminManageScope(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType,
  branchId: string | null,
  semesterId: string | null,
  subjectId: string | null
): boolean {
  if (admin.profile.role === "main_admin") return true;
  if (admin.profile.has_all_access) return true;

  return admin.scopes.some((scope) => {
    const branchOk = !scope.branch_id || scope.branch_id === branchId;
    const semOk = !scope.semester_id || scope.semester_id === semesterId;
    const subjOk =
      entityType === "opportunities" ||
      entityType === "announcements" ||
      !scope.subject_id ||
      scope.subject_id === subjectId;
    if (!branchOk || !semOk || !subjOk) return false;

    switch (entityType) {
      case "daily_updates":
        return scope.can_manage_daily;
      case "class_notes":
        return scope.can_manage_notes;
      case "assignments":
        return scope.can_manage_assignments;
      case "syllabus_topics":
        return scope.can_manage_syllabus;
      case "important_questions":
        return scope.can_manage_questions;
      case "exams":
        return scope.can_manage_exams;
      case "opportunities":
        return scope.can_manage_opportunities;
      case "announcements":
        return scope.can_manage_announcements;
    }
  });
}

export function canAdminManageBranches(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType,
  branchIds: string[] | null,
  semesterId: string | null,
  subjectId: string | null
): boolean {
  if (!branchIds || branchIds.length === 0) {
    return canAdminManageScope(admin, entityType, null, semesterId, subjectId);
  }
  return branchIds.every((id) =>
    canAdminManageScope(admin, entityType, id, semesterId, subjectId)
  );
}

export function canAdminSeeEntitySection(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType
): boolean {
  if (admin.profile.role === "main_admin") return true;
  if (admin.profile.has_all_access) return true;
  return admin.scopes.some((scope) => scopeAllowsEntity(scope, entityType));
}

function scopeAllowsEntity(
  scope: AdminScope,
  entityType: ContentEntityType
): boolean {
  switch (entityType) {
    case "daily_updates":
      return scope.can_manage_daily;
    case "class_notes":
      return scope.can_manage_notes;
    case "assignments":
      return scope.can_manage_assignments;
    case "syllabus_topics":
      return scope.can_manage_syllabus;
    case "important_questions":
      return scope.can_manage_questions;
    case "exams":
      return scope.can_manage_exams;
    case "opportunities":
      return scope.can_manage_opportunities;
    case "announcements":
      return scope.can_manage_announcements;
  }
}

export interface AdminAllowedScopeIds {
  branchIds: string[] | null;
  semesterIds: string[] | null;
  subjectIds: string[] | null;
}

/**
 * Returns the union of allowed branch/semester/subject IDs for a scoped sub-admin,
 * or `null` per dimension when unrestricted (main admin, has_all_access, or wildcard scope).
 */
export function getAdminAllowedScopeIds(
  admin: AuthenticatedAdmin,
  entityType?: ContentEntityType
): AdminAllowedScopeIds {
  if (admin.profile.role === "main_admin" || admin.profile.has_all_access) {
    return { branchIds: null, semesterIds: null, subjectIds: null };
  }
  const matching = entityType
    ? admin.scopes.filter((s) => scopeAllowsEntity(s, entityType))
    : admin.scopes;

  const branchIds = matching.some((s) => !s.branch_id)
    ? null
    : Array.from(new Set(matching.map((s) => s.branch_id).filter(Boolean) as string[]));
  const semesterIds = matching.some((s) => !s.semester_id)
    ? null
    : Array.from(new Set(matching.map((s) => s.semester_id).filter(Boolean) as string[]));
  const isGlobal = entityType === "opportunities" || entityType === "announcements";
  const subjectIds =
    isGlobal || matching.some((s) => !s.subject_id)
      ? null
      : Array.from(new Set(matching.map((s) => s.subject_id).filter(Boolean) as string[]));

  return { branchIds, semesterIds, subjectIds };
}

