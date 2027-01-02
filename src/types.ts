// Data contract shared with the Stoa sheet (see TABS in sheets.ts) and the check-in routine.
// An area (`Goal`, the `goals` tab) has goals (`SubGoal`, the `sub_goals` tab) with milestones and steps;
// a result is a routine or a key result, checked by hand.
import type { PaletteKey } from "./palette";

export interface Goal {
  id: string;
  name: string;
  rank: number;
  archived: boolean;
  /** Key into the palette; "" until one is picked (goalColor then picks one from the id). */
  color: PaletteKey | "";
}

/** A goal within an area; milestones and steps belong to it. */
export interface SubGoal {
  id: string;
  goal: string;
  name: string;
  archived: boolean;
  /** Local date (YYYY-MM-DD) the goal was created; "" when unknown. */
  created: string;
  /** Order within its area, ascending; 0 when the sheet leaves it empty. */
  rank: number;
  /** `parked` goals stay out of the main list; empty in the sheet reads as active. */
  status: "active" | "parked";
}

/**
 * A routine or a key result. The daily check-in creates key results; the app adds routines and renames,
 * re-times and archives them. A routine is checked by hand and is due again `every_days` days after its
 * last check. A manual result with a `target` is a key result: a count of its standing checks towards the
 * target, checked by hand as often as it happens, by `due` if it has a deadline.
 */
export interface Result {
  id: string;
  subGoal: string;
  /** The area (a `goals` row) a routine belongs to; "" for a result that is not a routine or has none. */
  goal: string;
  name: string;
  type: "manual" | "routine";
  /**
   * Days from a routine's last check until it is due again (1 = daily); 1 when the sheet leaves it empty.
   * For a key result, the rolling window its checks count in (30 = the last 30 days); 0 when empty: all count.
   */
  every_days: number;
  archived: boolean;
  /** The count that meets a key result; null for a result that is not a key result. */
  target: number | null;
  /** A key result's deadline (YYYY-MM-DD); "" without one. */
  due: string;
}

export interface Config {
  goals: Goal[];
  /** Goals. */
  subGoals: SubGoal[];
  results: Result[];
  /** Phases of a goal (sub-goal); written by Claude into the sheet, read-only in the app. */
  milestones: Milestone[];
  /** The steps of goals' diagrams; read-only in the app. */
  steps: Step[];
  /** The dated items of repeat steps not tied to a key result; read-only in the app. */
  stepItems: StepItem[];
}

/** A phase of a goal. `planned` is frozen, `forecast` moves; a milestone is reached once `done` has a date. */
export interface Milestone {
  id: string;
  subGoal: string;
  name: string;
  planned: string;
  forecast: string;
  /** Date (YYYY-MM-DD) it was reached; "" while open. */
  done: string;
  /** The question at the milestone's end; "" without one. */
  gate: string;
  /** Id of a key result whose target meets the milestone; "" without one. */
  result: string;
}

export const STEP_KINDS = ["done", "current", "repeat", "next", "decision", "fog"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

/** One node on a goal's path. */
export interface Step {
  id: string;
  subGoal: string;
  /** The milestone it belongs to; "" without one. */
  milestone: string;
  order: number;
  kind: StepKind;
  /** At most three words. */
  label: string;
  detail: string;
  /** Date (YYYY-MM-DD) it was finished; "" while open. */
  done: string;
  /** Repeat steps: the count that fills the bar; null otherwise. */
  target: number | null;
  /** Repeat steps: id of the key result whose standing checks give the count; "" without one. */
  result: string;
  /** Decision and fog steps: one branch per entry. */
  branches: string[];
  /** Planned date (YYYY-MM-DD) of the step, shown as a countdown while in the future; "" without one. */
  date: string;
  /** Whether an assistant can prepare the step: `can take`, `working`, `prepared`, `stuck`, `rated`, `mine`; "" when it can't. */
  agent: string;
  /** Link to the prepared result, or the assistant's question with the link to answer it. */
  agentNote: string;
  /** The name of whoever an open step waits for; "" when it waits for nobody. */
  waitingFor: string;
  /** Date (YYYY-MM-DD) the wait began; "" when unknown. */
  waitingSince: string;
}

/** An item of a repeat step (an application with its outcome). */
export interface StepItem {
  id: string;
  step: string;
  day: string;
  label: string;
  outcome: string;
}

/**
 * A routine or key result checked as done on `day`. Unchecking sets `removed_at` and keeps the check.
 * `uid` is the row id in the `result_checks` tab.
 */
export interface ResultCheck {
  uid: string;
  result: string;
  day: string;
  checked_at: string;
  note: string;
  /** When the check was undone; "" while it stands. */
  removed_at: string;
}

/** A result check as kept on the phone; `id` is the phone's storage key. */
export type StoredCheck = ResultCheck & { id?: number };
