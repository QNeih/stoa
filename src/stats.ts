import { daysBetween, localDate, parseLocalDate, startOfWeek } from "./time";

/** A bucket size of the chart: a day, week, month or year. */
export type Range = "day" | "week" | "month" | "year";
export const RANGES: Range[] = ["day", "week", "month", "year"];

export interface Bucket {
  /** First day of the bucket: the day itself, a Monday, the 1st of a month, or January 1st. */
  start: string;
  /** Events per series id (archived ones included); ids without events are left out. */
  byGoal: Record<string, number>;
  total: number;
}

/** What the range buttons pick: a window ending now (a day, week, month or year), or all time. */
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

const VALID_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Something that happened on a day, for the goals-reached chart: a milestone reached or a step finished, for series `id`. */
export interface GoalEvent {
  day: string;
  id: string;
}

/**
 * The buckets of a view over dated events: each bucket's `byGoal` holds the number of
 * events per id and `total` their total (a count here). Its view machinery is the range buttons' (`View`);
 * an event counts at the start of its day, and none after `now` or before the window count. Empty without events.
 */
export function eventBuckets(events: GoalEvent[], view: View, now: Date): { size: Unit; buckets: Bucket[] } {
  const first = events.reduce<string | null>((d, e) => (!VALID_DAY.test(e.day) || (d && e.day >= d) ? d : e.day), null);
  const w = viewWindow(view, first, now);
  if (!w) return { size: view === "day" ? "hour" : view === "year" ? "month" : "day", buckets: [] };
  const edges: Date[] = [];
  for (let b = w.from; b <= now; b = step(b, w.unit, 1)) edges.push(b);
  const buckets: Bucket[] = edges.map((b) => ({ start: bucketKey(b, w.unit), byGoal: {}, total: 0 }));
  for (const e of events) {
    if (!VALID_DAY.test(e.day)) continue;
    const at = parseLocalDate(e.day).getTime();
    if (at > now.getTime() || at < w.from.getTime()) continue;
    let i = edges.length - 1;
    while (i > 0 && edges[i].getTime() > at) i--;
    buckets[i].byGoal[e.id] = (buckets[i].byGoal[e.id] ?? 0) + 1;
    buckets[i].total += 1;
  }
  return { size: w.unit, buckets };
}
