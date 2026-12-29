<p>
  <img src="public/logo.svg" width="56" height="56" alt="All Your Needs logo" />
</p>

# All Your Needs — Academic Hub

**Live Site:** [https://allyourneeds.site](https://allyourneeds.site)

Clean, minimal academic hub for **CSE, IT, ECE, and MECH** built to scale from **Semester 1** through **Semester 8** and future academic sessions.

## Features
- **Public student portal (no student login required):**
  - Branch & Semester picker (`CSE`, `IT`, `ECE`, `MECH` · Sem `1–8`) with remembered selection and clean URLs (`/cse/sem-1/...`)
  - Responsive navigation: persistent left sidebar on desktop and swipeable three-lines (`≡`) drawer on mobile/tablet
  - Today's Class Overview, Today's Class Notes (+ inline PDF/image viewer, open in new tab, direct download & date archive)
  - Tomorrow's Homework (+ Upcoming / Past archive + private `localStorage` checkboxes)
  - Assignments (due countdown, professor's instructions, step-by-step **How to Make It** guide, PDF/image attachments)
  - Syllabus Tracker (subject progress tiles with smooth auto-scroll, collapsible unit accordions, search, and status tabs)
  - Important Questions (dedicated toggle for **Marked by Professor**)
  - Examinations (countdowns, timings, rooms, syllabus scope, guidelines)
  - Opportunities (hackathons, internships, workshops, competitions, scholarships & links)
  - Announcements (priority badges, pinned notices, optional CTA links & attachments)
  - About (`/about` — creator & team photos/bios), Contact (`/contact` — direct message inbox), and optional Support (`/support` — UPI QR/ID card in the sidebar/drawer, toggleable by Main Admin)
  - Global Search (`Ctrl/Cmd + K`), Light / Dark theme toggle (follows system default), seen-aware `"New"` update dots, bottom-right loading status pill with slow/stalled retry & offline/back-online notices, and installable PWA support
- **Admin-only login with Main Admin approval workflow (`≡` → Admin Login → `/admin`):**
  - **Main Admin:** publishes live directly, reviews & approves/rejects sub-admin changes with diff view & private PDF/image preview, manages branches/semesters/sessions/subjects, manages sub-admin accounts & scopes, edits About/Contact/Support (UPI) pages (including instant Support ON/OFF visibility) & reads student messages (`/admin/site`), and cleans up stale files (`/admin/storage`).
  - **Sub-Admins:** create drafts, submit new entries, propose safe edits to live posts (the live version stays untouched until approved), upload PDFs/images to a private staging bucket, request deletions, and clear reviewed (`approved` / `rejected`) entries from `/admin/my-submissions`.
  - **Categorized Syllabus Workspace:** Subject tabs → Unit cards with inline Quick-Add, Bulk Add, and 1-click `Soon | Ongoing | Done` toggles.
  - **Flexible Multi-Branch & RBAC:** Assign content to any combination of 1, 2, 3, or all branches; grant All Access or specific Branch / Semester / Subject / Section rules from `/admin/team`.
- **Design System:** Warm Archival Parchment light mode / Espresso Ink dark mode with Deep Oxford Navy accents (`#1E3A5F` / `#93B4E0`), **Newsreader** serif headings, **IBM Plex Sans** body, and **IBM Plex Mono** metadata — zero purple.

---

## Setup Guide (Supabase + Next.js)

### 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a project.
2. Open **SQL Editor** and run the migration files **in order** (`supabase/migrations/`), or push them via Supabase CLI (`supabase db push`):
   - `001_schema.sql` through `015_allow_subadmin_delete_reviewed_submissions.sql`
   - *(Optional sample data: `005_optional_demo_data.sql`)*

### 2. Create Your First Main Admin
1. In **Supabase → Authentication → Users**, click **Add user** (email + strong password, check **Auto Confirm User**).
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
NEXT_PUBLIC_SITE_URL=https://allyourneeds.site
```
> Keep `SUPABASE_SERVICE_ROLE_KEY` server-only (never add `NEXT_PUBLIC_`). It is used strictly to promote approved uploads from `pending-docs` → `public-docs`, sign private preview URLs, manage sub-admin accounts, and run Storage Hygiene.

### 4. Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000` for the student portal and open **`≡` → Admin Login** (or `http://localhost:3000/admin`) for the admin panel.

### 5. Production Deployment
Hosted on **Vercel** (`bom1` Mumbai) with auto-deploy from `main`, serving **`https://allyourneeds.site`** (`www.allyourneeds.site` and `all-your-needs.vercel.app` both permanently 308-redirect to `https://allyourneeds.site`).

---

## Moving to Future Semesters
1. Open **`/admin/structure`**.
2. Toggle the next semester (e.g. **Semester 2**) to **Active**.
3. Create and link that semester's subjects across CSE, IT, ECE, and MECH.
4. When a new academic year starts, add a session (e.g. `2027-28`) and mark it **Current** — all past years remain safely archived. Deleting an old session automatically cleans up linked attachments.
