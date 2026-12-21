# All Your Needs — Academic Portal

Clean, minimal academic hub for **CSE, IT, ECE, and MECH** built to scale from **Semester 1** through **Semester 8** and future academic sessions.

## Features
- **Public student portal (no student login required):**
  - Branch & Semester picker (`CSE`, `IT`, `ECE`, `MECH` · Sem `1–8`) with remembered selection and shareable URLs (`/cse/sem-1/...`)
  - Today's Class Overview, Today's Class Notes (+ inline PDF viewer & date archive)
  - Tomorrow's Homework (+ Upcoming / Past archive + private `localStorage` checkboxes)
  - Assignments (last date countdown, professor's instructions, step-by-step **How to Make It** guide, PDF attachments)
  - Syllabus Tracker (progress bars, Ongoing / Completed / Upcoming tabs)
  - Important Questions (dedicated toggle for **Marked by Professor**)
  - Examinations (countdowns, timings, rooms, syllabus scope, guidelines)
  - Global Search (`Ctrl/Cmd + K`), Light / Dark theme toggle (follows system default), and WhatsApp share buttons
- **Admin-only login with Main Admin approval workflow (`/admin`):**
  - **Main Admin:** publishes live directly, reviews & approves/rejects sub-admin changes with diff view & private PDF preview, manages branches/semesters/sessions/subjects, and manages sub-admin permissions.
  - **Sub-Admins:** create drafts, submit new entries, propose safe edits to already-live posts (the live version stays untouched until approved), upload PDFs to a private staging bucket, and request deletions.
  - **Flexible RBAC:** Main Admin can grant All Access or assign any combination of Branch / Semester / Subject / Section rules from `/admin/team`.
  - **Shared Common Subjects:** Link one subject (e.g., Engineering Maths I) to CSE, IT, ECE, and MECH — upload notes once and every linked branch sees them.
- **Design System:** Clean warm-paper light/dark surfaces with **Deep Teal** (`#0F766E`) accent — zero purple.

---

## Setup Guide (Supabase + Next.js)

### 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a free project.
2. Open **SQL Editor** and run the migration files **in order**:
   1. `supabase/migrations/001_schema.sql`
   2. `supabase/migrations/002_rls.sql`
   3. `supabase/migrations/003_storage.sql`
   4. `supabase/migrations/004_seed.sql`
   5. *(Optional demo data)* `supabase/migrations/005_optional_demo_data.sql`

### 2. Create Your First Main Admin
1. In **Supabase → Authentication → Users**, click **Add user** and create your account (email + strong password, check **Auto Confirm User**).
2. Copy the new user's UUID and run this in **SQL Editor**:
```sql
insert into public.admin_profiles (user_id, email, full_name, role, has_all_access, is_active)
values (
  'YOUR_USER_UUID_HERE',
  'your-email@college.edu',
  'Your Name',
  'main_admin',
  true,
  true
);
```

### 3. Configure Environment Variables
Copy `.env.local.example` to `.env.local` and fill in your values from **Supabase → Project Settings → API**:
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
```
> Keep `SUPABASE_SERVICE_ROLE_KEY` server-only (never add `NEXT_PUBLIC_`). It is used strictly to promote approved PDFs from `pending-docs` → `public-docs`, sign private preview URLs, and create sub-admin accounts.

### 4. Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000` for the student portal and `http://localhost:3000/admin` for the admin panel.

> Even before adding `.env.local`, the student portal opens in **Preview Mode** with sample Semester 1 data so you can explore the full layout right away.

### 5. Deploy to Vercel
1. Push this repo to GitHub and import it in [vercel.com](https://vercel.com).
2. Add the same three environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) in Vercel Project Settings.
3. Deploy!

---

## Moving to Future Semesters
1. Open `/admin/structure`.
2. Toggle the next semester (e.g. **Semester 2**) to **Active**.
3. Create and link that semester's subjects across CSE, IT, ECE, and MECH.
4. When a new academic year starts, add a session (e.g. `2027-28`) and mark it **Current** — all past years remain safely archived.

