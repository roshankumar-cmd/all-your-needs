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

  const [{ data: profile }, { data: scopes }] = await Promise.all([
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

  if (!profile) return null;

  const isUnrestricted = profile.role === "main_admin" || profile.has_all_access;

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
  deletedItems: number;
}

const fetchCachedAdminBadgeCounts = unstable_cache(
  async (): Promise<AdminBadgeCounts> => {
    if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
      return { pendingApprovals: 0, unreadContacts: 0, deletedItems: 0 };
    }
    const adminClient = createAdminSupabaseClient();
    const [pendingRes, unreadRes, deletedRes] = await Promise.all([
      adminClient
        .from("pending_edits")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      adminClient
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false),
      adminClient
        .from("deleted_items")
        .select("id", { count: "exact", head: true }),
    ]);
    return {
      pendingApprovals: pendingRes.count ?? 0,
      unreadContacts: unreadRes.count ?? 0,
      deletedItems: deletedRes.error ? 0 : (deletedRes.count ?? 0),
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
  const [pendingRes, unreadRes, deletedRes] = await Promise.all([
    supabase
      .from("pending_edits")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("contact_messages")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false),
    supabase
      .from("deleted_items")
      .select("id", { count: "exact", head: true }),
  ]);
  return {
    pendingApprovals: pendingRes.count ?? 0,
    unreadContacts: unreadRes.count ?? 0,
    deletedItems: deletedRes.error ? 0 : (deletedRes.count ?? 0),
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

export function isUnrestrictedAdmin(admin: AuthenticatedAdmin): boolean {
  return admin.profile.role === "main_admin" || admin.profile.has_all_access;
}

export function getEntityScopes(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType
): AdminScope[] {
  return admin.scopes.filter((scope) => {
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

export function canAdminSeeEntitySection(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType
): boolean {
  if (isUnrestrictedAdmin(admin)) return true;
  return getEntityScopes(admin, entityType).length > 0;
}

export function canAdminViewContentRow(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType,
  row: {
    branch_id?: string | null;
    branch_ids?: string[] | null;
    semester_id?: string | null;
    subject_id?: string | null;
  }
): boolean {
  if (isUnrestrictedAdmin(admin)) return true;
  const scopes = getEntityScopes(admin, entityType);
  if (scopes.length === 0) return false;

  const rowBranchIds =
    Array.isArray(row.branch_ids) && row.branch_ids.length > 0
      ? row.branch_ids
      : row.branch_id
        ? [row.branch_id]
        : null;

  return scopes.some((scope) => {
    const branchOk =
      !scope.branch_id ||
      rowBranchIds === null ||
      rowBranchIds.includes(scope.branch_id);
    const semOk =
      !scope.semester_id ||
      !row.semester_id ||
      scope.semester_id === row.semester_id;
    const subjOk =
      entityType === "opportunities" ||
      entityType === "announcements" ||
      !scope.subject_id ||
      !row.subject_id ||
      scope.subject_id === row.subject_id;
    return branchOk && semOk && subjOk;
  });
}

export function filterAdminScopeOptions<
  B extends { id: string },
  Sem extends { id: string },
  Subj extends { id: string },
  Off extends { subject_id: string; branch_id: string; semester_id: string; session_id: string },
>(
  admin: AuthenticatedAdmin,
  entityType: ContentEntityType,
  data: {
    branches: B[];
    semesters: Sem[];
    subjects: Subj[];
    offerings: Off[];
  }
): {
  branches: B[];
  semesters: Sem[];
  subjects: Subj[];
  offerings: Off[];
  hasAllBranchesAccess: boolean;
} {
  if (isUnrestrictedAdmin(admin)) {
    return { ...data, hasAllBranchesAccess: true };
  }

  const scopes = getEntityScopes(admin, entityType);
  const hasAllBranchesAccess = scopes.some((s) => !s.branch_id);
  const hasAllSemesters = scopes.some((s) => !s.semester_id);
  const hasAllSubjects =
    entityType === "opportunities" ||
    entityType === "announcements" ||
    scopes.some((s) => !s.subject_id);

  const allowedBranchIds = new Set(
    scopes.map((s) => s.branch_id).filter((id): id is string => Boolean(id))
  );
  const allowedSemesterIds = new Set(
    scopes.map((s) => s.semester_id).filter((id): id is string => Boolean(id))
  );
  const allowedSubjectIds = new Set(
    scopes.map((s) => s.subject_id).filter((id): id is string => Boolean(id))
  );

  const branches = hasAllBranchesAccess
    ? data.branches
    : data.branches.filter((b) => allowedBranchIds.has(b.id));

  const semesters = hasAllSemesters
    ? data.semesters
    : data.semesters.filter((s) => allowedSemesterIds.has(s.id));

  const offerings = data.offerings.filter((o) =>
    scopes.some(
      (scope) =>
        (!scope.branch_id || scope.branch_id === o.branch_id) &&
        (!scope.semester_id || scope.semester_id === o.semester_id) &&
        (!scope.subject_id || scope.subject_id === o.subject_id)
    )
  );

  let subjects: Subj[];
  if (!hasAllSubjects) {
    subjects = data.subjects.filter((s) => allowedSubjectIds.has(s.id));
  } else if (
    entityType !== "opportunities" &&
    entityType !== "announcements" &&
    data.offerings.length > 0
  ) {
    const offeredSubjectIds = new Set(offerings.map((o) => o.subject_id));
    subjects = data.subjects.filter((s) => offeredSubjectIds.has(s.id));
  } else {
    subjects = data.subjects;
  }

  return { branches, semesters, subjects, offerings, hasAllBranchesAccess };
}

