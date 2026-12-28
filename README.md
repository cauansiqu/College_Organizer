# College Organizer

[![CI](https://github.com/cauansiqu/College_Organizer/actions/workflows/CI.yml/badge.svg)](https://github.com/cauansiqu/College_Organizer/actions/workflows/CI.yml)

A course, assignment, and grade tracker for college students, built from one
Expo/React Native codebase and backed by Supabase Postgres with per-user
row-level security. The web version is live and works on phones and laptops.
The native iOS and Android app runs in development through Expo Go and is not
in the app stores yet.

**Live app:** https://college-organizer-virid.vercel.app
Click **Try the demo** on the login screen. No account is needed, and you get
your own private copy of the sample data.

<p align="center">
  <img src="screenshots/login.png" alt="Login screen with the Try the demo button" width="19%">
  <img src="screenshots/home.png" alt="Home dashboard" width="19%">
  <img src="screenshots/assignments.png" alt="Assignments week strip and checklist" width="19%">
  <img src="screenshots/grades.png" alt="Grades by course" width="19%">
  <img src="screenshots/dark.png" alt="Home dashboard in dark mode" width="19%">
</p>
<p align="center"><sub>Login, Home, Assignments, Grades, and Home in dark mode. Native iOS build running in Expo Go with the demo data.</sub></p>

## Features

- **Dashboard** with overdue, due-today, due-this-week, and high-priority
  summaries
- **Courses and assignments** with full create, edit, and delete
- **Calendar** (month grid on wide screens, week strip on phones) with
  tap-to-preview days and assignments
- **Checklist** sortable by due date or priority
- **Plan tab**: a 14-day agenda on phones and a week board on wide screens,
  with daily study tasks you can check off, work shifts, and recent changes
- **Synced assignments** imported from my school's course sites show where
  they came from, and their title, due date, and course are locked in the
  edit form
- **Work shifts on the calendar**, with a per-device toggle to hide them
- **Grades** per course: points earned over points possible, optional
  weighted categories, and letter-grade cutoffs you can set per course.
  Percentages show one decimal, cut off instead of rounded, so the number
  always agrees with the letter
- **Semesters**: every tab shows the current semester. "Start new semester"
  moves the old one into **Past semesters**, with a credit-weighted GPA for
  each semester and overall (counting only what's in the app). Scores and an
  official final grade can still be edited there, but courses and assignments
  can't be added, renamed, or deleted
- **Due-date reminders** in the native iOS and Android build (5, 3, and 1
  days before, plus the morning it's due)
- **Settings** behind a gear on every tab: account, semesters, appearance,
  preferences, export, planner sync status, feedback, version, and sign out,
  which used to be on Home
- **Profile** with name, school, major, graduation term, and a photo, plus
  changing the password. Demo visitors don't have one
- **Preferences that follow the account** between phone and laptop: which day
  the month calendar starts on, and default grade cutoffs for new courses
- **Export** assignments to a spreadsheet (CSV) or calendar file (.ics), for
  the current semester or all of them
- **Planner sync status** that turns amber when the outside sync hasn't run
  recently
- **Accounts** with email and password, email confirmation, and light and
  dark themes
- **Demo mode** using anonymous sign-in and seeded sample data, including
  plan tasks, work shifts, and a past semester where an official grade
  replaces the calculated one

## Tech stack

| Layer | Choice |
|---|---|
| App | Expo SDK 58 (React Native) + Expo Router, TypeScript in strict mode |
| Backend | Supabase: Postgres, Auth, Storage, Row Level Security |
| Notifications | `expo-notifications`, scheduled on the device |
| Web hosting | Vercel |
| CI | GitHub Actions: type-check, lint and tests on every pull request and push to `main` |

## How it's built

```
app/            Screens (Expo Router: folder names become routes)
components/     Shared UI: assignment form, calendar, date picker, modals
storage/        storage.ts, the one file every screen goes through for data
lib/            Supabase client, reminders, preferences, file saving, demo seeding
utils/          Dates, grade and GPA math, plan helpers, export builders, alerts
supabase/       Version-controlled SQL migrations
```

**One data seam.** Every screen reads and writes through the functions in
`storage/storage.ts` and never talks to the database directly. The app began
with on-device storage only. Moving it to Supabase meant rewriting the inside
of that one file while the screens stayed the same.

**Semesters through the same seam.** `getCourses()`, `getAssignments()`,
`getCategories()` and `getPlanTasks()` filter to the current semester in the
query, so the tabs didn't need to know semesters exist. The database guards
the rest: a partial unique index allows at most one current semester per
user, a trigger puts courses inserted by SQL into it, and the
`start_new_semester` function switches semesters in one transaction.

**Security enforced by the database.** Each table has Row Level Security
policies limiting every read and write to `auth.uid() = user_id`. The
publishable key ships in the client by design, so the policies are what keep
one user's data from another, not the app code.

**Private profile photos.** Photos live in a private storage bucket whose
policies limit each user to their own folder, and they're shown through
signed URLs that expire after an hour. Each one is cropped to a square and
resized before upload.

**Schema in version control.** The tables were first created by hand in the
dashboard, and the documented schema drifted from the real one. Schema
changes now go through SQL files in `supabase/migrations/`.

**Testing a migration before applying it.** The semesters migration first ran
against the live database inside a transaction that always rolls back. It
checked the RLS policies, the trigger, the switch function, and the delete
rules, and was applied only after every check passed.

**Preferences without a migration.** Week start and default cutoffs are
stored in the Supabase auth user's metadata, where an update merges with
what's already there. A change shows immediately and rolls back if saving
fails.

**Planner data from outside the app.** The app only reads the planner tables,
apart from checking off tasks. A separate sync job that I run outside this
repo writes them with SQL. It has no logged-in user, so RLS doesn't limit it
and every row it writes has to name its owner. It only uses the current
semester's courses and never creates semesters or courses. The app still
reads those rows through RLS, and Settings warns when the sync goes stale.

**Demo mode.** "Try the demo" signs the visitor in as an anonymous Supabase
user. The root layout holds a loading state while it seeds sample courses,
assignments, plan tasks and shifts, with dates relative to today, plus one
finished semester, so the app never opens empty. Anonymous users get their
own `user_id`, so the same RLS policies isolate each visitor's copy.

## Problems I ran into

- **Dates shifting by a day.** `new Date("YYYY-MM-DD")` parses as UTC
  midnight, which is the previous day in US timezones. Two screens disagreed
  about what was due today. All parsing now goes through one helper that
  builds local dates.
- **RLS on with no policies.** Enabling Row Level Security without writing
  policies denies every request and returns empty results with no error.
- **Client-made ids versus database ids.** The app created ids with
  `Date.now()` while Postgres generated UUIDs, so edits and deletes missed
  their rows. Save functions now return the row the database created.
- **Web differences in React Native.** `Alert.alert()` does nothing on web,
  and the auth storage library crashed during the server pre-render step.
  Both are wrapped in small cross-platform helpers.
- **An exact 90% showing a B.** A weighted average of exactly 90% came out
  as 89.99999999999999. Cutoffs now compare a rounded value, and tests
  cover it.
- **Live site stuck on the spinner.** After the Expo SDK 58 upgrade, a custom
  `+html.tsx` must render Expo's script and style tags. The build passed, so
  I now open the built site in a browser after every upgrade.
- **Date picker saving the wrong day.** It turned dates into text in UTC, so
  in the evening it saved tomorrow's date, and cancelling it set today's date.
- **Every preference tap rescheduling all reminders.** The reminder effect
  depended on the whole session object, which is replaced on every user
  update and token refresh. It now depends on the user id.
- **A delete rule that could block deleting users.** I first planned
  `on delete restrict` to protect semesters that still have courses. Deleting
  a user cascades to both tables, and `restrict` could refuse if it reached
  the semester first. `no action` protects the same way but checks at the end
  of the statement. I switched during review, and the dry run confirmed that
  deleting a user works.

[`CLAUDE.md`](./CLAUDE.md) has the full list with details.

## Running it locally

```bash
git clone https://github.com/cauansiqu/College_Organizer.git
cd College_Organizer
npm install
```

Create a Supabase project, run the SQL files in `supabase/migrations/` in
order from the SQL editor, and turn on anonymous sign-ins if you want the
demo button to work. Then add a `.env` file in the project root:

```
EXPO_PUBLIC_SUPABASE_URL=your-project-url
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Start the dev server:

```bash
npx expo start        # QR code for a phone, plus options for web
npm run web           # or open straight in a browser
```

Checks that CI runs:

```bash
npx tsc --noEmit
npm run lint
npm test
```

## Limitations and what's next

- Automated tests, run in CI, cover grade math, semester names and GPA,
  export, preferences, sync status, and profile helpers. Screens are still
  checked by hand.
- The native app isn't published to the app stores, so on a phone the live
  version is the website.
- Reminders are local to the device and don't run on web. A change made on
  the web only reaches a phone's reminders the next time the app starts there.
- Next: a standalone mobile build, syncing assignments for each new semester,
  and updating the Expo packages that `expo-doctor` flags as behind.

## About

A solo project by Cauan Siqueira, a Computer Science student at SIUE. It was
built with AI pair-programming (Claude Code); the design decisions,
debugging, and review of every change are mine.