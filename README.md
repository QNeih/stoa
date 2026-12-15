# Stoa

Track the time you spend on your goals from your phone: offline first, with your data in a Google Sheet in your own Drive.

**[Open the app](https://qneih.github.io/stoa/)** · [![Test and deploy](https://github.com/QNeih/stoa/actions/workflows/pages.yml/badge.svg)](https://github.com/QNeih/stoa/actions/workflows/pages.yml)

<img src="docs/demo.gif" alt="Stoa: start a timer on a sub-goal, then see time per goal" width="300">

- **What:** an installable web app (PWA) with a timer per sub-goal, a stock-chart style view of time per goal, results and key results, and a session log that reads one-line input such as "45m gym yesterday".
- **How:** live state stays in IndexedDB, so the timer and the log never wait for the network. A roll-up syncs changed days to the user's own sheet; there is no backend. A daily agent check-in writes the day's list of sub-goals into the same sheet.
- **Made for a second brain:** goals, the day's list and every session live in plain sheet tabs, so an agent that keeps your notes can plan your day into Stoa and read back where your time went.
- **Stack:** React 19, TypeScript, Vite, IndexedDB, a service worker, Google Identity Services with the Drive and Sheets APIs.
- **Tests:** 18 Vitest files cover the pure logic, sync against a fake Sheets API, and the screens in jsdom. Every push runs them before it deploys.

## Use

The tabs at the bottom are Goals (a rising chart), Routines (a loop), Results (a checkbox), Tracker (a stopwatch) and Log (a clipboard), each an icon over its name; the app opens on the Tracker. The top bar shows the sync state as a cloud icon (a tick when synced, arrows while syncing, a count of changes waiting, a cross for a sync issue) and the Settings gear.

- **Routines**: every active routine (a `results` row of type routine, its area in `goal`), due ones first, coloured by area. One tap on the checkbox checks it, another undoes today's check.
  Each card shows the streak (checks in a row that came at most N days after the one before; 0 once overdue), the on-time share over the last 90 days
  (days on which it was not overdue) with an arrow against the 90 days before, the real rhythm against the aim ("every 10 d, aim 7") and a sparkline of the latest intervals.
  The pen opens name, every N days and area, and Archive; "Add routine" makes a new one. Edits and new routines are written to the `results` tab on sync.
- **Tracker**: today's list of sub-goals from the Stoa sheet as cards in row order, each with its goal colour, under the time spent today.
  Until the check-in writes a list for today, the latest earlier list carries over ("From yesterday's list"), without archived
  sub-goals and without sub-goals whose results are all met (every result manual and checked, or a key result without a window
  at its target; a routine counts again, so its sub-goal stays, and so does a sub-goal without results). Moving a card or adding one makes the carried list today's.
  Drag a card's handle to reorder. Play starts a timer; one timer at a time, so starting another ends the running one as a session.
  Pause ends the session; a note can be added later in Log. The running card stands out and counts today's time on its sub-goal.
  Each card's right corner shows its time today and when its sub-goal last started ("Last: 13:00", "Last: yesterday", "Last: Mon");
  the running card shows "Started 09:15" instead: tap it to change the start (forgot to start? up to 31 days back) or discard the timer.
  The timer survives closing the app; after 4 hours a reopened app asks "still going?", where an earlier end can be set.
  "+ Add", pinned above the tabs, puts another sub-goal on today's list and starts it.
- **Goal diagram** (`#/goals/<area id>/<goal id>`): one goal's steps, read-only. A Next card in the accent colour on top, a small line under it naming the nearest dated step with a countdown ("in 6 days"), then the path of steps grouped by milestone (name, planned date, and the forecast when it runs later). Each node shows only a label of up to three words, its state (Done, Now, Repeat, Next, Decision, Fog) and a counter; a repeat step shows a filling bar (its linked key result's standing checks, else its own items). A tap opens a bottom sheet: a repeat step's items with date and outcome, a decision's question, trigger and branches, a fog step's known branches, a done step's detail and date, the Next card's detail. The path takes the area's colour.
- **Goals**: time on your goals. The all-time total sits large at the top, in hours with two decimals. The range buttons under the chart Day, Week, Month, Year and Max are always there and equally wide, and work like a stock chart's: Day shows the last 24 hours by hour, Week the last 7 days and Month the last 30 days by day, Year the last 12 months by month, Max all time at a bar size that fits (days up to a month, weeks up to half a year, months up to three years, then years). The chart shows bars side by side, stacked bars or lines, picked with the icons in a column at its right. Each chart (this one, each goal's) keeps its own range; range and chart type are kept on the phone. Below, a list with a row per goal, styled as the goal's chip: tap a row to open the goal, or the eye at its end to show or hide it in the chart (one always stays; the axis follows the goals shown). The list follows the chart type, in hours with two decimals: side-by-side bars show each goal's total for every bar in view or only a tapped bar (tap it again for all); stacked bars add its share of the time shown; lines plot each goal's all-time total and the list shows the total up to the latest or a tapped point and its growth since the start of the range. Tap Goal or Total to sort, again to flip the order. A goal's page has the same layout over its sub-goals; the goal's name and a colour dot (tap it to pick one of 16 colours) sit above its total, under the same Goals top bar; tap a sub-goal to rename or archive it. The Goals tab leads back. Archived goals and sub-goals are hidden, still counted, and restorable. Goals and sub-goals come from the daily check-in, not the app.
- **Results**: the only place where results are checked and unchecked, key results first, then open results, then a collapsed "Done this week" row; each card names its goal and sub-goal, in goal and sub-goal order; archived ones are hidden.
  Key results come first, under "Key results": each shows its count against its target and its deadline, e.g. "4 / 24 · by 31 Jan"
  ("in 30 days" when only the last 30 days count). Its checkbox adds one, with an optional note, and its checks are unchecked
  in the done list like a manual result's. A goal with a weekly cap shows "Time this week" as "3.25 / 5 h" (Monday to now,
  the running timer included), with "Over cap" once it is passed.
  Then open results: a manual result has a checkbox, and checking it offers an optional note (Skip note checks it in one tap).
  A manual result is checked once: it then stays done and does not reopen on a later day. Unchecking its check reopens it.
  A routine (e.g. supplements daily, water the plants every 7 days) shows while it is due, with "Daily" or "Every N days";
  one tap on its checkbox checks it, no note. It is due again N days after its last check, so a late tick moves the next due day.
  Below, the done list shows each day a result was done
  for 7 days after that day (older entries drop out of the list; the sheet keeps them): manual and routine checks with their note can be unchecked,
  and "Add another" (manual and key results) records a further check of the same result with its own note (for example "Job applied" three times).
  Entries of the same result and note share one card; the newest shows, "N more" expands the rest.
