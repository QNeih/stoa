# Stoa

See where your long-term goals stand and keep your routines up, from your phone: offline first, with your data in a Google Sheet in your own Drive.

**[Open the app](https://qneih.github.io/stoa/)** · [![Test and deploy](https://github.com/QNeih/stoa/actions/workflows/pages.yml/badge.svg)](https://github.com/QNeih/stoa/actions/workflows/pages.yml)

- **What:** an installable web app (PWA) with a Goals tab (milestones reached against the plan, a card per active goal with its Now step and its countdown or delay, and a step path per goal), a Routines tab (one-tap check-off with streak, on-time share and rhythm) and a Builds tab (which of your GitHub repos wait on you, read live from GitHub).
- **How:** live state stays in IndexedDB, so a check never waits for the network. A roll-up syncs changed days to the user's own sheet; there is no backend. Areas, goals, milestones and steps are written into the sheet by an agent from the user's notes; the app only draws them.
- **Stack:** React 19, TypeScript, Vite, IndexedDB, a service worker, Google Identity Services with the Drive and Sheets APIs, the GitHub REST API.
- **Tests:** Vitest files cover the pure logic, sync against a fake Sheets API, and the screens in jsdom. Every push runs them before it deploys.

## Use

The tabs at the bottom are Goals (a rising chart), Routines (a loop) and Builds (a hammer), each an icon over its name, the active one in white; the app opens on Goals. The top bar shows the sync state as a cloud icon (a tick when synced, arrows while syncing, a count of changes waiting, a cross for a sync issue, struck through when signed out); a tap on it opens Settings. An old link such as `#/today`, `#/log`, `#/results` or an area's `#/goals/<area id>` opens Goals.

- **Goals**: on top, a chart of milestones reached (a solid line that steps up as each is done) against your plan (a dashed line from the milestones' planned dates), with a dotted line for today and the gap named above it: "On plan", "1 ahead of plan" or "2 behind plan" in red. Below it, one card per active goal, ordered by area rank, then goal rank, with gaps between them. A card has a dot and a left border in the goal's colour (a shade of its area colour by rank), the goal's name, its Now step (the next step that can be done; a repeat step adds its count, "Applications 12/24"; when every open step waits for someone, the first of them behind an hourglass, "Signed letter · Waits for Frank"), and on the right the countdown to its nearest unfinished dated step ("11 d" over that step's label). When a milestone that is not done has a forecast after its plan, the card shows the delay in red instead ("1 wk late"). A goal with no step left but fog shows "No next step yet". Parked and archived goals, and areas without an active goal, are not shown; areas with only routines live in Routines. Areas and goals come from the daily check-in, not the app.
- **Goal** (`#/goals/<goal id>`): one goal's steps, read-only, in the area's colour. The path groups the steps by milestone; a milestone heading shows its planned date, and "31 Jan → 7 Feb" in red when the forecast is later. Inside a milestone the done steps stand first, oldest done date first (one without a date before the others); the other steps follow in the sheet's `order`. Every step is a card of the same height with a label of up to three words, beside a dot on the milestone's line. The icon in the dot is its state: a check for Done, an arrow for Next, a loop for Repeat, a fork for Decision, none for Open and Fog (a dashed card); on a step that waits for someone, whatever its kind, an hourglass. A second line shows the countdown ("in 11 days"), a done step's date, or a repeat step's count with a filling bar (its linked key result's standing checks, else its own items). A waiting step keeps its place and says "Waits for Frank" on that line, between the count and the countdown. An open step with a date has a small calendar page at the right and, from 30 days before the date, a bar along the bottom edge that shrinks to empty on the day; once the date has passed only the calendar page stays. An open step an assistant can prepare has a small hand at the right, one with a prepared result a document, one that waits for an answer a question mark. The line between two dots is in the full colour after a done step, else dimmed. The Now step is the first step in path order that is neither done, fog nor waiting, else the first that is neither done nor fog (the card shows the same one); it gets a ring around its card and its dot in the area colour, and the screen opens scrolled so it sits just under the top bar with the step above it peeking. A tap opens a bottom sheet with a grab handle; under the title of a waiting step it says "Waits for Frank, since 30 Dec" (without "since" when no date is given). Then come "Open result" (or the assistant's question and "Answer") when there is one, then a button per https link in the step's text (named by its label, or "Open page · example.com" for a bare address; one button per address), then the text without the addresses: a repeat step's items with date and outcome (an icon: hourglass for Waiting, cross for Rejected, check for Success, which also covers Interview, Accepted and Offer; an unknown outcome shows as text), a decision's question, trigger and branches, a fog step's known branches, a done step's detail and date. Swipe it down, tap outside it, scroll the page outside it (the page moves in the same swipe) or use the phone's back gesture to close it; every bottom sheet closes this way, scrolls up and down only and breaks long words.
- **Routines**: every active routine (a `results` row of type routine, its area in `goal`), in two clusters: Open (due now) and Done (checked within its interval, dimmed). Inside each, a divider per area (its colour dot and name, in area rank order; routines without an area last). Checking a routine moves it to Done. Cards carry the area colour, not its name; the checkbox takes the area colour. One tap on the checkbox checks it, another undoes that day's checks.
  The calendar button in the top bar ("Today") opens a month view to pick a past day; it then reads like "Wed 23.12." and stands out. The list shows the routines as they stood on that day, and a tick or untick counts for that day, to correct what was forgotten. The numbers on the cards always stay as of today. The day returns to today when you change the tab, come back to the app or reload.
  Every card has the same slots, whatever the text: a long name is cut off with "…", a value without data shows "–". The stats row is icons with numbers: a flame for the streak (on-time checks in a row, a check being on time when it came at most N days after the one before, the first ever counting; 0 once overdue),
  a clock for the on-time share over the last 90 days (days on which it was not overdue) with an arrow against the 90 days before, a loop for the real rhythm against the aim ("10 / 7 d"), and a sparkline of the latest intervals.
  The pen opens name, every N days and area, and Archive; "Add routine" makes a new one. Edits and new routines are written to the `results` tab on sync.
- **Builds** (`#/builds`): which repos wait on you, read live from GitHub with your token. One card per repo, named without the owner: the deploy state (a red cross when the latest run of any active workflow on the default branch failed, else a check, nothing without runs), then chips for the non-zero counts only, each an icon and its number, left to right as the work flows: a lamp for ideas (open issues), a document for ready specs (open issues labelled `ready-for-agent`), a screen for ready specs that only the PC can build (also labelled `pc-only`; the nightly build skips them), a pull request for PRs to verify (open, not drafts; outlined). A tap on a chip opens a list inside the card with the titles of its five newest issues or pull requests, and a tap on a row opens that one on GitHub in a new tab; above five, a last row "All 12 on GitHub" opens the filtered list. Only one list is open at a time, a second tap on its chip closes it, and moving a card closes it. The lists work offline. A tap on the deploy icon opens its run on GitHub. A repo with nothing waiting and no failed deploy says "All caught up" in place of the chips, so a repo without a card is outside the flow or one your token can't see. A repo is in the flow when `machines/cloud/nightly-build.json` in your `claude-config` repo lists it, the same list the nightly build works from. Archived repos are skipped; cards sort by failed deploy, then to verify, specs, PC specs and ideas, the caught-up ones last, until you drag one by the grip at its left: from then on your own order stays, on this phone, and a new repo joins at the end. The tab refreshes each time it opens and keeps the last result on the phone for offline use; "as of <day>" appears only when that result is more than two days old. Without a token it shows one line, "Add a GitHub token in Settings".
- **Settings** (`#/settings`, from the cloud icon): Sign in with Google (or the signed-in email and Sign out), Sync now, Export (one JSON file as a backup), area colours (a row per area; tap it to pick one of 16 colours), parked goals, archived areas and goals with Restore, and the GitHub token.

### GitHub token

Builds needs a fine-grained personal access token with read-only access: on GitHub, Settings → Developer settings → Fine-grained tokens, pick the repositories and `claude-config`, and grant read access to Metadata, Contents, Issues, Pull requests and Actions (Contents is for the project list). Paste it in Settings → GitHub token. It is stored in IndexedDB on this phone only: never written to the sheet, never in Export. Remove deletes it and the last Builds result.

## Data

Live state stays on the phone; a check never waits for the network or sign-in.
A roll-up writes changed days to a spreadsheet named "Stoa" in the user's own Google Drive.
It runs when the app opens, after a change to an area, a goal or a routine, after a routine is checked or unchecked, and from Sync now.

### Sign-in

Settings (the cloud icon) → Sign in with Google opens Google's popup (Google Identity Services). Stoa asks only for `drive.file`:
it sees the files it created and nothing else in the Drive. Each user gets their own sheet, owned by them.
The access token lasts about an hour and is held in memory only, never stored. A later sync renews it without
asking when the browser allows; otherwise the cloud icon shows a cross, and Sign in again in Settings renews it with one tap.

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
  `steps`: id, sub_goal, milestone (optional), order, kind (`done`, `current`, `repeat`, `next`, `decision`, `fog`), label (up to 3 words), detail (free text; an https link in it, bare or as `[label](https://…)`, shows as a button), done (date),
  target (repeat), result (optional key result id whose standing checks give a repeat step's count), branches (one per line), date (optional planned date),
  agent (whether an assistant can prepare the step: `can take`, `working`, `prepared`, `stuck`, `rated`, `mine`; empty when not), agent_note (link to the result, or the question with its link),
  waiting_for (the name of whoever an open step waits for; empty when nobody, ignored once the step is done), waiting_since (YYYY-MM-DD; empty or no date leaves out "since").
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
npm test          # unit tests for time, results, palette, routine stats, the goal model, the plan chart, Builds against a fake GitHub API and roll-up (fake Sheets API), plus Goals, goal, Routines, Builds and app shell screen checks
npm run build     # typecheck and build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker on)
npm run icons     # redraw the PNG icons in public/
```

## Deploy

Every pull request runs the tests and the build, without a deploy (`.github/workflows/test.yml`).
Every push to `main` runs the tests, builds, and deploys to GitHub Pages (`.github/workflows/pages.yml`).
`dist/` is a static site with relative paths, so any static host works. Installing to the home screen needs HTTPS.
The service worker caches the build. A new deploy is looked for at each app start and each return to the foreground; once it is installed, a "New version ready" bar offers Reload.
