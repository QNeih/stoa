# Using Stoa with your own second brain

Stoa is a phone app that shows where your long-term goals stand and keeps your routines up.
Your data lives in a Google Sheet in your own Drive. Claude Code, run from your vault, writes your areas, goals, milestones and steps into the sheet. The app only draws them.

How the pieces fit:

- **Stoa (phone):** the Goals and Routines tabs. It writes routines and their checks to the sheet.
- **Google Sheet "Stoa":** Stoa creates it on first sign-in. You own it, and Stoa can only see this one file.
- **Claude Code in your vault:** the check-in. It creates your areas, goals, milestones and steps, and key results.

Setup takes about 20 minutes.

---

## 1. Before you start

Send me the Gmail address you'll sign in with. The app is still in Google's test mode, so I have to add you as a tester first. Wait until I confirm before you do step 2.

## 2. Install the app

1. On your phone, open **https://qneih.github.io/stoa/** in Chrome (on iPhone: Safari).
2. Add it to your home screen. In Chrome: menu ⋮ → *Install app* or *Add to home screen*. In Safari: Share → *Add to Home Screen*.
3. Open it from the home screen. Tap the cloud (top right) → **Sign in with Google** and pick the Gmail you sent me.
4. Google shows a warning that the app isn't verified. Tap *Continue*. Stoa asks only for access to files it creates itself.
5. A spreadsheet called **Stoa** now sits in your Google Drive, with the tabs `goals`, `sub_goals`, `results`, `result_checks`, `milestones`, `steps` and `step_items`. Leave the tab names and header rows as they are.
6. Open the sheet on a computer and copy its **id** from the URL: the part between `/d/` and `/edit`.

The app starts empty. Your areas and goals come from the first check-in (step 5).

## 3. Connect Claude to Google Sheets

1. On claude.ai: **Settings → Connectors** → turn on **Google Sheets**, and sign in with the same Google account.
2. Check it in Claude Code: start a session in your vault and ask *"Read the header row of the goals tab in sheet `<your sheet id>`."* You should see `id, name, rank, archived, color`.

## 4. Add Stoa to your vault

Create two files in your vault.

### 4a. `wiki/Stoa.md`

```markdown
---
type: tool
sources:
  - resource: https://qneih.github.io/stoa/
updated: YYYY-MM-DD
---

# Stoa

Phone app that shows where my goals stand and keeps my routines up. Data lives in my Google Sheet "Stoa".

**Sheet id:** `<your sheet id>`

## Model
- **Area** (a `goals` row) → **goal** (a `sub_goals` row) → **milestones** and **steps**.
- A **routine** is a result of type `routine` in an area: checked by hand, due again every N days.
- A **key result** is a manual result with a `target`: a count of checks, optionally by a `due` date.
- Areas, goals, milestones, steps and key results are written only in the check-in. The app adds, renames, re-times and archives routines, recolours areas and archives goals.

## Tabs (header row first; values are plain text)
- `goals`: id, name, rank, archived, color. id is a lowercase slug (`career`). archived is TRUE/FALSE. color is one of rose, lime, amber, mint, lavender, peach, sky, sage, and each area has its own.
- `sub_goals`: id, goal (an area id), name, archived, created (YYYY-MM-DD), rank (order in the area), status (`active` or `parked`).
- `results`: id, sub_goal, name, type (`routine` or `manual`), archived, every_days, target, due (YYYY-MM-DD), goal (a routine's area).
- `milestones`: id, sub_goal, name, planned, forecast, done (dates; done is empty while open), gate, result (a key result id).
- `steps`: id, sub_goal, milestone, order, kind (`done`, `current`, `repeat`, `next`, `decision`, `fog`), label (3 words at most), detail, done, target, result, branches (one per line), date.
- `step_items`: id, step, day, label, outcome.
- `result_checks`: written by the app (and by daily tasks for key results). Claude never edits it.
```

### 4b. `wiki/Goals.md`

```markdown
---
type: concept
updated: YYYY-MM-DD
---

# Goals

**Last review:** YYYY-MM-DD

## 1. <Area name>
Goals: <a>, <b>. Routines: <x>.

### Progress
- YYYY-MM-DD: <what moved>
```

Leave it as a stub. The first check-in fills it with you.

### 4c. Add the check-in routine to your vault's `CLAUDE.md`

Paste this section into your `CLAUDE.md`:

```markdown
## Check-in

I say "check-in" (or a scheduled prompt asks). The data format and the sheet id are in `wiki/Stoa.md`.

0. **First run** (the `goals` tab has no rows): interview me, one question at a time, about my 3–6 areas in priority order, the goals in each, their milestones and steps, and any routines and key results worth tracking. Write them to `goals`, `sub_goals`, `milestones`, `steps` and `results`, and fill `wiki/Goals.md` to match.
1. `git pull --rebase` (if the vault is a git repo). Read `wiki/Goals.md` and, through the Google Sheets connector, the `goals`, `sub_goals`, `milestones`, `steps`, `step_items`, `results` and `result_checks` tabs.
2. Ask what moved since the last check-in, one question at a time. Keep every message under 10 lines.
3. Write to the sheet, values as plain text (RAW) so Sheets does not turn dates into date cells. Never edit `result_checks`. Mark finished steps and milestones with their date (`done`), move the `current` and `next` kinds along, add new steps and items, and move a milestone's `forecast` when it runs late. Labels are at most 3 words.
4. Add a dated line under each goal's Progress in `wiki/Goals.md`. Log it in `wiki/log.md` and commit: `goals: check-in YYYY-MM-DD`.
```

## 5. Run your first check-in

1. Open Claude Code in your vault and type **check-in**.
2. Claude interviews you about your goals and writes them to the sheet.
3. In Stoa: cloud → **Sync now**. Your goals appear under **Goals**.

## 6. Daily use

- **Goals tab:** one card per goal with its current step and its next date, or a red flag when it runs late. Tap a goal for its steps.
- **Routines tab:** tap the checkbox when you did a routine. Add routines with **Add routine**.
- **Check-in:** type `check-in` in your vault when something moved.

## Good to know

- **Offline first:** a check never waits for the network. The app syncs when you open it, after each change, and from **Sync now**.
- **A cross on the cloud:** Google's token lasts an hour. Tap the cloud, then **Sign in again**; nothing gets lost.
- **New phone:** sign in with the same account. Stoa finds your sheet and restores your checks.
- **Backup:** cloud → **Export** saves one JSON file.
- **Privacy:** the sheet is yours. I can't see it, and Stoa's access covers only that file.
- **Don't** rename tabs or header cells.

Questions or bugs: message me.