- **Log**: fix sessions. The past week shows by day; scrolling down loads a week more at a time. Each session is one line (sub-goal, time, duration) with its goal colour at the left, and a muted second line for "Ends next day", task and note; a session without a sub-goal says "No sub-goal"; day headings stay in view with the day total. The pen button beside quick add opens the full form.
  Tap a session to edit it (note included); a long press or "…" opens Edit and Delete. Delete acts at once, with Undo.
  Quick input at the top reads one line, e.g. "45m gym yesterday", "1h30 job search 14:00", "gym 9:00-10:15 friday" or
  "gym 45 min on 2026-11-20": a duration or start-end times, a sub-goal (any part of its name), and a date (today by
  default; yesterday, a weekday name or an ISO date). It shows the result before saving and says what is missing or wrong.
  A duration alone ends now for today and at 12:00 for other days; Change opens it in the full form.
  A session that overlaps saved ones asks first: keep both, trim (the earlier one ends where the later starts), or replace.
- **Settings** (the gear at the top): Sign in with Google (or the signed-in email and Sign out), Sync now, and Export (one JSON file as a backup).

## Data

Live state stays on the phone; logging and the timer never wait for the network or sign-in.
A roll-up writes changed days to a spreadsheet named "Stoa" in the user's own Google Drive.
It runs when the app opens, after a session ends, after a change to goals, sub-goals or today's list, after a result is checked or unchecked, and from Sync now.

### Sign-in

Settings → Sign in with Google opens Google's popup (Google Identity Services). Stoa asks only for `drive.file`:
it sees the files it created and nothing else in the Drive. Each user gets their own sheet, owned by them.
The access token lasts about an hour and is held in memory only, never stored. A later sync renews it without
asking when the browser allows; otherwise the sync badge shows "Sign in again" and one tap renews it.

The OAuth client id in `src/googleAuth.ts` is public by design; there is no client secret.
It belongs to a Google Cloud project with the Drive and Sheets APIs enabled and these JavaScript origins:
`https://qneih.github.io`, `http://localhost:5173` and `http://localhost:4173`.

### Sheet layout

On first sign-in Stoa creates the sheet with a Drive app property (`stoa=sheet`), so a new phone finds it again.
Every tab starts with a header row; rows are read and written by header name, in the sheet's own column order.
A column the app does not know keeps its cells when the app rewrites a tab. Values are written raw, so times stay text.

