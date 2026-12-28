# College Organizer

A personal college organization app for tracking courses, assignments, due
dates, and priorities. Built with Expo (React Native) with web support, so it
runs on iOS, Android, and in a browser.

**Owner:** Cauan Siqueira — CS student at SIUE.

---

## How to work with me on this project

- **Explain the "why," not just the "what."** When suggesting a change,
  briefly say what problem it solves and what the tradeoffs are.
- **Add short comments to new code** so it's understandable later.
- **Point out potential bugs proactively**, including in code I've already
  written — don't just answer the narrow question asked.
- **Verify before claiming something works.** Run `npx tsc --noEmit`,
  `npm run lint` and `npm test` after changes and report the actual result.
  Don't say a fix works without checking. (`npm run lint` covers every folder; plain
  `npx expo lint` skips most of them.)
- **Keep dependencies minimal.** Don't add a library unless it's genuinely
  necessary and you've explained why.
- **Prefer small, reviewable changes** over large rewrites. I want to
  understand every change that lands in my repo.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Expo SDK 58 (React Native) + Expo Router (file-based routing) |
| Language | TypeScript (strict mode on) |
| Local storage | AsyncStorage (Supabase auth session, theme choice, and the "Show work shifts" toggle — all app data lives in Supabase) |
| Account preferences | Supabase auth `user_metadata` (week start, default grade cutoffs) — see "Account preferences" below |
| File export | `expo-file-system` + `expo-sharing` on phones, a normal download on web |
| Backend | Supabase Postgres — courses/assignments/categories, the planner tables (plan_tasks/work_shifts/planner_changes/planner_meta), semesters and profiles, scoped per user via RLS; Supabase Storage (private `avatars` bucket) for profile photos |
| Notifications | `expo-notifications` — local (on-device) scheduled reminders only, mobile only (iOS/Android); no push server |
| Web hosting | Vercel — live at college-organizer-virid.vercel.app (env vars and build config are set in Vercel's dashboard, not in this repo) |
| CI | GitHub Actions (type-check + lint + tests on pull requests and push to main) |

---

## Commands

```bash
npx expo start          # start dev server
npx expo start -c       # start with cache cleared (needed after env/config changes)
npx tsc --noEmit        # type-check — must pass with zero errors
npm run lint            # lint every folder — must pass with zero warnings
                        # (plain `npx expo lint` skips most folders)
npm test                # unit tests (utils/ and supabase/functions/) — must all pass
npx expo export -p web  # production web build (also runs the Node pre-render step)
```

---

## Project structure

```
app/                       Every screen (Expo Router: folder names = routes)
  +html.tsx                Web-only HTML shell (viewport/safe-area meta) — gotcha #11
  _layout.tsx              Root layout — tracks the Supabase session and gates
                           (tabs)/course/settings vs (auth) with Stack.Protected
  settings.tsx             Settings screen (gear in every tab's header):
                           account/demo card, semester section, connected
                           calendars, preferences
                           (appearance, week start, default cutoffs, show work
                           shifts), export, planner sync status, about links,
                           version, sign out / leave demo, delete account
  export.tsx               Export assignments as CSV or .ics (from Settings)
  connect-moodle.tsx       Connect, sync, replace or disconnect the Moodle calendar link
                           (from Settings; not for demo users)
  profile.tsx              Profile screen (from the Settings account card; not
                           for demo users): photo, name/school/major/graduation,
                           email, change password
  privacy.tsx              Privacy page. Public: works signed in or out
  delete-account.tsx       Delete account (from Settings; not for demo users)
  auth/
    confirm.tsx            Where email links land: Confirm button, new password,
                           request a new link. Public — see "Sign-up and email"
  (auth)/
    _layout.tsx            Auth group layout — header hidden
    index.tsx              Login/signup screen (toggles between the two)
  (tabs)/
    _layout.tsx            The bottom tab bar itself, plus the Settings gear
    index.tsx              HOME tab — dashboard: stats, overdue, due-this-week,
                           high priority, course chips
    plan.tsx               PLAN tab — 14-day agenda (today through today + 14),
                           or a week board at 900px and wider
    courses.tsx            COURSES tab — list/add/delete courses
    assignments.tsx        ASSIGNMENTS tab — calendar + sortable checklist
    grades.tsx             GRADES tab — per-course weighted averages, letter
                           grades, category management
  course/
    [id].tsx               Course detail screen (dynamic route)

  semester/
    new.tsx                "Start new semester" (from Settings)
    past.tsx               Past semesters list with cumulative GPA
    [id].tsx               One past semester: GPA, courses, score and official
                           grade editing only — no add/delete/rename

components/
  AssignmentFormModal.tsx  Shared Add/Edit assignment popup (used by BOTH
                           assignments.tsx and course/[id].tsx — edit here once)
  CalendarMonth.tsx        Month grid (wide screens) / 7-day strip (phones)
  DatePickerField.tsx      Due-date input; native picker on mobile, text input on web
  DayListSheet.tsx         Bottom sheet listing a day's assignments, opened by
                           tapping a calendar day
  AssignmentDetailModal.tsx  Single-assignment detail popup (opened from the
                           calendar or day list) — mark complete, edit, delete
  GradeThresholdsModal.tsx  Edit a course's letter-grade cutoffs and manage
                           its weighted grade categories (add/edit/delete).
                           `forDefaults` = the Settings default-cutoffs popup
  SegmentedControl.tsx     Pick-one control (Sun | Mon, export format and scope)
  SemesterEditSheet.tsx    Edit a semester's name and optional dates
  PastAssignmentRow.tsx    An assignment in a past semester (score inputs only)
  PlanDayCard.tsx          One day's card in the Plan agenda (due items, plan
                           tasks, shifts)
  PlanItems.tsx            DueItem / ShiftItem rows shared by the Plan views
  PlanTaskRow.tsx          A single checkable plan task
  WeekBoard.tsx            Wide-screen (900px+) week board for the Plan tab

storage/storage.ts         ALL data reads/writes. Every screen goes through this
                           file — queries Supabase, scoped to the logged-in user.
types/index.ts             Course, Assignment, Category and Semester types, plus
                           the planner types (PlanTask, WorkShift, PlannerChange,
                           PlannerMeta) and Profile / ProfileFields
constants/theme.ts         All colors and fonts, defined once
context/ThemeContext.tsx   Theme provider — System/Light/Dark saved per device
utils/dates.ts             parseLocalDate() — the ONLY correct way to parse dates;
                           also toLocalISODate() (Date → "YYYY-MM-DD") and
                           daysUntil()
utils/alerts.ts            notify() / confirmDestructive() — cross-platform alerts
utils/grades.ts            Grade math — percentage/letter-grade calculation,
                           weighted category averaging
utils/grades.test.ts       Unit tests for grades.ts (Node's built-in test runner)
utils/semesters.ts         Semester names, credit-weighted GPA, form validation
utils/semesters.test.ts    Unit tests for semesters.ts
utils/plan.ts              Date and label helpers for the Plan tab, plus
                           syncStatus() for Settings' planner sync rows
utils/plan.test.ts         Unit tests for syncStatus()
utils/preferences.ts       Reads/validates account preferences; weekday order and
                           blank cells for the month grid
utils/preferences.test.ts  Unit tests for preferences.ts
utils/export.ts            toCsv() / toIcs() / buildExportRows() — pure builders
utils/export.test.ts       Unit tests for export.ts
utils/sync.ts              isSynced(), syncLabel() and deleteConfirmation() — synced vs
                           manual assignments
utils/sync.test.ts         Unit tests for sync.ts
utils/email.ts             isSiueEmail() and the SIUE-only message
utils/email.test.ts        Unit tests for email.ts
utils/moodle.ts            parseMoodleLink() (same rules as the SQL), term names and
                           connection status text
utils/moodle.test.ts       Unit tests for moodle.ts
utils/profile.ts           initials(), profileSummary(), graduation term helpers
utils/profile.test.ts      Unit tests for profile.ts
lib/notifications.ts       Due-date reminder scheduling via expo-notifications
                           (mobile only — no-ops on web, see gotcha #10)
lib/demo.ts                seedDemoData() — sample courses, assignments, plan
                           tasks, shifts and planner activity for "Try the
                           demo" (see "Demo mode" below)
lib/showWorkShifts.tsx     Per-device "Show work shifts" context provider —
                           changed in Settings, read by the Assignments calendar
lib/preferences.tsx        PreferencesProvider / usePreferences() — loads and
                           saves the user_metadata preferences
lib/saveFile.ts            saveTextFile() — download on web, share sheet on phones
lib/authIntent.ts          One-shot flag so Settings' "Create an account" (demo)
                           opens the auth screen in sign-up mode; same trick for
                           "Your account was deleted."

vercel.json                cleanUrls — see gotcha #17
supabase/functions/sync-moodle/  Edge Function (Deno) that fetches Moodle calendars:
                           index.ts (callers, fetch, save), feed.ts (parser and event
                           rules), terms.ts (semester matching, shared with the app)
supabase/config.toml       Records that sync-moodle does its own caller check
supabase/migrations/       Version-controlled schema — source of truth, see gotcha #8
```

---

## Critical gotchas (learned the hard way — don't regress these)

### 1. Never use `Alert.alert()` — it silently does nothing on web
`react-native-web` ships `Alert.alert()` as an empty no-op function. Any
confirm dialog or validation warning using it will fail silently in the
browser. **Always use `notify()` or `confirmDestructive()` from
`utils/alerts.ts`**, which fall back to `window.alert`/`window.confirm` on web.

### 2. Never parse dates with `new Date("YYYY-MM-DD")`
A date-only string is parsed as **UTC midnight**, which shifts back a day in
any timezone behind UTC (all of the US). This caused Home and Assignments to
disagree about whether something was due "today" or "tomorrow."
**Always use `parseLocalDate()` from `utils/dates.ts`.**

The opposite direction has the same trap: never turn a `Date` into a calendar
day with `toISOString().split('T')[0]`. `toISOString()` converts to UTC first,
so in a US evening it saves *tomorrow's* date. **Use `toLocalISODate()`.**
`toISOString()` is still fine for full timestamps, like the work shift queries.

### 3. Due dates are stored as `YYYY-MM-DD`, displayed as `MM-DD-YYYY`
Storage format must stay ISO so string sorting (`localeCompare`) and date math
work correctly. `DatePickerField.tsx` converts in both directions at the UI
edge. Don't "simplify" this by storing the display format.

### 4. Env vars must be prefixed `EXPO_PUBLIC_`, not `NEXT_PUBLIC_`
Expo only inlines `EXPO_PUBLIC_*` into the client bundle. `NEXT_PUBLIC_*` is a
Next.js convention and is silently ignored, producing a confusing
"supabaseUrl is required" crash at runtime. The two variables this app
actually needs are `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

### 5. Supabase auth storage must be guarded for server-side rendering
Expo Router pre-renders pages in Node, where `window` doesn't exist. But
AsyncStorage's web implementation calls `window.localStorage` unconditionally,
crashing the build. `lib/supabase.ts` wraps it in an `isServerRender` check —
don't remove that guard.

### 6. Web flex containers need `minHeight: 0` to scroll
A flex child won't shrink below its content size by default in browsers, which
silently disables internal scrolling. The Assignments checklist needs
`minHeight: 0` on both its wrapper and its FlatList.

### 7. `.env` is gitignored — Vercel needs env vars set separately
Because `.env` never reaches GitHub, Vercel can't read it. Supabase vars must
be added in the Vercel project's environment variable settings, then redeployed.

### 8. The database schema is version-controlled — keep it that way
`courses`/`assignments` were originally created by hand in the Supabase
dashboard with nothing checked into git, which let this file's schema block
silently drift from reality (discovered and fixed when migrating `storage.ts`
to Supabase — see `supabase/migrations/`). Every schema change from here on
must go through a new migration file (imperative style: hand-authored
`<timestamp>_description.sql` — there's no local Supabase instance or linked
CLI project). Apply it with the Supabase MCP's `apply_migration`, which
records it in the database's migration history (`list_migrations`). That
tool stamps its own version (the time it ran), so **after applying, rename
the file so its timestamp matches the recorded version** — otherwise the
repo and the database history disagree. (The two 2026-09-10 migrations
predate this and were run by hand in the SQL editor, so they don't appear in
the recorded history.) **Never make a schema change only in the dashboard**
— that's exactly how the drift happened the first time. The schema block below is a summary; the migrations
folder is the source of truth.

### 9. CI pins Node 24 — don't relax it back to a default version
`npm ci` in GitHub Actions failed while `npm install` worked fine locally,
because the CI runner's default Node 20 bundles npm 10, which can't read a
`package-lock.json` written by npm 11 (the version installed locally at the
time). `.github/workflows/CI.yml` pins `node-version: 24` for that reason —
keep the pin. Local npm is now 12.1.0 while CI's Node 24 still uses npm 11,
and a lock file written by npm 12.1.0 passed CI in Dec 2026 (PR #2), so that
mismatch is fine for now. If `npm ci` starts failing in CI after a local npm
upgrade, check this first.

### 10. Due-date reminders are local-only and mobile-only, on purpose
`lib/notifications.ts` schedules reminders via `expo-notifications`'
on-device scheduling — there's no push server or service worker involved.
It no-ops entirely on web (`Platform.OS === 'web'`): a true background push
on web would need standing up a push server, which is out of scope for a
personal project, and the Home tab's dashboard already surfaces due-soon
items when the page is open anyway. Don't "fix" the web no-op thinking it's
a bug. Each reminder uses a deterministic identifier
(`` `${assignmentId}-${days}d` ``) instead of a lookup table, so
`cancelAssignmentReminders()` can always cancel-by-id without first checking
what's scheduled — but this also means the app assumes it's the only thing
scheduling local notifications; a future feature that schedules its own
notifications must use different identifiers or it'll collide with these.

### 11. `app/+html.tsx` exists for iPhone safe areas — don't delete it
Without it, Expo's default HTML has no `viewport-fit=cover`, so on iPhone
`env(safe-area-inset-*)` reports 0 and the web tab bar was clipped by the home
indicator / Safari's bottom toolbar (native was fine). `+html.tsx` sets
`viewport-fit=cover` (react-native-safe-area-context then reports real insets,
so the tab bar and headers pad themselves — no manual padding needed), fills
the visible viewport with `100dvh`, and adds the "Add to Home Screen" meta
tags (`black-translucent` status bar, safe because headers pad by the top
inset). It only runs in Node during `expo export`, so it must never import
the Supabase client, the theme context, or anything touching `window`.

It must also render everything from `useServerDocumentContext()`
(`htmlAttributes`, `headNodes`, `bodyAttributes`, `bodyNodes`). Since SDK 58
that's how Expo passes in the app's `<script>` tags and styles; without them
the site never loads and stays stuck on the spinner.

### 12. Date picker: use `onValueChange` + `onDismiss`, never the picker's `onChange`
In `DatePickerField.tsx`, the native picker (`@react-native-community/datetimepicker`)
must use `onValueChange` for a picked date and `onDismiss` for cancel. The
picker's deprecated `onChange` also fires on cancel with the original value,
which set today's date on new assignments. (`DatePickerField`'s own `onChange`
prop — its callback to the parent form — is unrelated and fine.)

### 13. Expo SDK upgrades
- The App Store's Expo Go only runs the latest SDK, so upgrades are forced,
  not optional.
- Do them on a branch with a pull request, because `main` deploys to the
  live site.
- If `npx expo install --fix` fails with ERESOLVE, delete `node_modules` and
  `package-lock.json`, run `npm install`, then run `--fix` again. Never use
  `--force` or `--legacy-peer-deps`.
- On Windows, delete `node_modules` with Git Bash's `rm -rf`, because
  PowerShell's `Remove-Item` can fail on long paths.
- Run `npx expo export -p web`, then `npx expo serve`, and open the site in a
  browser. A passing export doesn't prove the page loads (see gotcha #11).
- Finish with `npx expo-doctor` and a test on a real phone.

### 14. A new screen fails `tsc` locally until the route types regenerate
Typed routes are on (`app.json` → `experiments.typedRoutes`), so
`router.push('/new-screen')` is checked against `.expo/types/router.d.ts`.
That file is generated and gitignored, and only `npx expo start` rewrites it
(`expo export` doesn't). After adding a screen, `npx tsc --noEmit` reports
`'"/new-screen"' is not assignable to parameter of type ...` until the dev
server has run once. Start it, wait for it to boot, then stop it. CI has no
copy of the file, so it never sees this error. Don't "fix" it with a cast.

### 15. Imports inside `utils/` that a test loads need the `.ts` extension
Node's test runner loads the files directly and can't guess extensions, so a
util that imports a *value* from another util must write `'./dates.ts'`, not
`'./dates'`. Type-only imports use `import type`, which is erased, so they
don't need it. Metro and `tsc` accept both forms.

### 16. `expo-sharing` stays out of `plugins` in `app.json`
`npx expo install expo-sharing` adds it there automatically. That plugin only
sets up *receiving* shares from other apps, which this app doesn't do.
`shareAsync()` (sending a file out) works without it.

### 17. `vercel.json`'s `cleanUrls` is what makes deep links work
The static export writes `auth/confirm.html`, and without `cleanUrls` Vercel
answers 404 for `/auth/confirm`, which breaks every email link. `npx expo serve`
handles this by itself, so it never shows the problem: check on a Vercel
preview. Dynamic routes (`/course/<id>`, `/semester/<id>`) still 404 on a
refresh, because they'd need a rewrite rule.

### 18. Public screens go last in the root `Stack`
`auth/confirm` and `privacy` sit outside both `Stack.Protected` guards. When a
guard flips (sign in or out), the app falls back to the first available screen,
so these must stay after `(tabs)` and `(auth)`.

---

## Current state

**Working:** courses and assignments CRUD, calendar view, sortable checklist,
priority dots, delete-from-edit-modal, clickable dashboard sections,
independently scrollable checklist, calendar day-list and assignment-detail
popups, dimmed completed assignments on the calendar, login/signup screens
gating the whole app (Supabase Auth, email + password, email confirmation
required on signup), a Settings screen (gear on every tab) holding appearance,
the work-shift toggle, about links and sign out, a Grades tab with per-course
weighted averages/letter grades and category management, and due-date
reminder notifications on mobile (5/3/1 days before, plus due-day morning).

**Data now lives in Supabase Postgres, scoped per user.** `storage.ts` reads
and writes `courses`/`assignments` through the logged-in user's session, and
Row Level Security policies (`auth.uid() = user_id`) enforce that scoping at
the database level, not just in the app. AsyncStorage now only holds the
Supabase auth session (via `lib/supabase.ts`), the theme choice
(`context/ThemeContext.tsx`), and the "Show work shifts" toggle
(`lib/showWorkShifts.tsx`) — it no longer holds any app data. Signing in as a
different user now correctly shows that user's own (empty, unless they've
added data) courses and assignments, not anyone else's.

**Sign-up and email.** Several parts are set in the Supabase dashboard, not in
this repo, so a new project needs them set up again.
- **SIUE only.** `hook_siue_only_signup` (a Before User Created hook) refuses
  new users whose email isn't exactly `@siue.edu`. **It does nothing until it's
  turned on in Authentication → Hooks.** Users with no email and no phone are
  demo visitors and are allowed. If the demo or sign-up breaks, turn the hook
  off there first.
- It only runs for NEW users. Older accounts with other emails must keep
  working, so never add this check to log in.
- Trigger `demo_users_siue_email_only` on `auth.users` applies the same rule when
  an anonymous user adds an email, because that skips the hook.
- `isSiueEmail()` in `utils/email.ts` mirrors the SQL `is_siue_email()`. Change both.
- **Email links use the token-hash flow.** SIUE's scanner opens every link,
  which would use up Supabase's default links. The templates (Authentication →
  Emails → Templates) link to
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (or
  `type=recovery`), and `verifyOtp()` runs only when the button is pressed.
  Never call it on load.
- The app sends two emails: confirm sign-up and reset password. Magic links are
  only sent from the dashboard. Nothing sends change-email.
- Links always open the website (Site URL in Authentication → URL
  Configuration), so phone users confirm there, then log in to the app.
- Emails are sent through custom SMTP from `college.organizer.app@gmail.com`,
  set up in the dashboard.
- Speed Insights URLs lose their query string in `app/_layout.tsx`, so tokens
  never reach analytics.

**Delete account.** `deleteMyAccount()` removes the avatar files through the
storage API (SQL can't), then calls the RPC `delete_my_account()`, which deletes
only the caller's `auth.users` row and refuses anonymous users. Every table
cascades from there. **A new table with user data must also use
`references auth.users(id) on delete cascade`.** The screen then cancels
reminders and signs out with `scope: 'local'`.

**Privacy page.** `app/privacy.tsx` says what is stored and who can see it.
Update it when the app starts storing or sharing anything new.

**Connected calendars.** Students can save their Moodle calendar link
(`app/connect-moodle.tsx`). See "Moodle sync" below for what reads it.
- **A link works like a password for reading someone's calendar. Never return
  it to the app, log it, or put it in an error message, a route or a test.**
  Tests use made-up links.
- Links live in `private.calendar_links`. The API doesn't expose the `private`
  schema and no API role (not even `service_role`) can use it. Never add it to
  "Exposed schemas" in the dashboard.
- The app only uses three RPCs, which refuse demo users: `set_moodle_link`,
  `disconnect_calendar` and `get_calendar_connections` (status only, no link).
- `parseMoodleLink()` in `utils/moodle.ts` mirrors the checks in
  `set_moodle_link`. Change both.
- The table uses enum types and a length limit instead of `CHECK` rules, because
  a failed `CHECK` or `NOT NULL` prints the whole row, link included, in the
  Postgres logs. Don't add `CHECK` rules to it.
- Each semester has its own Moodle site (`/fall-2026/`, `/spring-2027/`), so a
  link only covers one semester. A Moodle password change also breaks it.

**Moodle sync.** The Edge Function `sync-moodle` fetches each link and updates
assignments. The cron job `sync-moodle` runs it for everyone every 6 hours; "Sync
now" runs it for one user. It also runs after connecting or replacing a link, and
after starting a semester that matches the link.
- **Who can call it:** `verify_jwt` is off because the cron job has no user token,
  so the function checks every call: the `x-cron-secret` header, or a real user's
  token. The user id comes only from the token. Demo users are refused.
- **The cron secret** was generated by the migration and is only in Supabase Vault
  (`sync_moodle_cron_secret`). Never copy it anywhere.
- **Never log or return a raw error in the function.** Deno's fetch errors contain
  the whole link. Logs hold only counts and fixed words.
- `sync_claim_links` is the only way to read links and `sync_save_result` the only
  way to save a result. Only `service_role` can run them. A result is ignored if the
  link or the semester changed after it was read. Pass `link_updated_at` back as
  text: a JS `Date` loses the microseconds and nothing would ever match.
- **Limits:** Sync now every 2 minutes, or 10 seconds after a new link is saved.
- **Semester rule:** it only syncs when the link's term matches the current
  semester's name, so renaming a semester to a custom name stops it.
- **Event rules** (`feed.ts`): "X opens" and "X closes" become one item due at the
  close time. "Opens" alone, personal events and site-wide events are skipped.
  Items that ended over a day ago are never added.
- **After an item exists, the sync only changes its due date.** Everything else
  belongs to the user.
- **Vanished items** are deleted only if unfinished, unscored and due within 58 days,
  because the feed only covers the next 60. An empty feed deletes nothing.
- **Deleted items stay deleted:** the trigger `assignments_remember_dismissed` saves
  a Moodle item's id when its owner deletes it. Sync and planner deletes aren't saved.
- **Courses** match by code, or by a name starting with it. Otherwise one is created.
- **Two syncs:** the owner's outside planner uses the same `moodle:<UID>` ids but
  doesn't know about deleted items, so its Moodle part must be off for a connected account.
- **Test mode:** the cron secret plus `test_user_id` and `test_feed` uses a made-up feed.
  It needs a saved link whose token is 40 zeros, so it can't touch a real connection.
- **Deploy** with the Supabase MCP's `deploy_edge_function` (all three `.ts` files and
  `deno.json`, `verify_jwt: false`). Merging doesn't deploy it. `tsc` and ESLint skip
  `index.ts` because it runs on Deno. Check it from its folder with
  `npx deno check index.ts`; the empty `deno.json` keeps Deno off the app's tsconfig.

**Semesters.** Every course belongs to a semester and each user has at most
one current one (enforced by a partial unique index).
- `getCourses()`, `getAssignments()`, `getCategories()` and `getPlanTasks()`
  return ONLY the current semester's rows, so every tab follows it without
  knowing about semesters. Assignments and plan tasks with no course always
  count as current. For another semester, use `getSemesterData(id)`.
- `ensureCurrentSemester()` creates the current semester if there isn't one.
- Trigger `courses_set_semester`: a course inserted without `semester_id` (the
  planner's SQL, a future sync) joins that user's current semester.
- RPC `start_new_semester(p_name, p_start, p_end)` switches semesters in one
  transaction. Never do it as two separate updates.
- Past semesters: change scores with `updateAssignmentScore()` and
  `setOfficialGrade()`, not `updateAssignment()`, which schedules reminders.
- GPA uses `official_grade` when set, otherwise the calculated letter. Courses
  with neither are left out.

**Account preferences.** Saved in `user_metadata` with
`supabase.auth.updateUser({ data })`, so they follow the account between
devices without a table or migration. Demo users can save them too.
- `week_start`: `"sun"` (default) or `"mon"`. Only the Assignments month grid
  uses it. The Plan week board is always Mon–Fri.
- `default_cutoffs`: `{ a, b, c, d }`, default 90/80/70/60. Copied onto a course
  when it's created in the app, so existing courses never change. Courses the
  planner inserts by SQL get the column defaults instead.
- `demo_seeded` lives there too. `updateUser` merges top-level keys, so saving a
  preference doesn't touch it. Nested objects are replaced whole, so always
  send all four cutoffs.
- Users can edit their own metadata: always read it through `parseWeekStart()` /
  `parseCutoffs()`, and never use it for permissions.
- Each save fires `USER_UPDATED` with a new session object. Effects in
  `app/_layout.tsx` should depend on the user id, not `session`, or every
  preference tap would reschedule all reminders.
- Appearance and Show work shifts are per device on purpose (AsyncStorage).

**Export.** `utils/export.ts` builds the text, `lib/saveFile.ts` saves it.
- CSV starts with a BOM (Excel needs it for accents and emoji), and text cells
  starting with `= + - @` get an apostrophe so they can't run as formulas.
- `.ics` events use `<assignment id>@college-organizer` as a stable UID, so
  calendar apps can match a repeat import. With `due_at` it's the 30 minutes
  before the due time in UTC; without it, an all-day event.
- "All semesters" uses `getAllSemestersData()`, which pages through assignments
  because Supabase returns at most 1,000 rows per request by default.

**Planner sync status.** Settings shows the `planner_meta` sync times and warns
when classes are more than 26 hours old (`CLASSES_MAX_HOURS`) or shifts more
than 8 days old (`SHIFTS_MAX_HOURS`). No `planner_meta` row hides the section.

**Semester planner.** The Plan tab shows due items, plan tasks, work shifts
and recent changes. The app only READS planner data, apart from checking off
plan tasks (`setPlanTaskCompleted`). For real accounts, nothing in this repo
creates plan tasks, shifts, changes or sync times — they're written by a sync
that runs outside the repo. The one exception is `lib/demo.ts`, which seeds
sample planner data for demo accounts. Synced assignments (`source` other
than `'manual'`, see `utils/sync.ts`) have their title, due date and course
locked in the edit form. Demo accounts get sample planner data, so their Plan
tab isn't empty.

**Demo mode.** The login screen's "Try the demo" button calls
`supabase.auth.signInAnonymously()` — no account or email needed. Seeding is
done in `app/_layout.tsx`, *not* the button, so the tabs never mount on an
empty account: the layout derives `needsDemoSeed` (anonymous user without
`user_metadata.demo_seeded`), keeps showing the loading spinner while it's
true, and calls `seedDemoData()` (`lib/demo.ts`) once per user id. That
clears any partial rows (planner tables and semesters included), adds a small
past semester ("Fall 2026", 2 courses), then bulk-inserts 4 courses +
~12 assignments into the current semester with due dates relative to today, plus 14 plan tasks, 5 work
shifts, 2 activity-log entries and a `planner_meta` row, then sets
`demo_seeded: true` via `supabase.auth.updateUser()` — which fires `onAuthStateChange` with the
updated user and clears the spinner. If seeding fails the user is notified
and signed out. Never call Supabase inside the `onAuthStateChange` callback
itself. Anonymous users get the `authenticated` role, so the existing RLS
policies cover them with no schema change, but **anonymous sign-ins must be
enabled in the Supabase dashboard** (Authentication → Sign In / Providers).
Signed-out demo users are left behind in `auth.users`. The pg_cron job
`delete-old-demo-users` deletes anonymous users older than 7 days, every Sunday
at 09:00 UTC (3 AM Central in winter, 4 AM in summer). Its runs are listed in
`cron.job_run_details`.

---

## Database schema (Supabase — source of truth is `supabase/migrations/`)

```sql
create table semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,                         -- 1-40 characters
  start_date date,                            -- both dates optional; end >= start
  end_date date,
  is_current boolean not null default false,  -- at most one true per user (partial unique index)
  created_at timestamptz not null default now()
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  name varchar not null,
  professor varchar,
  color varchar(7),
  user_id uuid not null references auth.users(id) on delete cascade,
  grade_a_min numeric not null default 90,
  grade_b_min numeric not null default 80,
  grade_c_min numeric not null default 70,
  grade_d_min numeric not null default 60,
  code text,                                  -- e.g. 'CS 330'
  semester_id uuid references semesters(id) on delete no action,  -- filled by trigger if null
  credits numeric not null default 3,         -- > 0 and <= 12
  official_grade text                         -- A|B|C|D|F; overrides the calculated letter
);

