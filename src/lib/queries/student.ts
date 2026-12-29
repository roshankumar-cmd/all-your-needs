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
import { getTodayISO, parseSemSlug } from "@/lib/utils";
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
    const [
      { data: branches, error: branchesErr },
      { data: semesters, error: semestersErr },
      { data: sessions, error: sessionsErr },
    ] = await Promise.all([
      supabase.from("branches").select("*").eq("is_active", true).order("sort_order").order("id", { ascending: true }),
      supabase.from("semesters").select("*").order("number").order("id", { ascending: true }),
      supabase.from("academic_sessions").select("*").order("is_current", { ascending: false }).order("starts_on", { ascending: false }).order("id", { ascending: true }).limit(1),
    ]);
    if (branchesErr) throw new Error(`Failed to fetch branches: ${branchesErr.message}`);
    if (semestersErr) throw new Error(`Failed to fetch semesters: ${semestersErr.message}`);
    if (sessionsErr) throw new Error(`Failed to fetch sessions: ${sessionsErr.message}`);

    return {
      branches: (branches ?? []) as Branch[],
      semesters: (semesters ?? []) as Semester[],
      session: (sessions?.[0] ?? null) as AcademicSession | null,
      isPreviewMode: false,
    };
  },
  ["directory-overview"],
  { revalidate: REVALIDATE_SECONDS, tags: ["structure"] }
);

