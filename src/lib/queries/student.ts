import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  getPreviewAnnouncements,
  getPreviewAssignments,
  getPreviewDailyUpdates,
  getPreviewExams,
  getPreviewNotes,
  getPreviewOpportunities,
  getPreviewQuestions,
  getPreviewSyllabus,
  PREVIEW_BRANCHES,
  PREVIEW_SEMESTERS,
  PREVIEW_SESSION,
  PREVIEW_SUBJECTS,
} from "@/lib/preview-data";
import { buildStudentHref, parseSemSlug } from "@/lib/utils";
import type { NotificationItem } from "@/components/ui/notification-bell";
import type {
  AcademicSession,
  Announcement,
  Assignment,
  Branch,
  ClassNote,
  ContentEntityType,
  DailyUpdate,
  DocumentAttachment,
  Exam,
  ImportantQuestion,
  Opportunity,
  Semester,
  StudentContextData,
  Subject,
  SyllabusTopic,
} from "@/types/database";

const REVALIDATE_SECONDS = 300;

const fetchDirectoryOverviewCached = unstable_cache(
  async () => {
    const supabase = createPublicSupabaseClient();
    const [{ data: branches }, { data: semesters }, { data: sessions }] = await Promise.all([
      supabase.from("branches").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("semesters").select("*").order("number"),
      supabase.from("academic_sessions").select("*").order("is_current", { ascending: false }).limit(1),
    ]);

    return {
      branches: (branches ?? []) as Branch[],
      semesters: (semesters ?? []) as Semester[],
      session: (sessions?.[0] ?? PREVIEW_SESSION) as AcademicSession,
      isPreviewMode: false,
    };
  },
  ["directory-overview"],
  { revalidate: REVALIDATE_SECONDS, tags: ["structure"] }
);

export const getDirectoryOverview = cache(async (): Promise<{
  branches: Branch[];
  semesters: Semester[];
  session: AcademicSession;
  isPreviewMode: boolean;
}> => {
  if (!isSupabaseConfigured()) {
    return {
      branches: PREVIEW_BRANCHES,
      semesters: PREVIEW_SEMESTERS,
      session: PREVIEW_SESSION,
      isPreviewMode: true,
    };
  }
  return fetchDirectoryOverviewCached();
});

const fetchReferenceDataCached = unstable_cache(
  async () => {
    const supabase = createPublicSupabaseClient();
    const [
      { data: branches },
      { data: semesters },
      { data: sessions },
      { data: subjects },
    ] = await Promise.all([
      supabase.from("branches").select("*").order("sort_order"),
      supabase.from("semesters").select("*").order("number"),
      supabase
        .from("academic_sessions")
        .select("*")
        .order("is_current", { ascending: false }),
      supabase.from("subjects").select("*").order("code"),
    ]);

    return {
      branches: (branches ?? []) as Branch[],
      semesters: (semesters ?? []) as Semester[],
      sessions: (sessions ?? []) as AcademicSession[],
      subjects: (subjects ?? []) as Subject[],
    };
  },
  ["reference-data"],
  { revalidate: REVALIDATE_SECONDS, tags: ["structure"] }
);

/**
 * Cached static reference tables (branches, semesters, sessions, subjects)
 * shared by admin pages so switching admin tabs avoids 4 uncached DB queries.
 * Invalidated immediately by `revalidateStructure()` via tag `structure`.
 */
export const getCachedReferenceData = cache(async (): Promise<{
  branches: Branch[];
  semesters: Semester[];
  sessions: AcademicSession[];
  subjects: Subject[];
}> => {
  if (!isSupabaseConfigured()) {
    return {
      branches: PREVIEW_BRANCHES,
      semesters: PREVIEW_SEMESTERS,
      sessions: [PREVIEW_SESSION],
      subjects: PREVIEW_SUBJECTS,
    };
  }
  return fetchReferenceDataCached();
});

