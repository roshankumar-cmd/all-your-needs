import { createServerSupabaseClient } from "@/lib/supabase/server";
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
import { parseSemSlug } from "@/lib/utils";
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

export async function getDirectoryOverview(): Promise<{
  branches: Branch[];
  semesters: Semester[];
  session: AcademicSession;
  isPreviewMode: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return {
      branches: PREVIEW_BRANCHES,
      semesters: PREVIEW_SEMESTERS,
      session: PREVIEW_SESSION,
      isPreviewMode: true,
    };
  }

  const supabase = await createServerSupabaseClient();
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
}

export async function getStudentContext(
  branchCode: string,
  semSlug: string
): Promise<StudentContextData | null> {
  const semNumber = parseSemSlug(semSlug);
  if (!semNumber) return null;

  const normalizedBranch = branchCode.toLowerCase();

  if (!isSupabaseConfigured()) {
    const branch = PREVIEW_BRANCHES.find((b) => b.code === normalizedBranch);
    const semester = PREVIEW_SEMESTERS.find((s) => s.number === semNumber);
    if (!branch || !semester) return null;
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

  const supabase = await createServerSupabaseClient();
  const [{ data: branches }, { data: semesters }, { data: sessions }] = await Promise.all([
    supabase.from("branches").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("semesters").select("*").order("number"),
    supabase.from("academic_sessions").select("*").eq("is_current", true).limit(1),
  ]);

  const branch = (branches ?? []).find((b) => b.code === normalizedBranch) as Branch | undefined;
  const semester = (semesters ?? []).find((s) => s.number === semNumber) as Semester | undefined;
  const session = (sessions?.[0] ?? null) as AcademicSession | null;

  if (!branch || !semester || !session) return null;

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
}

async function attachDocuments<T extends { id: string; documents?: DocumentAttachment[] }>(
  entityType: ContentEntityType,
  rows: T[]
): Promise<T[]> {
  if (rows.length === 0 || !isSupabaseConfigured()) return rows;
  const supabase = await createServerSupabaseClient();
  const ids = rows.map((r) => r.id);
  const { data: docs } = await supabase
    .from("documents")
    .select("*")
    .eq("entity_type", entityType)
    .in("entity_id", ids)
    .order("created_at", { ascending: true });

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const grouped = new Map<string, DocumentAttachment[]>();
  for (const doc of (docs ?? []) as DocumentAttachment[]) {
    const public_url = `${baseUrl}/storage/v1/object/public/${doc.bucket}/${doc.storage_path}`;
    const list = grouped.get(doc.entity_id) ?? [];
    list.push({ ...doc, public_url });
    grouped.set(doc.entity_id, list);
  }

  return rows.map((row) => ({
    ...row,
    documents: grouped.get(row.id) ?? [],
  }));
}

export async function getDailyUpdates(ctx: StudentContextData): Promise<DailyUpdate[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewDailyUpdates() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("daily_updates")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("update_date", { ascending: false })
    .order("created_at", { ascending: false });

  return attachDocuments("daily_updates", (data ?? []) as DailyUpdate[]);
}

export async function getClassNotes(ctx: StudentContextData): Promise<ClassNote[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewNotes() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("class_notes")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("topic_date", { ascending: false })
    .order("created_at", { ascending: false });

  return attachDocuments("class_notes", (data ?? []) as ClassNote[]);
}

export async function getAssignments(ctx: StudentContextData): Promise<Assignment[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewAssignments() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("assignments")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false });

  return attachDocuments("assignments", (data ?? []) as Assignment[]);
}

export async function getSyllabusTopics(ctx: StudentContextData): Promise<SyllabusTopic[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewSyllabus() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("syllabus_topics")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("unit_number", { ascending: true })
    .order("sort_order", { ascending: true });

  return (data ?? []) as SyllabusTopic[];
}

export async function getImportantQuestions(
  ctx: StudentContextData
): Promise<ImportantQuestion[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewQuestions() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("important_questions")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("is_professor_marked", { ascending: false })
    .order("unit_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });

  return attachDocuments("important_questions", (data ?? []) as ImportantQuestion[]);
}

export async function getExams(ctx: StudentContextData): Promise<Exam[]> {
  if (ctx.isPreviewMode) {
    return ctx.semester.number === 1 ? getPreviewExams() : [];
  }
  const subjectIds = ctx.subjects.map((s) => s.id);
  if (subjectIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("exams")
    .select("*, subject:subjects(*)")
    .eq("session_id", ctx.session.id)
    .eq("semester_id", ctx.semester.id)
    .in("subject_id", subjectIds)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("exam_date", { ascending: true });

  return attachDocuments("exams", (data ?? []) as Exam[]);
}

export async function getOpportunities(ctx: StudentContextData): Promise<Opportunity[]> {
  if (ctx.isPreviewMode) {
    return getPreviewOpportunities();
  }

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("opportunities")
    .select("*, branch:branches(*), semester:semesters(*)")
    .eq("session_id", ctx.session.id)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .or(`semester_id.is.null,semester_id.eq.${ctx.semester.id}`)
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("registration_deadline", { ascending: true, nullsFirst: false })
    .order("event_start_date", { ascending: true, nullsFirst: false });

  return attachDocuments("opportunities", (data ?? []) as Opportunity[]);
}

export async function getAnnouncements(ctx: StudentContextData): Promise<Announcement[]> {
  if (ctx.isPreviewMode) {
    return getPreviewAnnouncements();
  }

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("announcements")
    .select("*, branch:branches(*), semester:semesters(*)")
    .eq("session_id", ctx.session.id)
    .or(`branch_ids.is.null,branch_ids.cs.{${ctx.branch.id}}`)
    .or(`semester_id.is.null,semester_id.eq.${ctx.semester.id}`)
    .order("is_pinned", { ascending: false })
    .order("sort_order", { ascending: true, nullsFirst: true })
    .order("announcement_date", { ascending: false })
    .order("created_at", { ascending: false });

  return attachDocuments("announcements", (data ?? []) as Announcement[]);
}

