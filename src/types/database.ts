export type AdminRole = "main_admin" | "sub_admin";
export type SyllabusStatus = "upcoming" | "ongoing" | "completed";
export type ChapterNoteStatus = "ongoing" | "completed";
export type ExamType =
  | "quiz"
  | "class_test"
  | "mid_sem"
  | "practical"
  | "end_sem"
  | "other";
export type OpportunityType =
  | "hackathon"
  | "internship"
  | "workshop"
  | "competition"
  | "scholarship"
  | "event"
  | "other";
export type AnnouncementPriority = "normal" | "important" | "urgent";
export type ContentEntityType =
  | "daily_updates"
  | "class_notes"
  | "assignments"
  | "syllabus_topics"
  | "important_questions"
  | "exams"
  | "opportunities"
  | "announcements";
export type PendingAction = "create" | "update" | "delete";
export type PendingStatus = "draft" | "pending" | "approved" | "rejected";

export interface Branch {
  id: string;
  code: string;
  name: string;
  short_label: string;
  sort_order: number;
  is_active: boolean;
}

export interface Semester {
  id: string;
  number: number;
  label: string;
  is_active: boolean;
  is_default: boolean;
}

export interface AcademicSession {
  id: string;
  label: string;
  starts_on: string | null;
  ends_on: string | null;
  is_current: boolean;
}

export type SubjectCategory = "theory" | "sessional";

export interface Subject {
  id: string;
  code: string | null;
  name: string;
  short_name: string;
  description: string | null;
  credits: number | null;
  category?: SubjectCategory;
  is_active: boolean;
}

export interface SubjectOffering {
  id: string;
  subject_id: string;
  branch_id: string;
  semester_id: string;
  session_id: string;
  professor_name: string | null;
  sort_order: number;
  is_active: boolean;
  subject?: Subject;
}

export interface DocumentAttachment {
  id: string;
  entity_type: ContentEntityType;
  entity_id: string;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  public_url?: string;
}

