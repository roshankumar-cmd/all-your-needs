import { z } from "zod";

const uuidOrEmpty = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const branchIdsSchema = z
  .array(z.string().uuid())
  .optional()
  .nullable()
  .transform((arr) => {
    if (!arr || arr.length === 0) return null;
    return Array.from(new Set(arr));
  });

export const scopeFieldsSchema = z.object({
  session_id: z.string().uuid("Select an academic session."),
  semester_id: z.string().uuid("Select a semester."),
  branch_id: uuidOrEmpty,
  branch_ids: branchIdsSchema,
  subject_id: z.string().uuid("Select a subject."),
});

export const dailyUpdateSchema = scopeFieldsSchema.extend({
  update_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  class_overview: z.string().max(4000).optional().nullable(),
  homework_text: z.string().max(4000).optional().nullable(),
  homework_due_date: z.string().optional().nullable().transform((v) => (v && v.trim() !== "" ? v : null)),
  highlights: z.string().max(1500).optional().nullable(),
});

export const classNoteSchema = scopeFieldsSchema
  .extend({
    title: z.string().trim().min(2, "Title is required.").max(200),
    topic_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
    summary: z.string().max(1000).optional().nullable(),
    content_markdown: z.string().max(20000).optional().nullable(),
    unit_number: z.coerce.number().int().min(1).max(20).optional().nullable(),
    is_chapter_complete: z.boolean().optional().default(false),
    chapter_status: z
      .enum(["ongoing", "completed"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
  })
  .transform((data) => ({
    ...data,
    chapter_status: data.is_chapter_complete ? (data.chapter_status ?? "ongoing") : null,
  }));

export const assignmentSchema = scopeFieldsSchema.extend({
  title: z.string().trim().min(2, "Title is required.").max(200),
  due_at: z.string().optional().nullable().transform((v) => (v && v.trim() !== "" ? v : null)),
  professor_instructions: z.string().max(8000).optional().nullable(),
  how_to_make: z.string().max(8000).optional().nullable(),
  submission_mode: z.string().max(120).optional().nullable(),
  max_marks: z.coerce.number().min(0).max(500).optional().nullable(),
});

export const syllabusTopicSchema = scopeFieldsSchema.extend({
  unit_number: z.coerce.number().int().min(1).max(20),
  unit_title: z.string().trim().min(2, "Unit title is required.").max(180),
  topic_title: z.string().trim().min(2, "Topic title is required.").max(240),
  notes: z.string().max(1500).optional().nullable(),
  status: z.enum(["upcoming", "ongoing", "completed"]),
  sort_order: z.coerce.number().int().min(0).max(9999).default(0),
});

export const importantQuestionSchema = scopeFieldsSchema.extend({
  unit_number: z.coerce.number().int().min(1).max(20).optional().nullable(),
  chapter_name: z
    .string()
    .trim()
    .max(160)
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  question_text: z.string().trim().min(4, "Question text is required.").max(4000),
  answer_hint: z.string().max(4000).optional().nullable(),
  marks: z.string().max(60).optional().nullable(),
  is_professor_marked: z.boolean().default(false),
  professor_note: z.string().max(1000).optional().nullable(),
});

export const examSchema = scopeFieldsSchema.extend({
  title: z.string().trim().min(2, "Exam title is required.").max(200),
  exam_type: z.enum(["quiz", "class_test", "mid_sem", "practical", "end_sem", "other"]),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid exam date."),
  start_time: z.string().max(40).optional().nullable(),
  end_time: z.string().max(40).optional().nullable(),
  room: z.string().max(120).optional().nullable(),
  syllabus_scope: z.string().max(4000).optional().nullable(),
  instructions: z.string().max(4000).optional().nullable(),
});

const safeHttpUrl = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || /^https?:\/\/.+/i.test(v),
    "Links must start with http:// or https://"
  );

export const externalLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required.").max(80),
  url: z
    .string()
    .trim()
    .refine((v) => /^https?:\/\/.+/i.test(v), "Links must start with http:// or https://"),
});

export const opportunitySchema = z.object({
  session_id: z.string().uuid("Select an academic session."),
  semester_id: uuidOrEmpty,
  branch_id: uuidOrEmpty,
  branch_ids: branchIdsSchema,
  title: z.string().trim().min(2, "Opportunity title is required.").max(200),
  opportunity_type: z.enum([
    "hackathon",
    "internship",
    "workshop",
    "competition",
    "scholarship",
    "event",
    "other",
  ]),
  organizer: z.string().max(160).optional().nullable(),
  mode: z.string().max(60).optional().nullable(),
  location: z.string().max(180).optional().nullable(),
  prize_pool: z.string().max(120).optional().nullable(),
  team_size: z.string().max(80).optional().nullable(),
  registration_deadline: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v : null)),
  event_start_date: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v : null)),
  event_end_date: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v : null)),
  details: z.string().max(10000).optional().nullable(),
  registration_url: safeHttpUrl
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  external_links: z.array(externalLinkSchema).max(12).default([]),
});

export const announcementSchema = z.object({
  session_id: z.string().uuid("Select an academic session."),
  semester_id: uuidOrEmpty,
  branch_id: uuidOrEmpty,
  branch_ids: branchIdsSchema,
  title: z.string().trim().min(2, "Announcement title is required.").max(200),
  body: z.string().trim().min(2, "Announcement message is required.").max(8000),
  priority: z.enum(["normal", "important", "urgent"]).default("normal"),
  is_pinned: z.boolean().default(false),
  announcement_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date."),
  expires_on: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v : null)),
  action_label: z
    .string()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  action_url: safeHttpUrl
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
});

export const pendingFileMetaSchema = z.object({
  bucket: z.string().min(1),
  storage_path: z.string().min(1),
  file_name: z.string().min(1).max(200),
  mime_type: z.enum([
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ]),
  size_bytes: z.number().int().positive().max(20971520),
});

