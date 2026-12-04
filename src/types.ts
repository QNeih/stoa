// Data contract shared with the Stoa sheet (see TABS in sheets.ts) and the check-in routine.
// A goal has sub-goals (`SubGoal`, the `sub_goals` tab); a session is a timed block on a sub-goal;
// a result is something a sub-goal should bring, checked by hand or derived from time.
import type { PaletteKey } from "./palette";

export interface Goal {
  id: string;
  name: string;
  rank: number;
  archived: boolean;
  /** Key into the palette; "" until one is picked (goalColor then picks one from the id). */
  color: PaletteKey | "";
}

/** A sub-goal of a goal. Sessions and results belong to sub-goals. */
export interface SubGoal {
  id: string;
  goal: string;
  name: string;
  archived: boolean;
  /** Local date (YYYY-MM-DD) the sub-goal was created; "" means older than any session. */
  created: string;
}

/**
 * A result of a sub-goal. The daily check-in creates results; the app only renames and archives them.
 * A manual result is checked by hand (`result_checks`) and stays done once checked; an automatic one
 * is done on every day with at least `min_minutes` of sessions on its sub-goal, derived on read and
 * never stored; a routine is checked by hand like a manual one, but is due again `every_days` days
 * after its last check.
 */
export interface Result {
  id: string;
  subGoal: string;
  name: string;
  type: "manual" | "auto" | "routine";
  /** Minutes a day needs for an automatic result; 30 when the sheet leaves it empty. */
  min_minutes: number;
  /** Days from a routine's last check until it is due again (1 = daily); 1 when the sheet leaves it empty. */
  every_days: number;
  archived: boolean;
}

export interface Config {
  goals: Goal[];
  /** Sub-goals. */
  subGoals: SubGoal[];
  results: Result[];
}

export interface PlanItem {
  /** The sub-goal. */
  subGoal: string;
  task: string;
}

export interface Plan {
  date: string;
  items: PlanItem[];
}

/** Times are ISO 8601 strings with the local offset, e.g. 2026-11-22T21:00:00+01:00. */
export interface SessionEntry {
  type: "session";
  /** The sub-goal. */
  subGoal: string;
  task: string;
  start: string;
  end: string;
  note: string;
}

/** The only kind of log entry; old counter rows in the sheet are left alone and not read. */
export type LogEntry = SessionEntry;

/**
 * A log entry as kept on the phone: `id` is the phone's storage key, `uid` the entry's row id
 * in the sheet's `logs` tab, `day` the local start date it is filed under.
 */
export type StoredEntry = LogEntry & { id?: number; uid: string; day: string };

/**
 * A manual result or routine checked as done on `day`. Unchecking sets `removed_at` and keeps the check.
 * `uid` is the row id in the `result_checks` tab.
 */
export interface ResultCheck {
  uid: string;
  result: string;
  day: string;
  checked_at: string;
  note: string;
  /** Minutes tracked on the result's sub-goal since the previous check of any of its results (or since the sub-goal began). */
  minutes_since_last: number;
  /** When the check was undone; "" while it stands. */
  removed_at: string;
}

/** A result check as kept on the phone; `id` is the phone's storage key. */
export type StoredCheck = ResultCheck & { id?: number };

export interface RunningTimer {
  subGoal: string;
  task: string;
  start: string;
  /** When the user last answered "still going?"; phone-only. */
  checked?: string;
}
