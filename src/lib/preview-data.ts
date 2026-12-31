import { getTodayISO, getTomorrowISO } from "@/lib/utils";
import type {
  AcademicSession,
  Announcement,
  Assignment,
  Branch,
  ClassNote,
  DailyUpdate,
  Exam,
  ImportantQuestion,
  Opportunity,
  Semester,
  Subject,
  SyllabusTopic,
} from "@/types/database";

/**
 * Local read-only preview fixtures rendered ONLY when Supabase env vars
 * are not configured yet. Once NEXT_PUBLIC_SUPABASE_URL and anon key are set,
 * the app always queries live PostgreSQL and never falls back to preview data.
 */

export const PREVIEW_BRANCHES: Branch[] = [
  { id: "b-cse", code: "cse", name: "Computer Science & Engineering", short_label: "CSE", sort_order: 1, is_active: true },
  { id: "b-it", code: "it", name: "Information Technology", short_label: "IT", sort_order: 2, is_active: true },
  { id: "b-ece", code: "ece", name: "Electronics & Communication Engineering", short_label: "ECE", sort_order: 3, is_active: true },
  { id: "b-mech", code: "mech", name: "Mechanical Engineering", short_label: "MECH", sort_order: 4, is_active: true },
];

export const PREVIEW_SEMESTERS: Semester[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `sem-${idx + 1}`,
  number: idx + 1,
  label: `Semester ${idx + 1}`,
  is_active: idx < 2,
  is_default: idx === 0,
}));

export const PREVIEW_SESSION: AcademicSession = {
  id: "sess-2026-27",
  label: "2026-27",
  starts_on: "2026-08-01",
  ends_on: "2027-06-30",
  is_current: true,
};

export const PREVIEW_SUBJECTS: Subject[] = [
  { id: "s-math", code: "BSC101", name: "Engineering Mathematics I", short_name: "Maths I", description: "Matrices, eigenvalues, calculus & sequences", credits: 4, category: "theory", is_active: true },
  { id: "s-phys", code: "BSC102", name: "Engineering Physics", short_name: "Physics", description: "Optics, quantum mechanics & semiconductors", credits: 4, category: "theory", is_active: true },
  { id: "s-pps", code: "ESC101", name: "Programming for Problem Solving", short_name: "PPS / C", description: "Foundations of C programming & algorithms", credits: 4, category: "theory", is_active: true },
  { id: "s-bee", code: "ESC102", name: "Basic Electrical Engineering", short_name: "BEE", description: "DC/AC circuits, transformers & machines", credits: 3, category: "theory", is_active: true },
];