create table assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete set null,
  title varchar not null,
  due_date date not null,
  priority varchar(6) not null default 'Medium',
  completed boolean not null default false,
  notes text,
  user_id uuid not null references auth.users(id) on delete cascade,
  points_earned numeric,
  points_possible numeric,
  category_id uuid references categories(id) on delete set null,
  source text not null default 'manual',      -- manual|moodle|blackboard|syllabus
  external_id text,                           -- feed id; unique per (user_id, external_id)
  due_at timestamptz,                         -- exact due time; due_date stays the app's date
  item_type text                              -- exam|project|quiz|hw|reading|post|lab|other
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  name varchar not null,
  weight numeric,
  user_id uuid not null references auth.users(id) on delete cascade
);

-- Semester Planner tables
create table plan_tasks (       -- day-by-day plan
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references courses(id) on delete set null,
  assignment_id uuid references assignments(id) on delete set null,
  plan_date date not null,
  title text not null,
  note text,
  sort_order int not null default 0,
  rolled_count int not null default 0,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table work_shifts (      -- synced work schedule; unique (user_id, external_id)
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  source text not null default 'sling'
);

create table planner_changes (  -- activity log
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  happened_at timestamptz not null default now(),
  kind text not null,           -- added|moved|removed|shift|info|syllabus
  message text not null
);

create table planner_meta (     -- one row per user
  user_id uuid primary key references auth.users(id) on delete cascade,
  coursework_synced_at timestamptz,
  sling_synced_at timestamptz,
  plan_made_at timestamptz
);

-- Profile
create table profiles (         -- one row per user, created on first save
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  school text,
  major text,
  graduation_term text,         -- e.g. 'Spring 2027'
  avatar_path text,             -- '<user_id>/avatar-<timestamp>.jpg' in the avatars bucket
  updated_at timestamptz default now()
);

-- Calendar links. In the `private` schema: the API can't reach it.
create table private.calendar_links (   -- one row per user per provider
  user_id uuid not null references auth.users(id) on delete cascade,
  provider private.calendar_provider not null,  -- moodle|blackboard
  url text not null,            -- SECRET: never return or log it
  term text,                    -- e.g. 'fall-2026'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),  -- when the link was last set
  last_synced_at timestamptz,
  last_status private.sync_status not null default 'never',  -- never|ok|error
  last_error varchar(200),
  last_item_count int,
  last_course_count int,
  last_attempt_at timestamptz,  -- when a sync last started, for the time limits
  primary key (user_id, provider)
);

