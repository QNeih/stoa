// Results of sub-goals: automatic results derived from session time, when a routine is due, the time
// behind a check, and the done list. Everything here is derived on read, so edits to sessions show at once.
import { daysBetween, parseLocalDate, splitByDay } from "./time";
import type { SubGoal, LogEntry, Result, ResultCheck } from "./types";

/** Session time per local day on one sub-goal, split at local midnight. */
export function msByDay(entries: LogEntry[], subGoal: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of entries) {
    if (s.subGoal !== subGoal) continue;
    for (const p of splitByDay(new Date(s.start), new Date(s.end))) out.set(p.day, (out.get(p.day) ?? 0) + p.ms);
  }
  return out;
}

/** Days, oldest first, on which an automatic result is done: at least `min_minutes` of sessions on its sub-goal. */
export function autoDoneDays(result: Result, entries: LogEntry[]): string[] {
  if (result.type !== "auto") return [];
  return [...msByDay(entries, result.subGoal)]
    .filter(([, ms]) => ms > 0 && ms >= result.min_minutes * 60_000)
    .map(([day]) => day)
    .sort();
}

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

/**
 * Results still open on `today`: a manual result until it has a standing check (of any day), an
 * automatic result until it reached its minimum today, a routine while it is due (`routineDue`).
 */
export function openResults(results: Result[], checks: ResultCheck[], entries: LogEntry[], today: string): Result[] {
  return results.filter((r) =>
    r.type === "manual"
      ? !standingChecks(checks, r.id).length
      : r.type === "routine"
        ? routineDue(r, checks, today)
        : !autoDoneDays(r, entries).includes(today),
  );
}

/** One done result on one day. */
export type DoneResult =
  | { type: "manual" | "routine"; result: string; day: string; check: ResultCheck }
  | { type: "auto"; result: string; day: string; /** Session time on the sub-goal that day. */ ms: number };

/**
 * Every done result: standing checks of manual results and routines plus the derived days of automatic results.
 * Sorted by day, then in the order of `results`, then by check time. Checks of unknown or automatic results are left out.
 */
export function doneResults(results: Result[], checks: ResultCheck[], entries: LogEntry[]): DoneResult[] {
  const order = new Map(results.map((r, i) => [r.id, i]));
  const out: DoneResult[] = [];
  for (const c of checks) {
    const r = results.find((x) => x.id === c.result);
    if (r && r.type !== "auto" && !c.removed_at) out.push({ type: r.type, result: r.id, day: c.day, check: c });
  }
  for (const r of results) {
    if (r.type !== "auto") continue;
    const byDay = msByDay(entries, r.subGoal);
    for (const day of autoDoneDays(r, entries)) out.push({ type: "auto", result: r.id, day, ms: byDay.get(day)! });
  }
  const checkedAt = (d: DoneResult) => (d.type === "auto" ? "" : d.check.checked_at);
  return out.sort(
    (a, b) => a.day.localeCompare(b.day) || order.get(a.result)! - order.get(b.result)! || checkedAt(a).localeCompare(checkedAt(b)),
  );
}

/** Session time on the days an automatic result was done, and how many days that was. */
export function autoResultTotals(result: Result, entries: LogEntry[]): { ms: number; days: number } {
  const byDay = msByDay(entries, result.subGoal);
  const days = autoDoneDays(result, entries);
  return { ms: days.reduce((n, d) => n + byDay.get(d)!, 0), days: days.length };
}