A newer app version adds its new columns to the end of an existing tab's header row; old rows stay as they are.
Sub-goals were once called habits: opening an older sheet renames its `habits` tab to `sub_goals` and every `habit` header cell to `sub_goal`, keeping the rows.

- `goals`: id, name, rank, archived, color (one of sixteen palette keys; empty picks one of the first eight from the id),
  weekly_cap_h (hours a week the goal may take; empty means no cap; set in the sheet, never by the app).
  `sub_goals`: id, goal, name, archived, created (local date; empty means older than any session),
  rank (order within the area; empty means 0), status (`active` or `parked`; empty means active).
  The app reads them, and writes them back after a change on the phone. An empty sheet takes the phone's config.
- `results`: id, sub_goal, name, type (`manual` or `routine`), min_minutes (retired), archived,
  every_days (routine: empty means 1, daily; key result: a rolling window, empty means all checks count),
  target (a whole number; a manual result with one is a key result, counted by its standing checks), due (YYYY-MM-DD deadline; empty means none).
  Created by the daily check-in, never by the app; the app only renames and archives them, merged by id.
  Automatic results (type `auto`, done on days with at least min_minutes of sessions) are retired: such rows stay
  in the sheet but are not read, since the Goals tab already shows session time. A routine is due when it has no standing check from the last
  every_days days (counted from its latest check's day).
  `results` also has `goal` (the area of a routine, a `goals` id); for a routine the app writes back its name, archived flag, every_days and goal.
- `milestones`: id, sub_goal, name, planned (date, frozen), forecast (date), done (date, empty while open), gate (the question at its end),
  result (optional key result id whose target meets it).
  `steps`: id, sub_goal, milestone (optional), order, kind (`done`, `current`, `repeat`, `next`, `decision`, `fog`), label (up to 3 words), detail, done (date),
  target (repeat), result (optional key result id whose standing checks give a repeat step's count), branches (one per line), date (optional planned date).
  `step_items`: id, step, day, label, outcome (items of a repeat step without a key result).
  Written by Claude from brain dumps; the app reads them and never writes these tabs.
- `result_checks`: id, result, day, checked_at, note, minutes_since_last, removed_at. Written by the app when a
  manual result, key result or routine is checked; unchecking fills `removed_at` and keeps the row. Rows also come from
  outside the app (the daily Jobs task appends key-result checks). Every roll-up first takes the sheet's rows into the
  phone by id (a row without an id gets one made from its result and day), then replaces the rows of each changed day
  with the phone's copy, like `logs`, so no row written elsewhere is lost. On a changed day the phone's copy of a row wins. `minutes_since_last` is the sub-goal time since the previous check of any of its results
  (or since the sub-goal was created, for its first check).
- `plans`: date, sub_goal, task (one row per sub-goal on the day's list; row order is the card order). Written by
  the daily check-in, which only picks the sub-goals; Stoa plans no minutes or time budget. The app may reorder a
  day's rows and add a sub-goal; it then rewrites that day's rows. Older sheets may still hold a `minutes`
  column on `plans` (cleared when the app rewrites the tab) and a `plan_days` tab (ignored).
- `logs`: id, day, type, sub_goal, task, start, end, note, counter, delta. Written by the app: a roll-up replaces
  the session rows of each changed day with the phone's copy. `id` is made on the phone; `day` is the local
  start date. Sessions are stored unsplit; the stats split them at local midnight.
- Counters are retired: the `counters` tab and the `counter` and `delta` columns stay for old rows, which the
  app neither reads nor removes.

A phone with no sessions restores them from `logs` on sign-in, and result checks always come in from
`result_checks` (see above); a phone that had sessions writes all its days.

## Develop

```sh
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests for time, stats, results, Tracker cards, palette, routine stats, log helpers, quick input, overlaps and roll-up (fake Sheets API), plus Tracker, Goals, Routines, Results and Log screen checks
npm run build     # typecheck and build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker on)
npm run icons     # redraw the PNG icons in public/
npm run demo-gif  # record docs/demo.gif in the installed Chrome with demo data (DEMO_FRAMES=1 also writes sample frames to docs/frames/)
```

## Deploy

Every push to `main` runs the tests, builds, and deploys to GitHub Pages (`.github/workflows/pages.yml`).
`dist/` is a static site with relative paths, so any static host works. Installing to the home screen needs HTTPS.
The service worker caches the build. A new deploy is looked for at each app start and each return to the foreground; once it is installed, a "New version ready" bar offers Reload.
