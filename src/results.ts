// Results of sub-goals: when a routine is due, the time behind a check, and the done list.
// Everything here is derived on read, so edits to sessions show at once.
import { daysBetween, parseLocalDate } from "./time";
import type { SubGoal, LogEntry, Result, ResultCheck } from "./types";

/**
 * Whole minutes of sessions on a sub-goal from `since` until `until`. Without `since` it counts from
 * the start of the sub-goal's `created` day, or all its sessions when it has no date.
 */
export function minutesSince(entries: LogEntry[], subGoal: SubGoal, since: string | null, until: Date): number {
  const from = since ? new Date(since).getTime() : subGoal.created ? parseLocalDate(subGoal.created).getTime() : -Infinity;
  const to = until.getTime();
  let ms = 0;
  for (const s of entries) {
    if (s.subGoal !== subGoal.id) continue;
    const start = Math.max(new Date(s.start).getTime(), from);
    const end = Math.min(new Date(s.end).getTime(), to);
    if (end > start) ms += end - start;
  }
  return Math.floor(ms / 60_000);
}

/** The latest standing check of a result made before `before`, or null when there is none. */
export function lastCheck(checks: ResultCheck[], result: string, before: Date): ResultCheck | null {
  let last: ResultCheck | null = null;
  for (const c of checks) {
    if (c.result !== result || c.removed_at) continue;
    const at = new Date(c.checked_at).getTime();
    if (!(at < before.getTime())) continue;
    if (!last || at > new Date(last.checked_at).getTime()) last = c;
  }
  return last;
}

/** The latest standing check made before `before` of any result on sub-goal `subGoal`, or null when there is none. */
export function lastSubGoalCheck(checks: ResultCheck[], results: Result[], subGoal: string, before: Date): ResultCheck | null {
  let last: ResultCheck | null = null;
  for (const r of results) {
    if (r.subGoal !== subGoal) continue;
    const c = lastCheck(checks, r.id, before);
    if (c && (!last || new Date(c.checked_at) > new Date(last.checked_at))) last = c;
  }
  return last;
}

/**
 * `minutes_since_last` for a check made at `at` of a result on `subGoal`: sub-goal time since the last
 * standing check of any of its results, or since the sub-goal began for the first.
 */
export function minutesSinceLastCheck(results: Result[], subGoal: SubGoal, checks: ResultCheck[], entries: LogEntry[], at: Date): number {
  return minutesSince(entries, subGoal, lastSubGoalCheck(checks, results, subGoal.id, at)?.checked_at ?? null, at);
}

/** The standing checks of a manual result or routine (not undone), in the order given. */
export function standingChecks<C extends ResultCheck>(checks: C[], result: string): C[] {
  return checks.filter((c) => c.result === result && !c.removed_at);
}

/** The standing check with row id `uid`, if any (the one an uncheck removes). */
export function standingCheckByUid<C extends ResultCheck>(checks: C[], uid: string): C | null {
  return checks.find((c) => c.uid === uid && !c.removed_at) ?? null;
}

/** How many days after its day a done entry stays in the done list. */
export const DONE_DAYS = 7;

/** Whether a done entry on `day` is still listed on `today`. */
export function inDoneWindow(day: string, today: string): boolean {
  return daysBetween(day, today) <= DONE_DAYS;
}

/**
 * Whether a routine is due on `today`: it has no standing check yet, or its latest one is at least
 * `every_days` days old. The interval counts from the last check, so a late tick moves the next due day.
 */
export function routineDue(result: Result, checks: ResultCheck[], today: string): boolean {
  const last = standingChecks(checks, result.id).reduce<string | null>((d, c) => (!d || c.day > d ? c.day : d), null);
  return !last || daysBetween(last, today) >= result.every_days;
}

/** Whether a result is a key result: a manual result with a target count. */
export const isKeyResult = (r: Result): boolean => r.type === "manual" && r.target != null;

/**
 * A key result's count on `today`: its standing checks, only those of the last `every_days` days
 * (today included) when it has a rolling window.
 */
export function keyResultCount(result: Result, checks: ResultCheck[], today: string): number {
  return standingChecks(checks, result.id).filter((c) => !result.every_days || daysBetween(c.day, today) < result.every_days).length;
}

/** Whether a key result is met for good: no rolling window, and its count has reached the target. */
export function keyResultMet(result: Result, checks: ResultCheck[]): boolean {
  return isKeyResult(result) && !result.every_days && standingChecks(checks, result.id).length >= result.target!;
}

/**
 * Results still open on `today`: a manual result until it has a standing check (of any day), a
 * routine while it is due (`routineDue`). Key results are never in this list; they show their count.
 */
export function openResults(results: Result[], checks: ResultCheck[], today: string): Result[] {
  return results.filter((r) =>
    isKeyResult(r) ? false : r.type === "routine" ? routineDue(r, checks, today) : !standingChecks(checks, r.id).length,
  );
}

/** One done result on one day: a standing check of a manual result or routine. */
export type DoneResult = { type: "manual" | "routine"; result: string; day: string; check: ResultCheck };

/**
 * Every done result: the standing checks of manual results and routines, sorted by day, then in the
 * order of `results`, then by check time. Checks of unknown results are left out.
 */
export function doneResults(results: Result[], checks: ResultCheck[]): DoneResult[] {
  const order = new Map(results.map((r, i) => [r.id, i]));
  const out: DoneResult[] = [];
  for (const c of checks) {
    const r = results.find((x) => x.id === c.result);
    if (r && !c.removed_at) out.push({ type: r.type, result: r.id, day: c.day, check: c });
  }
  return out.sort(
    (a, b) =>
      a.day.localeCompare(b.day) || order.get(a.result)! - order.get(b.result)! || a.check.checked_at.localeCompare(b.check.checked_at),
  );
}