create table private.dismissed_synced_items (  -- Moodle items their owner deleted
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, external_id)
);

-- Storage bucket 'avatars': PRIVATE, 2 MB limit, image/jpeg|png|webp.
-- Policies on storage.objects: only when (storage.foldername(name))[1] = auth.uid()::text.
```

`assignments.course_id on delete set null` is deliberate: deleting a course
must NOT delete its assignments (the app's own confirmation dialog promises
this). `categories.course_id on delete cascade` is the opposite on purpose —
a category has no meaning without its course.

`courses.semester_id on delete no action` blocks deleting a semester that
still has courses. It isn't `restrict` because that could also block deleting
a user, which cascades to both tables.

RLS is enabled on all nine `public` tables, with `select`/`insert`/`update`/`delete`
policies scoping every row to `auth.uid() = user_id`. `private.calendar_links`
and `private.dismissed_synced_items` have RLS on with no policies on purpose, so the
advisor's notices about them are expected.

`profiles` and the `avatars` bucket differ on purpose:
- **Demo (anonymous) users can read but never write.** Every profiles
  insert/update policy and every avatars insert/update/delete policy also
  requires `coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false`.
  The app also hides Profile from demo visitors, but the database is what
  enforces it.
- **No delete policy on `profiles`.** The row goes away with the user via `on delete cascade`.
- **The bucket is private.** Photos are shown through `getAvatarUrl()`, a
  signed URL that lasts 1 hour. Never make the bucket public.
- **Each upload is a new file** (`avatar-<timestamp>.jpg`), so no cache can
  show the old photo. `uploadAvatar()` uploads, then saves `avatar_path`,
  then deletes the previous file (best-effort).
- **Photos are cropped in code.** `uploadAvatar()` crops to a centered square
  before resizing to 512x512 JPEG, because the web image picker has no crop
  step (`allowsEditing` is native-only).

---

## What's next

- Blackboard links
- A standalone mobile build (EAS) so the app runs without the dev server
