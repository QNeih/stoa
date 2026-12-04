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
  /** Time per goal id (archived goals included); goals without time are left out. */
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

/** What the range buttons pick: a bucket size, or "max" for all time at a size that fits. */
export type View = Range | "max";
export const VIEWS: View[] = [...RANGES, "max"];

/** The bucket size that shows all time from `first` to `today` in a readable number of buckets. */
export function maxSize(first: string, today: string): Range {
  const days = daysBetween(first, today);
  return days <= 31 ? "day" : days <= 26 * 7 ? "week" : days <= 3 * 366 ? "month" : "year";
}

/**
 * The buckets of a view and their size: the last `MAX_BUCKETS` days, weeks, months or years, or for
 * "max" every bucket since the first session at the size `maxSize` picks. Empty without sessions.
 */
export function viewBuckets(config: Config, entries: LogEntry[], view: View, now: Date): { size: Range; buckets: Bucket[] } {
  if (view !== "max") return { size: view, buckets: timeBuckets(config, entries, view, now) };
  const first = firstDay(entries);
  const size = first ? maxSize(first, localDate(now)) : "week";
  return { size, buckets: timeBuckets(config, entries, size, now, Infinity) };
}

