import type {
  AnnouncementPriority,
  ContentEntityType,
  ExamType,
  OpportunityType,
  SyllabusStatus,
} from "@/types/database";

export const ENTITY_LABELS: Record<ContentEntityType, string> = {
  daily_updates: "Daily Overview & Homework",
  class_notes: "Class Notes",
  assignments: "Assignments",
  syllabus_topics: "Syllabus Topics",
  important_questions: "Important Qs / PYQs",
  exams: "Examinations",
  opportunities: "Opportunities",
  announcements: "Announcements",
};

export const ANNOUNCEMENT_PRIORITY_LABELS: Record<AnnouncementPriority, string> = {
  normal: "Notice",
  important: "Important",
  urgent: "Urgent",
};

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, string> = {
  hackathon: "Hackathon",
  internship: "Internship",
  workshop: "Workshop",
  competition: "Competition",
  scholarship: "Scholarship",
  event: "Event",
  other: "Other",
};

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  quiz: "Quiz",
  class_test: "Class Test",
  mid_sem: "Mid-Sem Exam",
  practical: "Practical / Viva",
  end_sem: "End-Sem Exam",
  other: "Assessment",
};

export const SYLLABUS_STATUS_LABELS: Record<SyllabusStatus, string> = {
  upcoming: "Upcoming",
  ongoing: "Ongoing",
  completed: "Completed",
};

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export type AllowedAttachmentMimeType = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

export const ATTACHMENT_ACCEPT_ATTR =
  "application/pdf,image/jpeg,image/png,image/webp,image/gif,.pdf,.jpg,.jpeg,.png,.webp,.gif";

export function isImageMimeType(mimeType: string | null | undefined): boolean {
  return Boolean(mimeType && mimeType.startsWith("image/"));
}

export const STUDENT_NAV_ITEMS = [
  { key: "overview", label: "Today", href: "" },
  { key: "notes", label: "Notes", href: "/notes" },
  { key: "homework", label: "Homework", href: "/homework" },
  { key: "assignments", label: "Assignments", href: "/assignments" },
  { key: "syllabus", label: "Syllabus", href: "/syllabus" },
  { key: "questions", label: "Important Qs / PYQs", href: "/questions" },
  { key: "exams", label: "Exams", href: "/exams" },
  { key: "opportunities", label: "Opportunities", href: "/opportunities" },
  { key: "announcements", label: "Announcements", href: "/announcements" },
] as const;