const fetchStudentContextCached = unstable_cache(
  async (normalizedBranch: string, semNumber: number): Promise<StudentContextData | null> => {
    const supabase = createPublicSupabaseClient();
    const [{ data: branches }, { data: semesters }, { data: sessions }] = await Promise.all([
      supabase.from("branches").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("semesters").select("*").order("number"),
      supabase.from("academic_sessions").select("*").eq("is_current", true).limit(1),
    ]);

    const branch = (branches ?? []).find((b) => b.code === normalizedBranch) as Branch | undefined;
    const semester = (semesters ?? []).find((s) => s.number === semNumber) as Semester | undefined;
    const session = (sessions?.[0] ?? null) as AcademicSession | null;

    if (!branch || !semester || !semester.is_active || !session) return null;

    const { data: offerings } = await supabase
      .from("subject_offerings")
      .select("sort_order, subject:subjects(*)")
      .eq("branch_id", branch.id)
      .eq("semester_id", semester.id)
      .eq("session_id", session.id)
      .eq("is_active", true)
      .order("sort_order");

    const subjects = (offerings ?? [])
      .map((o: any) => o.subject as Subject | null)
      .filter((s): s is Subject => Boolean(s && s.is_active));

    return {
      branch,
      semester,
      session,
      branches: (branches ?? []) as Branch[],
      semesters: (semesters ?? []) as Semester[],
      subjects,
      isPreviewMode: false,
    };
  },
  ["student-context"],
  { revalidate: REVALIDATE_SECONDS, tags: ["structure"] }
);

export const getStudentContext = cache(
  async (branchCode: string, semSlug: string): Promise<StudentContextData | null> => {
    const semNumber = parseSemSlug(semSlug);
    if (!semNumber) return null;

    const normalizedBranch = branchCode.toLowerCase();

    if (!isSupabaseConfigured()) {
      const branch = PREVIEW_BRANCHES.find((b) => b.code === normalizedBranch);
      const semester = PREVIEW_SEMESTERS.find((s) => s.number === semNumber);
      if (!branch || !semester || !semester.is_active) return null;
      return {
        branch,
        semester,
        session: PREVIEW_SESSION,
        branches: PREVIEW_BRANCHES,
        semesters: PREVIEW_SEMESTERS,
        subjects: semNumber === 1 ? PREVIEW_SUBJECTS : [],
        isPreviewMode: true,
      };
    }

    return fetchStudentContextCached(normalizedBranch, semNumber);
  }
);

function getSortedSubjectIdsKey(ctx: StudentContextData): string {
  return ctx.subjects
    .map((s) => s.id)
    .sort()
    .join(",");
}

function encodeStoragePath(storagePath: string): string {
  return storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function attachDocuments<T extends { id: string; documents?: DocumentAttachment[] }>(
  entityType: ContentEntityType,
  rows: T[]
): Promise<T[]> {
  if (rows.length === 0 || !isSupabaseConfigured()) return rows;
  const supabase = createPublicSupabaseClient();
  const ids = rows.map((r) => r.id);
  const { data: docs } = await supabase
    .from("documents")
    .select("id, entity_type, entity_id, bucket, storage_path, file_name, mime_type, size_bytes, created_at")
    .eq("entity_type", entityType)
    .in("entity_id", ids)
    .order("created_at", { ascending: true });

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const grouped = new Map<string, DocumentAttachment[]>();
  for (const doc of (docs ?? []) as DocumentAttachment[]) {
    const public_url = `${baseUrl}/storage/v1/object/public/${encodeURIComponent(doc.bucket)}/${encodeStoragePath(doc.storage_path)}`;
    const list = grouped.get(doc.entity_id) ?? [];
    list.push({ ...doc, public_url });
    grouped.set(doc.entity_id, list);
  }

  return rows.map((row) => ({
    ...row,
    documents: grouped.get(row.id) ?? [],
  }));
}

const fetchDailyUpdatesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("daily_updates")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("update_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(150);

    return attachDocuments("daily_updates", (data ?? []) as DailyUpdate[]);
  },
  ["daily-updates"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:daily_updates"] }
);

export const getDailyUpdates = cache(async (ctx: StudentContextData): Promise<DailyUpdate[]> => {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewDailyUpdates() : [];
  }
  const subjectIdsKey = getSortedSubjectIdsKey(ctx);
  if (!subjectIdsKey) return [];
  return fetchDailyUpdatesCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey);
});

const fetchClassNotesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("class_notes")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("topic_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(150);

    return attachDocuments("class_notes", (data ?? []) as ClassNote[]);
  },
  ["class-notes"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:class_notes"] }
);

export const getClassNotes = cache(async (ctx: StudentContextData): Promise<ClassNote[]> => {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewNotes() : [];
  }
  const subjectIdsKey = getSortedSubjectIdsKey(ctx);
  if (!subjectIdsKey) return [];
  return fetchClassNotesCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey);
});

const fetchAssignmentsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("assignments")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: false })
      .limit(150);

    return attachDocuments("assignments", (data ?? []) as Assignment[]);
  },
  ["assignments"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:assignments"] }
);

export const getAssignments = cache(async (ctx: StudentContextData): Promise<Assignment[]> => {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewAssignments() : [];
  }
  const subjectIdsKey = getSortedSubjectIdsKey(ctx);
  if (!subjectIdsKey) return [];
  return fetchAssignmentsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey);
});

const fetchSyllabusTopicsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("syllabus_topics")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("unit_number", { ascending: true })
      .order("sort_order", { ascending: true })
      .limit(500);

    return (data ?? []) as SyllabusTopic[];
  },
  ["syllabus-topics"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:syllabus_topics"] }
);

export const getSyllabusTopics = cache(async (ctx: StudentContextData): Promise<SyllabusTopic[]> => {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewSyllabus() : [];
  }
  const subjectIdsKey = getSortedSubjectIdsKey(ctx);
  if (!subjectIdsKey) return [];
  return fetchSyllabusTopicsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey);
});

const fetchImportantQuestionsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("important_questions")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("is_professor_marked", { ascending: false })
      .order("unit_number", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(200);

    return attachDocuments("important_questions", (data ?? []) as ImportantQuestion[]);
  },
  ["important-questions"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:important_questions"] }
);

export const getImportantQuestions = cache(
  async (ctx: StudentContextData): Promise<ImportantQuestion[]> => {
    if (ctx.isPreviewMode) {
      return ctx.semester.number === 1 ? getPreviewQuestions() : [];
    }
    const subjectIdsKey = getSortedSubjectIdsKey(ctx);
    if (!subjectIdsKey) return [];
    return fetchImportantQuestionsCached(
      ctx.session.id,
      ctx.semester.id,
      ctx.branch.id,
      subjectIdsKey
    );
  }
);

const fetchExamsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("exams")
      .select("*, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("exam_date", { ascending: true })
      .limit(100);

    return attachDocuments("exams", (data ?? []) as Exam[]);
  },
  ["exams"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:exams"] }
);

export const getExams = cache(async (ctx: StudentContextData): Promise<Exam[]> => {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewExams() : [];
  }
  const subjectIdsKey = getSortedSubjectIdsKey(ctx);
  if (!subjectIdsKey) return [];
  return fetchExamsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey);
});

const fetchOpportunitiesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("opportunities")
      .select("*, branch:branches(*), semester:semesters(*)")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("registration_deadline", { ascending: true, nullsFirst: false })
      .order("event_start_date", { ascending: true, nullsFirst: false })
      .limit(100);

    return attachDocuments("opportunities", (data ?? []) as Opportunity[]);
  },
  ["opportunities"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:opportunities"] }
);

export const getOpportunities = cache(async (ctx: StudentContextData): Promise<Opportunity[]> => {
  if (ctx.isPreviewMode) {
    return getPreviewOpportunities();
  }
  return fetchOpportunitiesCached(ctx.session.id, ctx.semester.id, ctx.branch.id);
});

const fetchAnnouncementsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("announcements")
      .select("*, branch:branches(*), semester:semesters(*)")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .order("is_pinned", { ascending: false })
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("announcement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);

    return attachDocuments("announcements", (data ?? []) as Announcement[]);
  },
  ["announcements"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:announcements"] }
);

export const getAnnouncements = cache(async (ctx: StudentContextData): Promise<Announcement[]> => {
  if (ctx.isPreviewMode) {
    return getPreviewAnnouncements();
  }
  return fetchAnnouncementsCached(ctx.session.id, ctx.semester.id, ctx.branch.id);
});

// ----------------------------------------------------------------------------
// Slim Shell Queries (for StudentLayout search index & "New" dots ONLY)
// Selects minimal columns with ZERO documents queries & per-entity cache tags.
// ----------------------------------------------------------------------------

const fetchShellDailyCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("daily_updates")
      .select("id, homework_text, homework_due_date, update_date, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("update_date", { ascending: false })
      .limit(120);
    return (data ?? []) as any[];
  },
  ["shell-daily"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:daily_updates"] }
);

const fetchShellNotesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("class_notes")
      .select("id, title, topic_date, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("topic_date", { ascending: false })
      .limit(150);
    return (data ?? []) as any[];
  },
  ["shell-notes"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:class_notes"] }
);

const fetchShellAssignmentsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("assignments")
      .select("id, title, due_at, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("created_at", { ascending: false })
      .limit(120);
    return (data ?? []) as any[];
  },
  ["shell-assignments"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:assignments"] }
);

const fetchShellSyllabusCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("syllabus_topics")
      .select("id, topic_title, unit_number, status, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("unit_number", { ascending: true })
      .limit(300);
    return (data ?? []) as any[];
  },
  ["shell-syllabus"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:syllabus_topics"] }
);

const fetchShellQuestionsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("important_questions")
      .select("id, question_text, marks, is_professor_marked, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("created_at", { ascending: false })
      .limit(150);
    return (data ?? []) as any[];
  },
  ["shell-questions"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:important_questions"] }
);

const fetchShellExamsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("exams")
      .select("id, title, exam_date, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("exam_date", { ascending: true })
      .limit(80);
    return (data ?? []) as any[];
  },
  ["shell-exams"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:exams"] }
);

const fetchShellOpportunitiesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("opportunities")
      .select("id, title, organizer, opportunity_type, registration_deadline, created_at, updated_at")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .order("registration_deadline", { ascending: true, nullsFirst: false })
      .limit(80);
    return (data ?? []) as any[];
  },
  ["shell-opportunities"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:opportunities"] }
);

const fetchShellAnnouncementsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string) => {
    const supabase = createPublicSupabaseClient();
    const { data } = await supabase
      .from("announcements")
      .select("id, title, priority, announcement_date, created_at, updated_at")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .order("announcement_date", { ascending: false })
      .limit(80);
    return (data ?? []) as any[];
  },
  ["shell-announcements"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:announcements"] }
);

export const getStudentShellData = cache(async (ctx: StudentContextData) => {
  if (ctx.isPreviewMode) {
    const sem1 = ctx.semester.number === 1;
    return {
      daily: sem1 ? getPreviewDailyUpdates() : [],
      notes: sem1 ? getPreviewNotes() : [],
      assignments: sem1 ? getPreviewAssignments() : [],
      syllabus: sem1 ? getPreviewSyllabus() : [],
      questions: sem1 ? getPreviewQuestions() : [],
      exams: sem1 ? getPreviewExams() : [],
      opportunities: getPreviewOpportunities(),
      announcements: getPreviewAnnouncements(),
    };
  }

  const subjectIds = ctx.subjects.map((s) => s.id).sort();
  const subjectIdsKey = subjectIds.join(",");

  const [daily, notes, assignments, syllabus, questions, exams, opportunities, announcements] =
    await Promise.all([
      subjectIds.length > 0
        ? fetchShellDailyCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      subjectIds.length > 0
        ? fetchShellNotesCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      subjectIds.length > 0
        ? fetchShellAssignmentsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      subjectIds.length > 0
        ? fetchShellSyllabusCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      subjectIds.length > 0
        ? fetchShellQuestionsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      subjectIds.length > 0
        ? fetchShellExamsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey)
        : Promise.resolve([]),
      fetchShellOpportunitiesCached(ctx.session.id, ctx.semester.id, ctx.branch.id),
      fetchShellAnnouncementsCached(ctx.session.id, ctx.semester.id, ctx.branch.id),
    ]);

  return {
    daily,
    notes,
    assignments,
    syllabus,
    questions,
    exams,
    opportunities,
    announcements,
  };
});