export const getDirectoryOverview = cache(async (): Promise<{
  branches: Branch[];
  semesters: Semester[];
  session: AcademicSession | null;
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
      { data: branches, error: branchesErr },
      { data: semesters, error: semestersErr },
      { data: sessions, error: sessionsErr },
      { data: subjects, error: subjectsErr },
    ] = await Promise.all([
      supabase.from("branches").select("*").order("sort_order"),
      supabase.from("semesters").select("*").order("number"),
      supabase
        .from("academic_sessions")
        .select("*")
        .order("is_current", { ascending: false }),
      supabase.from("subjects").select("*").order("code"),
    ]);
    if (branchesErr) throw new Error(`Failed to fetch branches: ${branchesErr.message}`);
    if (semestersErr) throw new Error(`Failed to fetch semesters: ${semestersErr.message}`);
    if (sessionsErr) throw new Error(`Failed to fetch sessions: ${sessionsErr.message}`);
    if (subjectsErr) throw new Error(`Failed to fetch subjects: ${subjectsErr.message}`);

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

const fetchContextOfferingsCached = unstable_cache(
  async (branchId: string, semesterId: string, sessionId: string): Promise<Subject[]> => {
    const supabase = createPublicSupabaseClient();
    const { data: offerings, error: offeringsErr } = await supabase
      .from("subject_offerings")
      .select("sort_order, subject:subjects(*)")
      .eq("branch_id", branchId)
      .eq("semester_id", semesterId)
      .eq("session_id", sessionId)
      .eq("is_active", true)
      .order("sort_order");
    if (offeringsErr) throw new Error(`Failed to fetch subject offerings: ${offeringsErr.message}`);

    return (offerings ?? [])
      .map((o: any) => o.subject as Subject | null)
      .filter((s): s is Subject => Boolean(s && s.is_active));
  },
  ["student-context-offerings"],
  { revalidate: REVALIDATE_SECONDS, tags: ["structure"] }
);

export const getStudentContext = cache(
  async (branchCode: string, semSlug: string): Promise<StudentContextData | null> => {
    const semNumber = parseSemSlug(semSlug);
    if (!semNumber) return null;

    const normalizedBranch = branchCode.trim().toLowerCase();
    if (!normalizedBranch || normalizedBranch.length > 32) return null;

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

    const directory = await getDirectoryOverview();
    const branch = directory.branches.find((b) => b.code === normalizedBranch);
    const semester = directory.semesters.find((s) => s.number === semNumber);
    const session = directory.session?.is_current ? directory.session : null;

    if (!branch || !semester || !semester.is_active || !session) return null;

    const subjects = await fetchContextOfferingsCached(branch.id, semester.id, session.id);

    return {
      branch,
      semester,
      session,
      branches: directory.branches,
      semesters: directory.semesters,
      subjects,
      isPreviewMode: false,
    };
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
  const ids = Array.from(new Set(rows.map((r) => r.id)));
  const CHUNK_SIZE = 80;
  const PAGE_SIZE = 1000;
  const idChunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    idChunks.push(ids.slice(i, i + CHUNK_SIZE));
  }

  const chunkResults = await Promise.all(
    idChunks.map(async (chunk) => {
      const collected: DocumentAttachment[] = [];
      let offset = 0;
      while (true) {
        const { data: docs, error: docsErr } = await supabase
          .from("documents")
          .select("id, entity_type, entity_id, bucket, storage_path, file_name, mime_type, size_bytes, created_at")
          .eq("entity_type", entityType)
          .eq("bucket", "public-docs")
          .in("entity_id", chunk)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        if (docsErr) throw new Error(`Failed to fetch ${entityType} documents: ${docsErr.message}`);
        const batch = (docs ?? []) as DocumentAttachment[];
        collected.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        offset += PAGE_SIZE;
      }
      return collected;
    })
  );

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const grouped = new Map<string, DocumentAttachment[]>();
  for (const doc of chunkResults.flat()) {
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
    const { data, error } = await supabase
      .from("daily_updates")
      .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, update_date, unit_name, class_overview, homework_text, homework_due_date, highlights, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("update_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(150);
    if (error) throw new Error(`Failed to fetch daily updates: ${error.message}`);

    return attachDocuments("daily_updates", (data ?? []) as unknown as DailyUpdate[]);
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
    const [dailyRes, chapterRes] = await Promise.all([
      supabase
        .from("class_notes")
        .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, title, topic_date, summary, content_markdown, unit_number, unit_name, is_chapter_complete, chapter_status, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .eq("is_chapter_complete", false)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .order("sort_order", { ascending: true, nullsFirst: true })
        .order("topic_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(150),
      supabase
        .from("class_notes")
        .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, title, topic_date, summary, content_markdown, unit_number, unit_name, is_chapter_complete, chapter_status, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .eq("is_chapter_complete", true)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .order("sort_order", { ascending: true, nullsFirst: true })
        .order("topic_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(150),
    ]);
    if (dailyRes.error) {
      throw new Error(`Failed to fetch daily class notes: ${dailyRes.error.message}`);
    }
    if (chapterRes.error) {
      throw new Error(`Failed to fetch chapter class notes: ${chapterRes.error.message}`);
    }

    const combined = [
      ...((dailyRes.data ?? []) as unknown as ClassNote[]),
      ...((chapterRes.data ?? []) as unknown as ClassNote[]),
    ];
    return attachDocuments("class_notes", combined);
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
    const { data, error } = await supabase
      .from("assignments")
      .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, title, due_at, professor_instructions, how_to_make, submission_mode, max_marks, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(150);
    if (error) throw new Error(`Failed to fetch assignments: ${error.message}`);

    return attachDocuments("assignments", (data ?? []) as unknown as Assignment[]);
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
    const { data, error } = await supabase
      .from("syllabus_topics")
      .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, unit_number, unit_title, topic_title, notes, status, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("unit_number", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .limit(500);
    if (error) throw new Error(`Failed to fetch syllabus topics: ${error.message}`);

    return (data ?? []) as unknown as SyllabusTopic[];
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
    const { data, error } = await supabase
      .from("important_questions")
      .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, unit_number, chapter_name, question_text, answer_hint, marks, is_professor_marked, professor_note, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("is_professor_marked", { ascending: false })
      .order("unit_number", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(200);
    if (error) throw new Error(`Failed to fetch important questions: ${error.message}`);

    return attachDocuments("important_questions", (data ?? []) as unknown as ImportantQuestion[]);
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
    const { data, error } = await supabase
      .from("exams")
      .select("id, session_id, semester_id, branch_id, branch_ids, subject_id, title, exam_type, exam_date, start_time, end_time, room, syllabus_scope, instructions, sort_order, update_note, created_at, updated_at, subject:subjects(*)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIds)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("exam_date", { ascending: true })
      .order("id", { ascending: true })
      .limit(100);
    if (error) throw new Error(`Failed to fetch exams: ${error.message}`);

    return attachDocuments("exams", (data ?? []) as unknown as Exam[]);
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
  async (sessionId: string, semesterId: string, branchId: string, today: string) => {
    const supabase = createPublicSupabaseClient();
    const todayStart = `${today}T00:00:00+05:30`;
    const selectCols =
      "id, session_id, semester_id, branch_id, branch_ids, title, opportunity_type, organizer, mode, location, prize_pool, team_size, registration_deadline, event_start_date, event_end_date, details, registration_url, external_links, sort_order, update_note, created_at, updated_at, branch:branches(*), semester:semesters(*)";
    const [openRes, pastRes] = await Promise.all([
      supabase
        .from("opportunities")
        .select(selectCols)
        .eq("session_id", sessionId)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
        .or(`registration_deadline.is.null,registration_deadline.gte.${todayStart}`)
        .order("sort_order", { ascending: true, nullsFirst: true })
        .order("registration_deadline", { ascending: true, nullsFirst: false })
        .order("event_start_date", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .limit(100),
      supabase
        .from("opportunities")
        .select(selectCols)
        .eq("session_id", sessionId)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
        .lt("registration_deadline", todayStart)
        .order("registration_deadline", { ascending: false })
        .order("id", { ascending: true })
        .limit(50),
    ]);
    if (openRes.error) throw new Error(`Failed to fetch opportunities: ${openRes.error.message}`);
    if (pastRes.error) throw new Error(`Failed to fetch past opportunities: ${pastRes.error.message}`);

    const seen = new Set<string>();
    const merged: Opportunity[] = [];
    for (const row of [...((openRes.data ?? []) as unknown as Opportunity[]), ...((pastRes.data ?? []) as unknown as Opportunity[])]) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        merged.push(row);
      }
    }
    return attachDocuments("opportunities", merged);
  },
  ["opportunities"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:opportunities"] }
);

export const getOpportunities = cache(async (ctx: StudentContextData): Promise<Opportunity[]> => {
  if (ctx.isPreviewMode) {
    return getPreviewOpportunities();
  }
  return fetchOpportunitiesCached(ctx.session.id, ctx.semester.id, ctx.branch.id, getTodayISO());
});

const fetchAnnouncementsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("announcements")
      .select("id, session_id, semester_id, branch_id, branch_ids, title, body, priority, is_pinned, announcement_date, expires_on, action_label, action_url, sort_order, update_note, created_at, updated_at, branch:branches(*), semester:semesters(*)")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .order("is_pinned", { ascending: false })
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("announcement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(100);
    if (error) throw new Error(`Failed to fetch announcements: ${error.message}`);

    return attachDocuments("announcements", (data ?? []) as unknown as Announcement[]);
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
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const [homeworkRes, recentRes] = await Promise.all([
      supabase
        .from("daily_updates")
        .select("id, unit_name, homework_text, homework_due_date, update_date, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .not("homework_text", "is", null)
        .filter("homework_text", "match", "[^[:space:]]")
        .order("update_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(150),
      supabase
        .from("daily_updates")
        .select("id, unit_name, homework_text, homework_due_date, update_date, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .order("update_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(150),
    ]);
    if (homeworkRes.error) {
      throw new Error(`Failed to fetch shell homework updates: ${homeworkRes.error.message}`);
    }
    if (recentRes.error) {
      throw new Error(`Failed to fetch shell daily updates: ${recentRes.error.message}`);
    }
    const merged = new Map<string, any>();
    for (const row of homeworkRes.data ?? []) merged.set(row.id, row);
    for (const row of recentRes.data ?? []) {
      if (!merged.has(row.id)) merged.set(row.id, row);
    }
    return Array.from(merged.values());
  },
  ["shell-daily"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:daily_updates"] }
);

const fetchShellNotesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const subjectIds = subjectIdsKey.split(",");
    const supabase = createPublicSupabaseClient();
    const [dailyRes, chapterRes] = await Promise.all([
      supabase
        .from("class_notes")
        .select("id, title, unit_name, unit_number, topic_date, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .eq("is_chapter_complete", false)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .order("topic_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(150),
      supabase
        .from("class_notes")
        .select("id, title, unit_name, unit_number, topic_date, created_at, updated_at, subject:subjects(short_name)")
        .eq("session_id", sessionId)
        .eq("semester_id", semesterId)
        .eq("is_chapter_complete", true)
        .in("subject_id", subjectIds)
        .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
        .order("topic_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(150),
    ]);
    if (dailyRes.error) {
      throw new Error(`Failed to fetch shell daily class notes: ${dailyRes.error.message}`);
    }
    if (chapterRes.error) {
      throw new Error(`Failed to fetch shell chapter class notes: ${chapterRes.error.message}`);
    }
    return [...(dailyRes.data ?? []), ...(chapterRes.data ?? [])] as any[];
  },
  ["shell-notes"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:class_notes"] }
);

const fetchShellAssignmentsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("assignments")
      .select("id, title, due_at, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(150);
    if (error) throw new Error(`Failed to fetch shell assignments: ${error.message}`);
    return (data ?? []) as any[];
  },
  ["shell-assignments"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:assignments"] }
);

const fetchShellSyllabusCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("syllabus_topics")
      .select("id, topic_title, unit_number, unit_title, status, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("unit_number", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .limit(500);
    if (error) throw new Error(`Failed to fetch shell syllabus topics: ${error.message}`);
    return (data ?? []) as any[];
  },
  ["shell-syllabus"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:syllabus_topics"] }
);

const fetchShellQuestionsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("important_questions")
      .select("id, question_text, chapter_name, unit_number, marks, is_professor_marked, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200);
    if (error) throw new Error(`Failed to fetch shell questions: ${error.message}`);
    return (data ?? []) as any[];
  },
  ["shell-questions"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:important_questions"] }
);

const fetchShellExamsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, subjectIdsKey: string, today: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("exams")
      .select("id, title, exam_date, created_at, updated_at, subject:subjects(short_name)")
      .eq("session_id", sessionId)
      .eq("semester_id", semesterId)
      .in("subject_id", subjectIdsKey.split(","))
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .gte("exam_date", today)
      .order("exam_date", { ascending: true })
      .order("id", { ascending: true })
      .limit(100);
    if (error) throw new Error(`Failed to fetch shell exams: ${error.message}`);
    return (data ?? []) as any[];
  },
  ["shell-exams"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:exams"] }
);

const fetchShellOpportunitiesCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, today: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("opportunities")
      .select("id, title, organizer, opportunity_type, registration_deadline, created_at, updated_at")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .or(`registration_deadline.is.null,registration_deadline.gte.${today}T00:00:00+05:30`)
      .order("registration_deadline", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(100);
    if (error) throw new Error(`Failed to fetch shell opportunities: ${error.message}`);
    return (data ?? []) as any[];
  },
  ["shell-opportunities"],
  { revalidate: REVALIDATE_SECONDS, tags: ["content:opportunities"] }
);

const fetchShellAnnouncementsCached = unstable_cache(
  async (sessionId: string, semesterId: string, branchId: string, today: string) => {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("announcements")
      .select("id, title, priority, announcement_date, expires_on, created_at, updated_at")
      .eq("session_id", sessionId)
      .or(`branch_ids.is.null,branch_ids.cs.{${branchId}}`)
      .or(`semester_id.is.null,semester_id.eq.${semesterId}`)
      .or(`expires_on.is.null,expires_on.gte.${today}`)
      .order("announcement_date", { ascending: false })
      .order("id", { ascending: false })
      .limit(100);
    if (error) throw new Error(`Failed to fetch shell announcements: ${error.message}`);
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
  const today = getTodayISO();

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
        ? fetchShellExamsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, subjectIdsKey, today)
        : Promise.resolve([]),
      fetchShellOpportunitiesCached(ctx.session.id, ctx.semester.id, ctx.branch.id, today),
      fetchShellAnnouncementsCached(ctx.session.id, ctx.semester.id, ctx.branch.id, today),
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
