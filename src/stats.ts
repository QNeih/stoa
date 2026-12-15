import type { Config, LogEntry } from "./types";
import { daysBetween, localDate, parseLocalDate, startOfWeek } from "./time";

// --- time per bucket ---

/** A bucket size of the time chart: a day, week, month or year. */
export type Range = "day" | "week" | "month" | "year";
export const RANGES: Range[] = ["day", "week", "month", "year"];

export interface Bucket {
  /** First day of the bucket: the day itself, a Monday, the 1st of a month, or January 1st. */
  start: string;
  /** Time per goal id (archived goals included), or per sub-goal id from `viewBuckets(..., "subGoal")`; ids without time are left out. */
  byGoal: Record<string, number>;
  totalMs: number;
}

/** The local day of the earliest session, or null without sessions. */
function firstDay(entries: LogEntry[]): string | null {
  let first: string | null = null;
  for (const s of entries) {
    const day = localDate(new Date(s.start));
    if (!first || day < first) first = day;
  }
  return first;
}

/** What the range buttons pick: a time window ending now (a day, week, month or year), or all time. */
export type View = Range | "max";
export const VIEWS: View[] = [...RANGES, "max"];

/** The step of a view's buckets: hours for a day, days for a week or month, months for a year. */
export type Unit = "hour" | Range;

/** The bucket size that shows all time from `first` to `today` in a readable number of buckets. */
export function maxSize(first: string, today: string): Range {
  const days = daysBetween(first, today);
  return days <= 31 ? "day" : days <= 26 * 7 ? "week" : days <= 3 * 366 ? "month" : "year";
}

/** The start of the `unit` that holds `d`, local time. */
function floorTo(d: Date, unit: Unit): Date {
  if (unit === "hour") return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours());
  if (unit === "day") return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (unit === "week") return startOfWeek(d);
  return unit === "month" ? new Date(d.getFullYear(), d.getMonth(), 1) : new Date(d.getFullYear(), 0, 1);
}

/** `d` moved by `n` units, local time. */
function step(d: Date, unit: Unit, n: number): Date {
  const out = new Date(d);
  if (unit === "hour") out.setHours(out.getHours() + n);
  else if (unit === "day") out.setDate(out.getDate() + n);
  else if (unit === "week") out.setDate(out.getDate() + 7 * n);
  else if (unit === "month") out.setMonth(out.getMonth() + n);
  else out.setFullYear(out.getFullYear() + n);
  return out;
}

/** A bucket's `start`: YYYY-MM-DD, or YYYY-MM-DDTHH:00 for an hour. */
const bucketKey = (d: Date, unit: Unit) => (unit === "hour" ? `${localDate(d)}T${String(d.getHours()).padStart(2, "0")}:00` : localDate(d));

/** The first bucket and the step of a view: the window ends with the bucket that holds `now`. */
function viewWindow(view: View, first: string | null, now: Date): { unit: Unit; from: Date } | null {
  if (!first) return null;
  if (view === "day") return { unit: "hour", from: step(floorTo(now, "hour"), "hour", -23) };
  if (view === "week") return { unit: "day", from: step(floorTo(now, "day"), "day", -6) };
  if (view === "month") return { unit: "day", from: step(floorTo(now, "day"), "day", -29) };
  if (view === "year") return { unit: "month", from: step(floorTo(now, "month"), "month", -11) };
  const unit = maxSize(first, localDate(now));
  return { unit, from: floorTo(parseLocalDate(first), unit) };
}

/**
 * The buckets of a view and their step, like a stock chart's range: Day is the last 24 hours by hour,
 * Week the last 7 days and Month the last 30 days by day, Year the last 12 months by month, all ending
 * with the current hour, day or month; Max is all time since the first session at the size `maxSize`
 * picks. Time is cut at bucket edges and at `now`; a session counts for the goal its sub-goal belongs
 * to now, or with `by` "subGoal" for its sub-goal (keyed by sub-goal id in `byGoal`). Empty without sessions.
 */