export interface PendingFileMeta {
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface DailyUpdate {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  update_date: string;
  unit_name?: string | null;
  class_overview: string | null;
  homework_text: string | null;
  homework_due_date: string | null;
  highlights: string | null;
  sort_order?: number | null;
  update_note?: string | null;
  subject?: Subject;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface ClassNote {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  title: string;
  topic_date: string;
  summary: string | null;
  content_markdown: string | null;
  unit_number: number | null;
  unit_name?: string | null;
  is_chapter_complete?: boolean;
  chapter_status?: ChapterNoteStatus | null;
  sort_order?: number | null;
  update_note?: string | null;
  subject?: Subject;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface Assignment {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  title: string;
  due_at: string | null;
  professor_instructions: string | null;
  how_to_make: string | null;
  submission_mode: string | null;
  max_marks: number | null;
  sort_order?: number | null;
  update_note?: string | null;
  subject?: Subject;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface SyllabusTopic {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  unit_number: number;
  unit_title: string;
  topic_title: string;
  notes: string | null;
  status: SyllabusStatus;
  sort_order: number;
  update_note?: string | null;
  subject?: Subject;
  created_at: string;
  updated_at: string;
}

export interface ImportantQuestion {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  unit_number: number | null;
  chapter_name?: string | null;
  question_text: string;
  answer_hint: string | null;
  marks: string | null;
  is_pyq?: boolean;
  is_professor_marked: boolean;
  professor_note: string | null;
  sort_order?: number | null;
  update_note?: string | null;
  subject?: Subject;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface Exam {
  id: string;
  session_id: string;
  semester_id: string;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string;
  title: string;
  exam_type: ExamType;
  exam_date: string;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
  syllabus_scope: string | null;
  instructions: string | null;
  sort_order?: number | null;
  update_note?: string | null;
  subject?: Subject;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface ExternalLink {
  label: string;
  url: string;
}

export interface Opportunity {
  id: string;
  session_id: string;
  semester_id: string | null;
  branch_id: string | null;
  branch_ids?: string[] | null;
  title: string;
  opportunity_type: OpportunityType;
  organizer: string | null;
  mode: string | null;
  location: string | null;
  prize_pool: string | null;
  team_size: string | null;
  registration_deadline: string | null;
  event_start_date: string | null;
  event_end_date: string | null;
  details: string | null;
  registration_url: string | null;
  external_links: ExternalLink[];
  sort_order?: number | null;
  update_note?: string | null;
  branch?: Branch | null;
  semester?: Semester | null;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  session_id: string;
  semester_id: string | null;
  branch_id: string | null;
  branch_ids?: string[] | null;
  title: string;
  body: string;
  sort_order?: number | null;
  update_note?: string | null;
  priority: AnnouncementPriority;
  is_pinned: boolean;
  announcement_date: string;
  expires_on: string | null;
  action_label: string | null;
  action_url: string | null;
  branch?: Branch | null;
  semester?: Semester | null;
  documents?: DocumentAttachment[];
  created_at: string;
  updated_at: string;
}

export interface AdminProfile {
  user_id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  has_all_access: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminScope {
  id: string;
  user_id: string;
  branch_id: string | null;
  semester_id: string | null;
  subject_id: string | null;
  can_manage_daily: boolean;
  can_manage_notes: boolean;
  can_manage_assignments: boolean;
  can_manage_syllabus: boolean;
  can_manage_questions: boolean;
  can_manage_exams: boolean;
  can_manage_opportunities: boolean;
  can_manage_announcements: boolean;
  branch?: Branch | null;
  semester?: Semester | null;
  subject?: Subject | null;
}

export interface PendingEdit {
  id: string;
  entity_type: ContentEntityType;
  target_id: string | null;
  action: PendingAction;
  session_id: string;
  semester_id: string | null;
  branch_id: string | null;
  branch_ids?: string[] | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  pending_files: PendingFileMeta[];
  removed_document_ids: string[];
  summary_note: string | null;
  status: PendingStatus;
  submitted_by: string;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  subject?: Subject;
  branch?: Branch | null;
  semester?: Semester;
  submitter?: { full_name: string; email: string } | null;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface StudentContextData {
  branch: Branch;
  semester: Semester;
  session: AcademicSession;
  branches: Branch[];
  semesters: Semester[];
  subjects: Subject[];
  isPreviewMode: boolean;
}

export interface SiteSettings {
  id: string;
  about_tagline: string;
  about_story: string;
  contact_email: string | null;
  contact_phone: string | null;
  contact_location: string | null;
  response_hours: string | null;
  github_url: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  website_url: string | null;
  support_enabled: boolean;
  support_account_name: string | null;
  support_upi_id: string | null;
  support_qr_path: string | null;
  support_qr_url: string | null;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  full_name: string;
  role_title: string;
  branch_label: string | null;
  bio: string | null;
  photo_path: string | null;
  photo_url: string | null;
  is_creator: boolean;
  email: string | null;
  github_url: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  sort_order: number;
  is_visible: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContactMessage {
  id: string;
  sender_name: string;
  sender_email: string | null;
  batch_label: string | null;
  subject: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export type DeletedItemKind = "content" | "document";

export interface DeletedItem {
  id: string;
  item_kind: DeletedItemKind;
  entity_type: ContentEntityType;
  original_id: string;
  title: string;
  subtitle: string | null;
  session_id: string | null;
  semester_id: string | null;
  branch_id: string | null;
  branch_ids: string[] | null;
  subject_id: string | null;
  record_data: Record<string, unknown>;
  documents_data: DocumentAttachment[];
  deleted_by: string | null;
  deleted_by_email: string | null;
  deleted_at: string;
}

export type HomepageUpdateBadge =
  | "NEW UPLOAD"
  | "SITE UPDATE"
  | "PROMO"
  | "NOTICE";

export interface HomepageUpdate {
  id: string;
  badge: HomepageUpdateBadge;
  message: string;
  cta_label: string | null;
  cta_url: string | null;
  is_pinned: boolean;
  is_active: boolean;
  expires_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type CustomNotificationBadge =
  | "URGENT"
  | "EXAM"
  | "NOTES"
  | "NOTICE"
  | "UPDATE"
  | "EVENT";

export interface CustomNotification {
  id: string;
  title: string;
  message: string | null;
  badge: CustomNotificationBadge;
  branch_ids: string[] | null;
  semester_id: string | null;
  link_url: string | null;
  is_pinned: boolean;
  is_active: boolean;
  expires_on: string | null;
  push_sent_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}