function addDaysISO(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function getPreviewDailyUpdates(): DailyUpdate[] {
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();
  const yesterday = addDaysISO(-1);
  return [
    {
      id: "du-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-math",
      update_date: today,
      class_overview:
        "Covered eigenvalues, eigenvectors, and Cayley-Hamilton theorem with two worked 3×3 matrix examples.",
      homework_text:
        "Solve Exercise 2.3 Q1 to Q6 in your tutorial notebook. Bring it tomorrow for checking.",
      homework_due_date: tomorrow,
      highlights: "Exam tip: Matrix inverse shortcut using Cayley-Hamilton was highlighted.",
      subject: PREVIEW_SUBJECTS[0],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "du-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-pps",
      update_date: today,
      class_overview:
        "Introduced for, while, and do-while loops along with break/continue statements and nested loop pattern printing.",
      homework_text:
        "Write C programs for: (1) Prime number check, (2) Fibonacci up to N terms, (3) Centered star pyramid.",
      homework_due_date: tomorrow,
      highlights: "Lab slot tomorrow will evaluate loops + dry-run tables.",
      subject: PREVIEW_SUBJECTS[2],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "du-3",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-phys",
      update_date: yesterday,
      class_overview:
        "Completed Newton's rings derivation and conditions for bright and dark fringes in thin films.",
      homework_text:
        "Practice 3 numericals on wedge-shaped thin film interference from Chapter 1.",
      homework_due_date: today,
      highlights: null,
      subject: PREVIEW_SUBJECTS[1],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewNotes(): ClassNote[] {
  const today = getTodayISO();
  const yesterday = addDaysISO(-1);
  return [
    {
      id: "n-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-math",
      title: "Lecture 12: Eigenvalues & Cayley-Hamilton Theorem",
      topic_date: today,
      summary: "Step-by-step method to verify the characteristic equation and compute matrix inverses fast.",
      content_markdown:
        "Characteristic Equation:\n  det(A - λI) = 0\n\nSteps to find A⁻¹:\n1. Compute the characteristic polynomial in λ.\n2. Replace λ with matrix A and verify the result is the zero matrix.\n3. Multiply the equation by A⁻¹ and isolate A⁻¹ on one side.\n4. Quick check: sum of eigenvalues = trace(A), product = det(A).",
      unit_number: 2,
      subject: PREVIEW_SUBJECTS[0],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "n-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-pps",
      title: "Lecture 9: Loops & Nested Pattern Logic in C",
      topic_date: today,
      summary: "Dry-run tables, off-by-one bug checks, and structured templates for star/number patterns.",
      content_markdown:
        "Golden rule for nested loops:\n- Outer loop controls the number of rows.\n- First inner loop prints leading spaces (if right-aligned or centered).\n- Second inner loop prints stars or numbers.\n\nAlways trace i = 1, 2, 3 on paper before coding.",
      unit_number: 2,
      subject: PREVIEW_SUBJECTS[2],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "n-3",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-bee",
      title: "Lecture 6: Thevenin & Norton Equivalent Circuits",
      topic_date: yesterday,
      summary: "Reducing multi-source DC networks into a single equivalent voltage/current source.",
      content_markdown:
        "Finding Vth and Rth:\n1. Remove the load resistor RL.\n2. Find open-circuit voltage across terminals A–B (this is Vth).\n3. Deactivate independent sources (short voltage sources, open current sources) to find Rth.\n4. Reconnect RL and compute IL = Vth / (Rth + RL).",
      unit_number: 1,
      subject: PREVIEW_SUBJECTS[3],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewAssignments(): Assignment[] {
  return [
    {
      id: "a-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-phys",
      title: "Assignment 1: Interference & Diffraction Numericals",
      due_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      professor_instructions:
        "Submit on clean A4 ruled sheets with a printed or neatly written cover page (Name, Roll No., Branch, Semester, Date). Late submissions lose 2 marks per day. Copying identical work will result in zero marks.",
      how_to_make:
        "1. Prepare a neat cover sheet using black pen for headings.\n2. Write each full question statement before starting the solution.\n3. Draw all ray diagrams with a sharp pencil and ruler.\n4. Clearly state Given Data → Formula → Substitution → Final Answer.\n5. Box every numerical answer with proper SI units and staple sheets in order.",
      submission_mode: "Handwritten A4",
      max_marks: 10,
      subject: PREVIEW_SUBJECTS[1],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "a-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-bee",
      title: "Assignment 2: DC Network Theorems Problem Set",
      due_at: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
      professor_instructions:
        "Solve all 5 questions using both Nodal Analysis and Thevenin's Theorem where specified. Submit during the Wednesday tutorial class.",
      how_to_make:
        "1. Redraw the original circuit diagram for every step (removal of RL, deactivated sources, equivalent circuit).\n2. Label node voltages and assumed current directions with arrows.\n3. Highlight the final equivalent circuit separately.\n4. Attach your tutorial sheet inside a transparent file folder.",
      submission_mode: "Spiral / Transparent File",
      max_marks: 15,
      subject: PREVIEW_SUBJECTS[3],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewSyllabus(): SyllabusTopic[] {
  return [
    { id: "sy-1", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-math", unit_number: 1, unit_title: "Matrices", topic_title: "Rank of a Matrix & Row Echelon Form", notes: null, status: "completed", sort_order: 1, subject: PREVIEW_SUBJECTS[0], created_at: "", updated_at: "" },
    { id: "sy-2", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-math", unit_number: 1, unit_title: "Matrices", topic_title: "Consistency of Linear Equations", notes: null, status: "completed", sort_order: 2, subject: PREVIEW_SUBJECTS[0], created_at: "", updated_at: "" },
    { id: "sy-3", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-math", unit_number: 2, unit_title: "Eigenvalues & Eigenvectors", topic_title: "Cayley-Hamilton Theorem", notes: "In progress this week", status: "ongoing", sort_order: 3, subject: PREVIEW_SUBJECTS[0], created_at: "", updated_at: "" },
    { id: "sy-4", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-math", unit_number: 2, unit_title: "Eigenvalues & Eigenvectors", topic_title: "Diagonalization of Symmetric Matrices", notes: null, status: "upcoming", sort_order: 4, subject: PREVIEW_SUBJECTS[0], created_at: "", updated_at: "" },
    { id: "sy-5", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-pps", unit_number: 1, unit_title: "Introduction to C", topic_title: "Data Types, Operators & Expressions", notes: null, status: "completed", sort_order: 1, subject: PREVIEW_SUBJECTS[2], created_at: "", updated_at: "" },
    { id: "sy-6", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-pps", unit_number: 2, unit_title: "Control Structures", topic_title: "Loops & Nested Pattern Logic", notes: "Lab practice ongoing", status: "ongoing", sort_order: 2, subject: PREVIEW_SUBJECTS[2], created_at: "", updated_at: "" },
    { id: "sy-7", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-pps", unit_number: 3, unit_title: "Arrays & Strings", topic_title: "1D & 2D Arrays", notes: null, status: "upcoming", sort_order: 3, subject: PREVIEW_SUBJECTS[2], created_at: "", updated_at: "" },
    { id: "sy-8", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-phys", unit_number: 1, unit_title: "Wave Optics", topic_title: "Interference in Thin Films & Newton's Rings", notes: null, status: "completed", sort_order: 1, subject: PREVIEW_SUBJECTS[1], created_at: "", updated_at: "" },
    { id: "sy-9", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-phys", unit_number: 2, unit_title: "Diffraction", topic_title: "Single Slit & Diffraction Grating", notes: null, status: "ongoing", sort_order: 2, subject: PREVIEW_SUBJECTS[1], created_at: "", updated_at: "" },
    { id: "sy-10", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-bee", unit_number: 1, unit_title: "DC Circuits", topic_title: "KCL, KVL, Nodal & Mesh Analysis", notes: null, status: "completed", sort_order: 1, subject: PREVIEW_SUBJECTS[3], created_at: "", updated_at: "" },
    { id: "sy-11", session_id: PREVIEW_SESSION.id, semester_id: "sem-1", branch_id: null, subject_id: "s-bee", unit_number: 1, unit_title: "DC Circuits", topic_title: "Thevenin & Norton Theorems", notes: null, status: "ongoing", sort_order: 2, subject: PREVIEW_SUBJECTS[3], created_at: "", updated_at: "" },
  ];
}

export function getPreviewQuestions(): ImportantQuestion[] {
  return [
    {
      id: "q-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-math",
      unit_number: 2,
      question_text: "Verify Cayley-Hamilton theorem for a given 3×3 matrix A and hence compute A⁻¹ and A⁴.",
      answer_hint: "Expand |A - λI| = 0 carefully; cross-check trace and determinant against your eigenvalues.",
      marks: "10 Marks",
      is_professor_marked: true,
      professor_note: "Marked directly in Lecture 12 — high chance of appearing in Mid-Sem.",
      subject: PREVIEW_SUBJECTS[0],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "q-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-pps",
      unit_number: 2,
      question_text: "Explain the difference between while and do-while loops with a flowchart and a working C example.",
      answer_hint: "Highlight entry-controlled vs exit-controlled behavior and show a case where condition is initially false.",
      marks: "5 Marks",
      is_professor_marked: true,
      professor_note: "Asked repeatedly in past internal assessments.",
      subject: PREVIEW_SUBJECTS[2],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "q-3",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-phys",
      unit_number: 1,
      question_text: "Differentiate between Fresnel and Fraunhofer diffraction with neat schematic diagrams.",
      answer_hint: "Present as a 2-column table covering source distance, wavefront shape, and lens usage.",
      marks: "5 Marks",
      is_professor_marked: false,
      professor_note: null,
      subject: PREVIEW_SUBJECTS[1],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "q-4",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-bee",
      unit_number: 1,
      question_text: "State Thevenin's theorem and derive the condition for maximum power transfer in a DC circuit.",
      answer_hint: "Set dP/dRL = 0 to prove RL = Rth and show Pmax = Vth² / (4Rth).",
      marks: "10 Marks",
      is_professor_marked: true,
      professor_note: "Emphasized derivation steps during tutorial session.",
      subject: PREVIEW_SUBJECTS[3],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewAnnouncements(): Announcement[] {
  const today = getTodayISO();
  return [
    {
      id: "ann-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: null,
      branch_id: null,
      title: "Mid-Semester Attendance & ID Card Notice",
      body: "All first-semester students must verify their attendance status before Friday 4:00 PM. Carry your valid college ID card to every upcoming lab evaluation and mid-sem exam.",
      priority: "important",
      is_pinned: true,
      announcement_date: today,
      expires_on: null,
      action_label: null,
      action_url: null,
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewOpportunities(): Opportunity[] {
  return [
    {
      id: "opp-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: null,
      branch_id: null,
      title: "Smart India Campus Buildathon 2027",
      opportunity_type: "hackathon",
      organizer: "Innovation Cell · National Partner",
      mode: "Hybrid",
      location: "Online Screening · Finals at Campus Auditorium",
      prize_pool: "₹1,00,000 + Internship Shortlists",
      team_size: "2–4 members",
      registration_deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      event_start_date: addDaysISO(18),
      event_end_date: addDaysISO(20),
      details:
        "36-hour product hackathon open to all 1st-year through 4th-year B.Tech students across CSE, IT, ECE, and MECH. Tracks include AI Tools, Hardware/IoT, FinTech, and Campus Sustainability.",
      registration_url: "https://unstop.com",
      external_links: [
        { label: "Problem Statements", url: "https://devfolio.co" },
      ],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "opp-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: null,
      branch_id: null,
      title: "Intro to Git, GitHub & Open Source Workshop",
      opportunity_type: "workshop",
      organizer: "Student Developer Club",
      mode: "Offline",
      location: "Seminar Hall B",
      prize_pool: "Certificate + Stickers",
      team_size: "Solo",
      registration_deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      event_start_date: addDaysISO(6),
      event_end_date: addDaysISO(6),
      details:
        "Beginner-friendly hands-on workshop covering Git basics, pull requests, and contributing to open-source repos. Bring your laptop charged.",
      registration_url: "https://github.com",
      external_links: [],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function getPreviewExams(): Exam[] {
  return [
    {
      id: "e-1",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-math",
      title: "Mid-Semester Exam — Engineering Mathematics I",
      exam_type: "mid_sem",
      exam_date: addDaysISO(12),
      start_time: "10:00 AM",
      end_time: "12:00 PM",
      room: "Block A · Hall 204",
      syllabus_scope: "Unit 1 (Matrices & Linear Systems) and Unit 2 (Eigenvalues & Cayley-Hamilton Theorem).",
      instructions: "Bring college ID card and non-programmable scientific calculator. Arrive 15 minutes before reporting time.",
      subject: PREVIEW_SUBJECTS[0],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: "e-2",
      session_id: PREVIEW_SESSION.id,
      semester_id: "sem-1",
      branch_id: null,
      subject_id: "s-pps",
      title: "Class Test 1 — C Programming Fundamentals",
      exam_type: "class_test",
      exam_date: addDaysISO(5),
      start_time: "02:00 PM",
      end_time: "03:00 PM",
      room: "Lab 3 · CS Block",
      syllabus_scope: "Data types, operators, conditionals, and loops (including dry-run output questions).",
      instructions: "Written + dry-run test. No phones or smartwatches allowed.",
      subject: PREVIEW_SUBJECTS[2],
      documents: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