export function viewBuckets(config: Config, entries: LogEntry[], view: View, now: Date, by: "goal" | "subGoal" = "goal"): { size: Unit; buckets: Bucket[] } {
  const w = viewWindow(view, firstDay(entries), now);
  if (!w) return { size: view === "day" ? "hour" : view === "year" ? "month" : "day", buckets: [] };
  const edges: Date[] = [];
  for (let b = w.from; b <= now; b = step(b, w.unit, 1)) edges.push(b);
  const ends = edges.map((b, i) => Math.min((edges[i + 1] ?? step(b, w.unit, 1)).getTime(), now.getTime()));
  const buckets: Bucket[] = edges.map((b) => ({ start: bucketKey(b, w.unit), byGoal: {}, totalMs: 0 }));
  const goalOf = new Map(config.subGoals.map((h) => [h.id, by === "subGoal" ? h.id : h.goal]));
  const from = w.from.getTime();
  for (const s of entries) {
    const goal = goalOf.get(s.subGoal);
    if (!goal) continue;
    const start = Math.max(new Date(s.start).getTime(), from);
    const end = Math.min(new Date(s.end).getTime(), now.getTime());
    if (end <= start) continue;
    edges.forEach((b, i) => {
      const ms = Math.min(end, ends[i]) - Math.max(start, b.getTime());
      if (ms <= 0) return;
      buckets[i].byGoal[goal] = (buckets[i].byGoal[goal] ?? 0) + ms;
      buckets[i].totalMs += ms;
    });
  }
  return { size: w.unit, buckets };
}


/** Time on goal `goal`'s sub-goals in the week of `now` (from Monday 00:00 local) up to `now`. */
export function weekMs(config: Config, entries: LogEntry[], goal: string, now: Date): number {
  const subGoals = new Set(config.subGoals.filter((h) => h.goal === goal).map((h) => h.id));
  const from = startOfWeek(now).getTime();
  let ms = 0;
  for (const s of entries) {
    if (!subGoals.has(s.subGoal)) continue;
    const span = Math.min(new Date(s.end).getTime(), now.getTime()) - Math.max(new Date(s.start).getTime(), from);
    if (span > 0) ms += span;
  }
  return ms;
}

/** All-time time per goal id, or per sub-goal id with `by` "subGoal", up to `now`. */
export function allTimeBy(config: Config, entries: LogEntry[], now: Date, by: "goal" | "subGoal" = "goal"): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of viewBuckets(config, entries, "max", now, by).buckets) {
    for (const [id, ms] of Object.entries(b.byGoal)) out[id] = (out[id] ?? 0) + ms;
  }
  return out;
}

/** Something that happened on a day, for the goals-reached chart: a milestone reached or a step finished, for series `id`. */
export interface GoalEvent {
  day: string;
  id: string;
}

/**
 * The buckets of a view over dated events instead of sessions: each bucket's `byGoal` holds the number of
 * events per id and `totalMs` their total (a count here). The view machinery is the one of `viewBuckets`;
 * an event counts at the start of its day, and none after `now` or before the window count. Empty without events.
 */
export function eventBuckets(events: GoalEvent[], view: View, now: Date): { size: Unit; buckets: Bucket[] } {
  const first = events.reduce<string | null>((d, e) => (!d || e.day < d ? e.day : d), null);
  const w = viewWindow(view, first, now);
  if (!w) return { size: view === "day" ? "hour" : view === "year" ? "month" : "day", buckets: [] };
  const edges: Date[] = [];
  for (let b = w.from; b <= now; b = step(b, w.unit, 1)) edges.push(b);
  const buckets: Bucket[] = edges.map((b) => ({ start: bucketKey(b, w.unit), byGoal: {}, totalMs: 0 }));
  for (const e of events) {
    const at = parseLocalDate(e.day).getTime();
    if (at > now.getTime() || at < w.from.getTime()) continue;
    let i = edges.length - 1;
    while (i > 0 && edges[i].getTime() > at) i--;
    buckets[i].byGoal[e.id] = (buckets[i].byGoal[e.id] ?? 0) + 1;
    buckets[i].totalMs += 1;
  }
  return { size: w.unit, buckets };
}
