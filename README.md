# Stoa

See where your long-term goals stand and keep your routines up, from your phone: offline first, with your data in a Google Sheet in your own Drive.

**[Open the app](https://qneih.github.io/stoa/)** · [![Test and deploy](https://github.com/QNeih/stoa/actions/workflows/pages.yml/badge.svg)](https://github.com/QNeih/stoa/actions/workflows/pages.yml)

- **What:** an installable web app (PWA) with a Goals tab (milestones reached per area and goal, a stock-style chart, a step diagram per goal; an area also lists its routines with checks in range and streak, and a routine-only area charts its routine checks) and a Routines tab (one-tap check-off with streak, on-time share and rhythm).
- **How:** live state stays in IndexedDB, so a check never waits for the network. A roll-up syncs changed days to the user's own sheet; there is no backend. Areas, goals, milestones and steps are written into the sheet by an agent from the user's notes; the app only draws them.
- **Stack:** React 19, TypeScript, Vite, IndexedDB, a service worker, Google Identity Services with the Drive and Sheets APIs.
- **Tests:** Vitest files cover the pure logic, sync against a fake Sheets API, and the screens in jsdom. Every push runs them before it deploys.

## Use

The tabs at the bottom are Goals (a rising chart), Routines (a loop) and Settings (a gear), each an icon over its name; the app opens on Goals. The top bar shows the sync state as a cloud icon (a tick when synced, arrows while syncing, a count of changes waiting, a cross for a sync issue); signed out, it offers Sign in, which opens Settings. An old link such as `#/today`, `#/log` or `#/results` opens Goals.

- **Routines**: every active routine (a `results` row of type routine, its area in `goal`), due ones first, coloured by area. One tap on the checkbox checks it, another undoes today's check.
  Each card shows the streak (on-time checks in a row, a check being on time when it came at most N days after the one before, the first ever counting; 0 once overdue), the on-time share over the last 90 days
  (days on which it was not overdue) with an arrow against the 90 days before, the real rhythm against the aim ("every 10 d, aim 7") and a sparkline of the latest intervals.
  The pen opens name, every N days and area, and Archive; "Add routine" makes a new one. Edits and new routines are written to the `results` tab on sync.
- **Goal diagram** (`#/goals/<area id>/<goal id>`): one goal's steps, read-only. A Next card in the accent colour on top, a small line under it, "Next date: <step>, in 6 days", naming the nearest dated step with a countdown, then the path of steps grouped by milestone (name, planned date, and the forecast when it runs later). Each node shows only a label of up to three words, its state (Done, Now, Repeat, Next, Decision, Fog) and a counter; a repeat step shows a filling bar (its linked key result's standing checks, else its own items). A tap opens a bottom sheet: a repeat step's items with date and outcome (an icon: hourglass for Waiting, cross for Rejected, check for Success, which also covers Interview, Accepted and Offer; an unknown outcome shows as text), a decision's question, trigger and branches, a fog step's known branches, a done step's detail and date, the Next card's detail. The path takes the area's colour.
- **Goals**: where your goals stand, zoomed in three levels. The top level (`#/goals`) has one row and line per area; the total, at heading size beside the label, is the number of milestones reached, a whole count. The range buttons under the chart Day, Week, Month, Year and Max are always there and equally wide, and work like a stock chart's: Day shows the last 24 hours by hour, Week the last 7 days and Month the last 30 days by day, Year the last 12 months by month, Max all time at a bucket size that fits. The chart shows bars side by side, stacked bars or lines (running totals that climb), picked with the icons in a column at its right. The top level's rows show all-time milestones reached with a small muted "/<all milestones>" behind the count, whatever the range (nothing after the count for an area without milestones; the chart and a tapped bar still show the range), and for an area with routines "<n> routine checks" in the range. Each level keeps its own range; range and chart type are kept on the phone. Below, a row per area styled as its chip: tap it to open the area, or the eye at its end to show or hide its line (one always stays). Tap Area or Total to sort. An area (`#/goals/<area id>`) has the same layout over its active goals, counting milestones reached, each goal drawn in a shade of the area colour (the top goal in the colour itself); the top bar names the area and has no back link, and a colour dot (tap it to pick one of 16 colours) sits beside the total; under the chart its Routines section lists each active routine of the area with its checks in the range and its streak (a tap opens the Routines tab), and an area with no listed goals charts its routine checks instead, labelled "Routine checks", with the streak in each row and no Routines section (the phone's back gesture goes up one level, the Goals tab to the top), and each row shows all-time milestones reached with a small muted "/<all milestones>" behind it, whatever the range (nothing for a goal without milestones) and the goal's nearest dated step with its countdown. A tap on a goal opens its diagram, whose chart above the path (range buttons and chart type icons, no list row or eye for its single series) counts the goal's finished steps (each item of a repeat step counts as one) with a ring on the line where a milestone was reached. Parked and archived goals sit below the list (archived ones can be restored). Areas and goals come from the daily check-in, not the app.
- **Settings** (the third tab): Sign in with Google (or the signed-in email and Sign out), Sync now, and Export (one JSON file as a backup).

## Data

Live state stays on the phone; a check never waits for the network or sign-in.
A roll-up writes changed days to a spreadsheet named "Stoa" in the user's own Google Drive.
It runs when the app opens, after a change to an area, a goal or a routine, after a routine is checked or unchecked, and from Sync now.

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

Time tracking is retired: opening an older sheet deletes its `logs`, `plans` and `counters` tabs and clears the columns `weekly_cap_h` (`goals`), `min_minutes` (`results`) and `minutes_since_last` (`result_checks`). A sheet's other tabs stay.

- `goals` (shown as areas): id, name, rank, archived, color (one of sixteen palette keys; empty picks one of the first eight from the id).
  `sub_goals` (shown as goals): id, goal (its area), name, archived, created (local date),
  rank (order within the area; empty means 0), status (`active` or `parked`; empty means active).
  The app reads them and writes back only an area's colour and archiving and a goal's archiving, by id onto the sheet's current rows and only when changed on the phone; rows the sheet gained, renamed or lost are never rewritten. An empty sheet takes the phone's config.
- `results`: id, sub_goal, name, type (`manual` or `routine`), archived,
  every_days (routine: empty means 1, daily; key result: a rolling window, empty means all checks count),
  target (a whole number; a manual result with one is a key result, counted by its standing checks), due (YYYY-MM-DD deadline; empty means none), goal (the area of a routine).
  Only routines and key results are read; a manual result without a target is left in the sheet and not shown. Key results are created by the daily check-in.
  For a routine the app writes back the name, archived flag, every_days and goal it changed on the phone, by id onto the sheet's current row; key results are never written. A routine made on the phone is added as a row once; one removed in the sheet stays removed.
- `milestones`: id, sub_goal, name, planned (date, frozen), forecast (date), done (date, empty while open), gate (the question at its end),
  result (optional key result id whose target meets it: the milestone counts as reached on the day that key result's checks first reach its target, unless `done` is set).
  `steps`: id, sub_goal, milestone (optional), order, kind (`done`, `current`, `repeat`, `next`, `decision`, `fog`), label (up to 3 words), detail, done (date),
  target (repeat), result (optional key result id whose standing checks give a repeat step's count), branches (one per line), date (optional planned date).
  `step_items`: id, step, day, label, outcome (items of a repeat step without a key result; for a step linked to a key result, a row whose id is a check's uid gives that check its outcome).
  Written by Claude from brain dumps; the app reads them and never writes these tabs.
- `result_checks`: id, result, day, checked_at, note, removed_at. Written by the app when a
  routine is checked; unchecking fills `removed_at` and keeps the row. Rows also come from
  outside the app (the daily Jobs task appends key-result checks). Every roll-up first takes the sheet's rows into the
  phone by id (a row without an id gets one made from its result and day), then replaces the rows of each changed day
  with the phone's copy, so no row written elsewhere is lost. On a changed day the phone's copy of a row wins.

A phone without result checks restores them from `result_checks` on sign-in; a phone that has some writes all its days.
On the phone, IndexedDB version 5 drops the stores of the old sessions, the day's plan and the running timer.

## Develop

```sh
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests for time, event buckets, results, palette, routine stats, the goal model and roll-up (fake Sheets API), plus Goals, goal diagram, Routines and app shell screen checks
npm run build     # typecheck and build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker on)
npm run icons     # redraw the PNG icons in public/
```

## Deploy

Every push to `main` runs the tests, builds, and deploys to GitHub Pages (`.github/workflows/pages.yml`).
`dist/` is a static site with relative paths, so any static host works. Installing to the home screen needs HTTPS.
The service worker caches the build. A new deploy is looked for at each app start and each return to the foreground; once it is installed, a "New version ready" bar offers Reload.
