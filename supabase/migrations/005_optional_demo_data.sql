-- ============================================================================
-- All Your Needs — Optional Demo Data (005_optional_demo_data.sql)
-- Run ONLY if you want sample Semester 1 subjects & entries to preview the UI.
-- Safe to skip in production (or delete later from /admin/structure).
-- ============================================================================

do $$
declare
  v_session_id uuid;
  v_sem1_id uuid;
  v_cse_id uuid;
  v_it_id uuid;
  v_ece_id uuid;
  v_mech_id uuid;
  v_math_id uuid;
  v_phys_id uuid;
  v_pps_id uuid;
  v_bee_id uuid;
begin
  select id into v_session_id from public.academic_sessions where label = '2026-27' limit 1;
  select id into v_sem1_id from public.semesters where number = 1 limit 1;
  select id into v_cse_id from public.branches where code = 'cse' limit 1;
  select id into v_it_id from public.branches where code = 'it' limit 1;
  select id into v_ece_id from public.branches where code = 'ece' limit 1;
  select id into v_mech_id from public.branches where code = 'mech' limit 1;

  -- Common Semester 1 subjects
  insert into public.subjects (code, name, short_name, credits)
  values
    ('BSC101', 'Engineering Mathematics I', 'Maths I', 4.0),
    ('BSC102', 'Engineering Physics', 'Physics', 4.0),
    ('ESC101', 'Programming for Problem Solving', 'PPS / C', 4.0),
    ('ESC102', 'Basic Electrical Engineering', 'BEE', 3.0)
  on conflict (code) do update set name = excluded.name;

  select id into v_math_id from public.subjects where code = 'BSC101';
  select id into v_phys_id from public.subjects where code = 'BSC102';
  select id into v_pps_id  from public.subjects where code = 'ESC101';
  select id into v_bee_id  from public.subjects where code = 'ESC102';

  -- Link shared subjects across CSE, IT, ECE, MECH
  insert into public.subject_offerings (subject_id, branch_id, semester_id, session_id, sort_order)
  select s_id, b_id, v_sem1_id, v_session_id, ord
  from (values
    (v_math_id, v_cse_id, 1), (v_math_id, v_it_id, 1), (v_math_id, v_ece_id, 1), (v_math_id, v_mech_id, 1),
    (v_phys_id, v_cse_id, 2), (v_phys_id, v_it_id, 2), (v_phys_id, v_ece_id, 2), (v_phys_id, v_mech_id, 2),
    (v_pps_id,  v_cse_id, 3), (v_pps_id,  v_it_id, 3), (v_pps_id,  v_ece_id, 3), (v_pps_id,  v_mech_id, 3),
    (v_bee_id,  v_cse_id, 4), (v_bee_id,  v_it_id, 4), (v_bee_id,  v_ece_id, 4), (v_bee_id,  v_mech_id, 4)
  ) as t(s_id, b_id, ord)
  on conflict (subject_id, branch_id, semester_id, session_id) do nothing;

  -- Sample Daily Update (Today)
  insert into public.daily_updates (
    session_id, semester_id, branch_id, subject_id, update_date, class_overview, homework_text, homework_due_date
  ) values (
    v_session_id, v_sem1_id, null, v_math_id, current_date,
    'Covered eigenvalues, eigenvectors, and Cayley-Hamilton theorem with two worked examples.',
    'Solve Exercise 2.3 Q1 to Q6 in your tutorial notebook.',
    current_date + 1
  ), (
    v_session_id, v_sem1_id, null, v_pps_id, current_date,
    'Introduced loops (for, while, do-while) and nested loop pattern printing in C.',
    'Write C programs for prime number check, Fibonacci series, and star pyramid.',
    current_date + 1
  );

  -- Sample Class Note (shared)
  insert into public.class_notes (
    session_id, semester_id, branch_id, subject_id, title, topic_date, summary, content_markdown, unit_number
  ) values (
    v_session_id, v_sem1_id, null, v_math_id,
    'Lecture 12: Eigenvalues & Cayley-Hamilton Theorem',
    current_date,
    'Shortcut method to find inverse of a 3x3 matrix and verify characteristic equations.',
    E'### Key Formula\n\nCharacteristic equation: `det(A - λI) = 0`\n\n1. Find eigenvalues by solving the cubic polynomial.\n2. Substitute `A` into its own characteristic equation to compute `A⁻¹`.\n3. Double-check the trace (`sum of diagonal = sum of eigenvalues`).',
    2
  );

  -- Sample Assignment (shared)
  insert into public.assignments (
    session_id, semester_id, branch_id, subject_id, title, due_at,
    professor_instructions, how_to_make, submission_mode, max_marks
  ) values (
    v_session_id, v_sem1_id, null, v_phys_id,
    'Assignment 1: Interference & Diffraction Numericals',
    now() + interval '4 days',
    'Submit on clean A4 ruled sheets with front cover page containing Name, Roll No., Branch, and Date. Late submissions lose 2 marks per day.',
    E'1. Write the cover page neatly using black pen for headings.\n2. Copy each question clearly before solving.\n3. Draw ray diagrams with pencil and ruler.\n4. Box every final numerical answer with correct SI units.\n5. Staple the sheets in sequence (do not fold).',
    'Handwritten A4',
    10
  );

  -- Sample Syllabus Topics
  insert into public.syllabus_topics (
    session_id, semester_id, branch_id, subject_id, unit_number, unit_title, topic_title, status, sort_order
  ) values
    (v_session_id, v_sem1_id, null, v_math_id, 1, 'Matrices', 'Rank of a Matrix & Row Echelon Form', 'completed', 1),
    (v_session_id, v_sem1_id, null, v_math_id, 1, 'Matrices', 'System of Linear Equations', 'completed', 2),
    (v_session_id, v_sem1_id, null, v_math_id, 2, 'Eigenvalues & Eigenvectors', 'Cayley-Hamilton Theorem', 'ongoing', 3),
    (v_session_id, v_sem1_id, null, v_math_id, 2, 'Eigenvalues & Eigenvectors', 'Diagonalization of Matrices', 'upcoming', 4),
    (v_session_id, v_sem1_id, null, v_pps_id, 1, 'Introduction to C', 'Data Types, Operators & Expressions', 'completed', 1),
    (v_session_id, v_sem1_id, null, v_pps_id, 2, 'Control Structures', 'Loops & Nested Patterns', 'ongoing', 2);

  -- Sample Important Questions
  insert into public.important_questions (
    session_id, semester_id, branch_id, subject_id, unit_number, question_text, answer_hint, marks, is_professor_marked, professor_note
  ) values (
    v_session_id, v_sem1_id, null, v_math_id, 2,
    'Verify Cayley-Hamilton theorem for a given 3x3 matrix A and hence find A⁻¹.',
    'Expand |A - λI| = 0 carefully; check determinant matches product of eigenvalues.',
    '10 Marks', true, 'Repeated in last 3 mid-sem papers — professor emphasized in Lecture 12.'
  ), (
    v_session_id, v_sem1_id, null, v_phys_id, 1,
    'Differentiate between Fresnel and Fraunhofer diffraction with neat diagrams.',
    'Use a 2-column comparison table covering source distance, wavefront, and lens requirement.',
    '5 Marks', false, null
  );

  -- Sample Exam
  insert into public.exams (
    session_id, semester_id, branch_id, subject_id, title, exam_type, exam_date, start_time, end_time, room, syllabus_scope, instructions
  ) values (
    v_session_id, v_sem1_id, null, v_math_id,
    'Mid-Semester Exam — Engineering Mathematics I',
    'mid_sem', current_date + 14, '10:00 AM', '12:00 PM', 'Block A — Hall 204',
    'Units 1 & 2 (Matrices, Rank, Eigenvalues, Cayley-Hamilton Theorem)',
    'Bring college ID card and non-programmable scientific calculator. Arrive 15 minutes early.'
  );
end $$;

