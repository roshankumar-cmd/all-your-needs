import { z } from "zod";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isSafeStoragePath(storagePath: string): boolean {
  if (!storagePath || storagePath.length > 300) return false;
  if (
    storagePath.startsWith("/") ||
    storagePath.includes("..") ||
    storagePath.includes("\\") ||
    storagePath.includes("\0") ||
    /[\x00-\x1f\x7f]/.test(storagePath)
  ) {
    return false;
  }
  const normalized = storagePath.toLowerCase();
  if (normalized === "site" || normalized.startsWith("site/")) {
    return false;
  }
  return true;
}

const uuidOrEmpty = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null))
  .refine((v) => v === null || isValidUuid(v), "Invalid identifier.");

const requiredIsoDate = (message = "Enter a valid date.") =>
  z.string().trim().refine(isSafeIsoDate, message);

const optionalIsoDate = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null))
  .refine((v) => v === null || isSafeIsoDate(v), "Enter a valid date (YYYY-MM-DD).");

const ISO_DATETIME_RE =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/i;

function isSafeIsoDateTime(value: string): boolean {
  const match = ISO_DATETIME_RE.exec(value);
  if (!match) return false;
  const [, datePart, hhStr, mmStr, ssStr] = match;
  if (!isSafeIsoDate(datePart)) return false;
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  const ss = ssStr ? Number(ssStr) : 0;
  if (hh > 23 || mm > 59 || ss > 59) return false;
  return !Number.isNaN(Date.parse(value));
}

const HAS_TZ_OFFSET_RE = /(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

const optionalIsoDateTime = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null))
  .refine((v) => v === null || isSafeIsoDateTime(v), "Enter a valid date and time.")
  .transform((v) => (v === null || HAS_TZ_OFFSET_RE.test(v) ? v : `${v}+05:30`));

const optionalCoercedInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number().int().min(min).max(max).nullable()
  );

const optionalCoercedNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number().min(min).max(max).nullable()
  );

const defaultZeroInt = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? 0 : v),
    z.coerce.number().int().min(0).max(max)
  );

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
  update_date: requiredIsoDate("Enter a valid date."),
  unit_name: z
    .string()
    .trim()
    .max(180)
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  class_overview: z.string().max(4000).optional().nullable(),
  homework_text: z.string().max(4000).optional().nullable(),
  homework_due_date: optionalIsoDate,
  highlights: z.string().max(1500).optional().nullable(),
});

export const classNoteSchema = scopeFieldsSchema
  .extend({
    title: z.string().trim().min(2, "Title is required.").max(200),
    topic_date: requiredIsoDate("Enter a valid date."),
    summary: z.string().max(1000).optional().nullable(),
    content_markdown: z.string().max(20000).optional().nullable(),
    unit_number: optionalCoercedInt(1, 20),
    unit_name: z
      .string()
      .trim()
      .max(180)
      .optional()
      .nullable()
      .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
    is_chapter_complete: z.boolean().optional().default(false),
    chapter_status: z
      .enum(["ongoing", "completed"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
  })
  .superRefine((data, ctx) => {
    if (data.is_chapter_complete && (!data.unit_name || data.unit_name.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["unit_name"],
        message: "Unit / Chapter name is required for complete chapter notes.",
      });
    }
  })
  .transform((data) => ({
    ...data,
    chapter_status: data.is_chapter_complete ? (data.chapter_status ?? "ongoing") : null,
  }));

export const assignmentSchema = scopeFieldsSchema.extend({
  title: z.string().trim().min(2, "Title is required.").max(200),
  due_at: optionalIsoDateTime,
  professor_instructions: z.string().max(8000).optional().nullable(),
  how_to_make: z.string().max(8000).optional().nullable(),
  submission_mode: z.string().max(120).optional().nullable(),
  max_marks: optionalCoercedNumber(0, 500),
});

export const syllabusTopicSchema = scopeFieldsSchema.extend({
  unit_number: z.coerce.number().int().min(1).max(20),
  unit_title: z.string().trim().min(2, "Unit title is required.").max(180),
  topic_title: z.string().trim().min(2, "Topic title is required.").max(240),
  notes: z.string().max(1500).optional().nullable(),
  status: z.enum(["upcoming", "ongoing", "completed"]),
  sort_order: defaultZeroInt(9999),
});

export const importantQuestionSchema = scopeFieldsSchema.extend({
  unit_number: optionalCoercedInt(1, 20),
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
  exam_date: requiredIsoDate("Enter a valid exam date."),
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
    (v) => v === "" || isSafeHttpUrl(v),
    "Links must be valid http:// or https:// URLs."
  );

export const externalLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required.").max(80),
  url: z
    .string()
    .trim()
    .refine(isSafeHttpUrl, "Links must be valid http:// or https:// URLs."),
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
  registration_deadline: optionalIsoDateTime,
  event_start_date: optionalIsoDate,
  event_end_date: optionalIsoDate,
  details: z.string().max(10000).optional().nullable(),
  registration_url: safeHttpUrl
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  external_links: z.array(externalLinkSchema).max(12).default([]),
}).refine(
  (data) =>
    !data.event_start_date ||
    !data.event_end_date ||
    data.event_end_date >= data.event_start_date,
  {
    message: "Event end date cannot be earlier than start date.",
    path: ["event_end_date"],
  }
);

export const announcementSchema = z.object({
  session_id: z.string().uuid("Select an academic session."),
  semester_id: uuidOrEmpty,
  branch_id: uuidOrEmpty,
  branch_ids: branchIdsSchema,
  title: z.string().trim().min(2, "Announcement title is required.").max(200),
  body: z.string().trim().min(2, "Announcement message is required.").max(8000),
  priority: z.enum(["normal", "important", "urgent"]).default("normal"),
  is_pinned: z.boolean().default(false),
  announcement_date: requiredIsoDate("Enter a valid date."),
  expires_on: optionalIsoDate,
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
}).refine(
  (data) => !data.expires_on || data.expires_on >= data.announcement_date,
  {
    message: "Expiry date cannot be earlier than announcement date.",
    path: ["expires_on"],
  }
);

export const pendingFileMetaSchema = z.object({
  bucket: z.enum(["pending-docs", "public-docs"]),
  storage_path: z
    .string()
    .min(1)
    .max(300)
    .refine(isSafeStoragePath, "Invalid file storage path."),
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