function getJoinedShortName(subject: unknown): string | null {
  if (!subject) return null;
  if (Array.isArray(subject)) {
    const first = subject[0] as { short_name?: string } | undefined;
    return first?.short_name ?? null;
  }
  return (subject as { short_name?: string }).short_name ?? null;
}

const fetchHomepageAcademicRowsCached = unstable_cache(
  async (sessionId: string) => {
    const supabase = createPublicSupabaseClient();
    const [
      { data: daily },
      { data: announcements },
      { data: exams },
      { data: assignments },
      { data: notes },
      { data: questions },
      { data: opportunities },
    ] = await Promise.all([
      supabase
        .from("daily_updates")
        .select("id, class_overview, highlights, homework_text, unit_name, update_date, branch_ids, semester_id, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("announcements")
        .select("id, title, priority, branch_ids, semester_id, created_at, updated_at")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("exams")
        .select("id, title, branch_ids, semester_id, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("assignments")
        .select("id, title, branch_ids, semester_id, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("class_notes")
        .select("id, title, branch_ids, semester_id, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("important_questions")
        .select("id, question_text, branch_ids, semester_id, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("opportunities")
        .select("id, title, organizer, branch_ids, semester_id, created_at, updated_at")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    return {
      daily: (daily ?? []) as any[],
      announcements: (announcements ?? []) as any[],
      exams: (exams ?? []) as any[],
      assignments: (assignments ?? []) as any[],
      notes: (notes ?? []) as any[],
      questions: (questions ?? []) as any[],
      opportunities: (opportunities ?? []) as any[],
    };
  },
  ["homepage-academic-notifications"],
  {
    revalidate: REVALIDATE_SECONDS,
    tags: [
      "content:daily_updates",
      "content:announcements",
      "content:exams",
      "content:assignments",
      "content:class_notes",
      "content:important_questions",
      "content:opportunities",
    ],
  }
);

export const getHomepageAcademicNotifications = cache(
  async (
    session: AcademicSession,
    branches: Branch[],
    semesters: Semester[],
    isPreviewMode: boolean
  ): Promise<NotificationItem[]> => {
    const activeSemesters = semesters.filter((s) => s.is_active);
    const defaultBranch = branches[0]?.code ?? "cse";
    const defaultSem =
      activeSemesters.find((s) => s.is_default)?.number ??
      activeSemesters[0]?.number ??
      semesters[0]?.number ??
      1;

    const branchById = new Map(branches.map((b) => [b.id, b]));
    const semById = new Map(semesters.map((s) => [s.id, s]));

    const resolveScope = (
      branchIds: string[] | null | undefined,
      semesterId: string | null | undefined,
      extra?: string | null
    ): { branchCode: string; semNum: number; subtitle: string | null } => {
      const matchedBranches = (branchIds ?? [])
        .map((id) => branchById.get(id))
        .filter((b): b is Branch => Boolean(b));
      const branchCode = matchedBranches[0]?.code ?? defaultBranch;
      const branchLabel =
        matchedBranches.length === 0 || matchedBranches.length >= branches.length
          ? "All Branches"
          : matchedBranches.map((b) => b.short_label).join(", ");

      const matchedSem = semesterId ? semById.get(semesterId) : undefined;
      const semNum =
        matchedSem && matchedSem.is_active ? matchedSem.number : defaultSem;
      const semLabel = matchedSem ? `Sem ${matchedSem.number}` : null;

      const parts = [branchLabel, semLabel, extra].filter(Boolean);
      return {
        branchCode,
        semNum,
        subtitle: parts.length > 0 ? parts.join(" · ") : null,
      };
    };

    const rows = isPreviewMode
      ? {
          daily: getPreviewDailyUpdates(),
          announcements: getPreviewAnnouncements(),
          exams: getPreviewExams(),
          assignments: getPreviewAssignments(),
          notes: getPreviewNotes(),
          questions: getPreviewQuestions(),
          opportunities: getPreviewOpportunities(),
        }
      : await fetchHomepageAcademicRowsCached(session.id);

    const items: NotificationItem[] = [
      ...rows.daily.map((d: any) => {
        const subjectName = getJoinedShortName(d.subject);
        const scope = resolveScope(d.branch_ids, d.semester_id, subjectName);
        const title =
          (typeof d.class_overview === "string" && d.class_overview.trim()) ||
          (typeof d.highlights === "string" && d.highlights.trim()) ||
          (typeof d.homework_text === "string" && d.homework_text.trim()) ||
          (subjectName ? `${subjectName} class update` : "Daily class update");
        return {
          id: `daily:${d.id}`,
          category: "Overview" as const,
          title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `?item=${encodeURIComponent(d.id)}`
          ),
          createdAt: d.created_at || d.updated_at || "",
        };
      }),
      ...rows.announcements.map((a: any) => {
        const scope = resolveScope(
          a.branch_ids,
          a.semester_id,
          a.priority === "urgent" ? "Urgent notice" : null
        );
        return {
          id: `announcement:${a.id}`,
          category: "Announcement" as const,
          title: a.title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/announcements?item=${encodeURIComponent(a.id)}`
          ),
          createdAt: a.created_at || a.updated_at || "",
          isUrgent: a.priority === "urgent",
        };
      }),
      ...rows.exams.map((e: any) => {
        const scope = resolveScope(e.branch_ids, e.semester_id, getJoinedShortName(e.subject));
        return {
          id: `exam:${e.id}`,
          category: "Exam" as const,
          title: e.title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/exams?item=${encodeURIComponent(e.id)}`
          ),
          createdAt: e.created_at || e.updated_at || "",
        };
      }),
      ...rows.assignments.map((a: any) => {
        const scope = resolveScope(a.branch_ids, a.semester_id, getJoinedShortName(a.subject));
        return {
          id: `assignment:${a.id}`,
          category: "Assignment" as const,
          title: a.title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/assignments?item=${encodeURIComponent(a.id)}`
          ),
          createdAt: a.created_at || a.updated_at || "",
        };
      }),
      ...rows.notes.map((n: any) => {
        const scope = resolveScope(n.branch_ids, n.semester_id, getJoinedShortName(n.subject));
        return {
          id: `note:${n.id}`,
          category: "Note" as const,
          title: n.title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/notes?note=${encodeURIComponent(n.id)}`
          ),
          createdAt: n.created_at || n.updated_at || "",
        };
      }),
      ...rows.questions.map((q: any) => {
        const scope = resolveScope(q.branch_ids, q.semester_id, getJoinedShortName(q.subject));
        return {
          id: `question:${q.id}`,
          category: "Question" as const,
          title: q.question_text,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/questions?item=${encodeURIComponent(q.id)}`
          ),
          createdAt: q.created_at || q.updated_at || "",
        };
      }),
      ...rows.opportunities.map((o: any) => {
        const scope = resolveScope(o.branch_ids, o.semester_id, o.organizer || null);
        return {
          id: `opportunity:${o.id}`,
          category: "Opportunity" as const,
          title: o.title,
          subtitle: scope.subtitle,
          href: buildStudentHref(
            scope.branchCode,
            scope.semNum,
            `/opportunities?item=${encodeURIComponent(o.id)}`
          ),
          createdAt: o.created_at || o.updated_at || "",
        };
      }),
    ];

    return items
      .filter((item) => Boolean(item.title) && !Number.isNaN(Date.parse(item.createdAt)))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 15);
  }
);
