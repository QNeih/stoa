import type { Config, LogEntry, SessionEntry } from "./types";
import { daysBetween, localDate, parseLocalDate, splitByDay, startOfWeek } from "./time";

// --- goal stats ---

export interface SubGoalStats {
  subGoal: string;
  weekMs: number;
  lastWeekMs: number;
  allTimeMs: number;
}

export interface GoalStats {
  goal: string;
  /** Monday 00:00 until now. */
  weekMs: number;
  /** All of last week: last Monday 00:00 until this Monday 00:00. */
  lastWeekMs: number;
  allTimeMs: number;
  /** No time on the goal today or in the 6 days before. */
  neglected: boolean;
  /** Days since time was last spent on the goal; 0 = today, null = never. */
  lastSpentDaysAgo: number | null;
  /** The goal's sub-goals that are active or have time, most time this week first. */
  subGoals: SubGoalStats[];
}

/** Time of a session inside [from, to). */
const overlapMs = (s: SessionEntry, from: number, to: number) =>
  Math.max(0, Math.min(new Date(s.end).getTime(), to) - Math.max(new Date(s.start).getTime(), from));

/** `d` moved by whole calendar days, keeping its local time (DST-safe). */
function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

/**
 * Time per active goal and its sub-goals: this week, all of last week, and all time, plus
 * whether the goal went without time for the last 7 days. Most time this week first, then by rank.
 * A session counts for the goal its sub-goal belongs to now.
 */
export function goalStats(config: Config, entries: LogEntry[], now: Date): GoalStats[] {
  const today = localDate(now);
  const weekStart = startOfWeek(now).getTime();
  const lastWeekStart = addDays(startOfWeek(now), -7).getTime();
  const sevenDaysStart = localDate(addDays(now, -6));
  const subGoalStats = new Map(config.subGoals.map((h) => [h.id, { subGoal: h.id, weekMs: 0, lastWeekMs: 0, allTimeMs: 0 }]));
  const lastDay = new Map<string, string>();

  for (const s of entries) {
    const st = subGoalStats.get(s.subGoal);
    if (!st) continue;
    st.weekMs += overlapMs(s, weekStart, now.getTime());
    st.lastWeekMs += overlapMs(s, lastWeekStart, weekStart);
    st.allTimeMs += overlapMs(s, -Infinity, now.getTime());
    for (const p of splitByDay(new Date(s.start), new Date(s.end))) {
      if (p.ms > 0 && p.day <= today && (lastDay.get(s.subGoal) ?? "") < p.day) lastDay.set(s.subGoal, p.day);
    }
  }

  return config.goals
    .filter((g) => !g.archived)
    .map((g) => {
      const own = config.subGoals.filter((h) => h.goal === g.id);
      const subGoals = own
        .filter((h) => !h.archived || subGoalStats.get(h.id)!.allTimeMs > 0)
        .map((h) => subGoalStats.get(h.id)!)
        .sort((a, b) => b.weekMs - a.weekMs || b.allTimeMs - a.allTimeMs);
      const sum = (k: "weekMs" | "lastWeekMs" | "allTimeMs") => own.reduce((n, h) => n + subGoalStats.get(h.id)![k], 0);
      const last = own.map((h) => lastDay.get(h.id) ?? "").reduce((a, b) => (a > b ? a : b), "");
      return {
        goal: g.id,
        rank: g.rank,
        weekMs: sum("weekMs"),
        lastWeekMs: sum("lastWeekMs"),
        allTimeMs: sum("allTimeMs"),
        neglected: last < sevenDaysStart,
        lastSpentDaysAgo: last ? daysBetween(last, today) : null,
        subGoals,
      };
    })
    .sort((a, b) => b.weekMs - a.weekMs || a.rank - b.rank)
    .map(({ rank: _, ...stats }) => stats);
}

// --- time per bucket ---

/** Bucket size of the time chart: one bar per day, week, month or year. */
export type Range = "day" | "week" | "month" | "year";
export const RANGES: Range[] = ["day", "week", "month", "year"];

/** How many buckets a chart shows by default: two weeks of days, otherwise 12. */
export const MAX_BUCKETS: Record<Range, number> = { day: 14, week: 12, month: 12, year: 12 };

export interface Bucket {
  /** First day of the bucket: the day itself, a Monday, the 1st of a month, or January 1st. */
  start: string;
  /** Time per goal id (archived goals included), or per sub-goal id from `viewBuckets(..., "subGoal")`; ids without time are left out. */
  byGoal: Record<string, number>;
  totalMs: number;
}

/** The first day of the bucket that holds `day`. */
function bucketStart(day: string, range: Range): string {
  if (range === "day") return day;
  if (range === "week") return localDate(startOfWeek(parseLocalDate(day)));
  return range === "month" ? `${day.slice(0, 7)}-01` : `${day.slice(0, 4)}-01-01`;
}

/** The first day of the bucket after the one starting on `start`. */
function nextBucket(start: string, range: Range): string {
  const d = parseLocalDate(start);
  if (range === "day") d.setDate(d.getDate() + 1);
  else if (range === "week") d.setDate(d.getDate() + 7);
  else if (range === "month") d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return localDate(d);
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

/**
 * Time per day, week, month or year, by goal, from the bucket of the first session up to the
 * current one (empty buckets included), at most the last `max` (see `MAX_BUCKETS`). Sessions are split at local midnight;
 * a session counts for the goal its sub-goal belongs to now. Empty without sessions.
 */
export function timeBuckets(config: Config, entries: LogEntry[], range: Range, now: Date, max = MAX_BUCKETS[range]): Bucket[] {
  const first = firstDay(entries);
  if (!first) return [];
  const today = localDate(now);
  const goalOf = new Map(config.subGoals.map((h) => [h.id, h.goal]));
  const buckets = new Map<string, Bucket>();
  for (let b = bucketStart(first, range); b <= today; b = nextBucket(b, range)) buckets.set(b, { start: b, byGoal: {}, totalMs: 0 });
  for (const s of entries) {
    const goal = goalOf.get(s.subGoal);
    if (!goal) continue;
    for (const p of splitByDay(new Date(s.start), new Date(s.end))) {
      const b = buckets.get(bucketStart(p.day, range));
      if (!b || p.day > today || p.ms <= 0) continue;
      b.byGoal[goal] = (b.byGoal[goal] ?? 0) + p.ms;
      b.totalMs += p.ms;
    }
  }
  return [...buckets.values()].slice(-max);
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
function viewWindow(view: View, entries: LogEntry[], now: Date): { unit: Unit; from: Date } | null {
  const first = firstDay(entries);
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
  const w = viewWindow(view, entries, now);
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


/** All-time time per goal id, or per sub-goal id with `by` "subGoal", up to `now`. */
export function allTimeBy(config: Config, entries: LogEntry[], now: Date, by: "goal" | "subGoal" = "goal"): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of viewBuckets(config, entries, "max", now, by).buckets) {
    for (const [id, ms] of Object.entries(b.byGoal)) out[id] = (out[id] ?? 0) + ms;
  }
  return out;
}
