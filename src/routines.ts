import { addDays, daysBetween } from "./time";
import { standingChecks } from "./results";
import { eventBuckets, type GoalEvent, type View } from "./stats";
import type { Result, ResultCheck } from "./types";

/** Days the on-time share and the real rhythm look back. */
export const WINDOW_DAYS = 90;
/** How many of the latest intervals the sparkline shows. */
export const SPARK_COUNT = 12;
const TREND_EPSILON = 0.02;

export type Trend = "up" | "down" | "flat";

export interface RoutineStats {
  streak: number;
  /** 0..1 over the last 90 days; null when the routine has no history in them. */
  onTime: number | null;
  trend: Trend | null;
  /** Mean days between checks in the last 90 days; null with fewer than two checks. */
  rhythm: number | null;
  intervals: number[];
}

/** The days a routine was checked on, ascending, each day once. */
export function checkDays(checks: ResultCheck[], result: string): string[] {
  return [...new Set(standingChecks(checks, result).map((c) => c.day))].sort();
}

/** Days between each check and the one before it. */
function gaps(days: string[]): number[] {
  return days.slice(1).map((d, i) => daysBetween(days[i], d));
}

/** Consecutive on-time checks ending at the latest (a check is on time when it came at most `every_days` after the one before; the first ever counts); 0 when overdue on `today`. */
export function streak(result: Result, checks: ResultCheck[], today: string): number {
  const days = checkDays(checks, result.id);
  if (!days.length || daysBetween(days[days.length - 1], today) > result.every_days) return 0;
  let n = 0;
  for (let i = days.length - 1; i >= 0 && (i === 0 || daysBetween(days[i - 1], days[i]) <= result.every_days); i--) n++;
  return n;
}

/**
 * Share of the `window` days ending on `end` on which the routine was not overdue (its last check at
 * most `every_days` ago). Days before its first check do not count; null when none does.
 */
export function onTimeShare(result: Result, checks: ResultCheck[], end: string, window: number): number | null {
  const days = checkDays(checks, result.id);
  let counted = 0;
  let ok = 0;
  for (let i = window - 1; i >= 0; i--) {
    const day = addDays(end, -i);
    const last = days.filter((d) => d <= day).pop();
    if (!last) continue;
    counted++;
    if (daysBetween(last, day) <= result.every_days) ok++;
  }
  return counted ? ok / counted : null;
}

/** The on-time share of the window ending on `today` against the window before it. */
export function trend(result: Result, checks: ResultCheck[], today: string, window: number): Trend | null {
  const now = onTimeShare(result, checks, today, window);
  const before = onTimeShare(result, checks, addDays(today, -window), window);
  if (now === null || before === null) return null;
  return Math.abs(now - before) <= TREND_EPSILON ? "flat" : now > before ? "up" : "down";
}

/** Mean days between checks whose later check lies in the `window` days ending on `today`. */
export function meanInterval(days: string[], today: string, window: number): number | null {
  const from = addDays(today, -(window - 1));
  const inWindow = gaps(days).filter((_, i) => days[i + 1] >= from);
  return inWindow.length ? inWindow.reduce((a, b) => a + b, 0) / inWindow.length : null;
}

/** The latest `count` intervals between checks, oldest first. */
export function intervalSeries(days: string[], count = SPARK_COUNT): number[] {
  return gaps(days).slice(-count);
}

export function routineStats(result: Result, checks: ResultCheck[], today: string): RoutineStats {
  const days = checkDays(checks, result.id);
  return {
    streak: streak(result, checks, today),
    onTime: onTimeShare(result, checks, today, WINDOW_DAYS),
    trend: trend(result, checks, today, WINDOW_DAYS),
    rhythm: meanInterval(days, today, WINDOW_DAYS),
    intervals: intervalSeries(days),
  };
}

/** The active routines that belong to an area: all areas, or only `areaId`. */
export function areaRoutines(results: Result[], areaId?: string): Result[] {
  return results.filter((r) => r.type === "routine" && !r.archived && !!r.goal && (areaId === undefined || r.goal === areaId));
}

/** The standing checks of the active routines that belong to an area, as events keyed by their area (`by` "area") or by their routine. */
export function routineEvents(results: Result[], checks: ResultCheck[], by: "area" | "routine"): GoalEvent[] {
  const events: GoalEvent[] = [];
  for (const r of areaRoutines(results)) {
    for (const c of standingChecks(checks, r.id)) events.push({ day: c.day, id: by === "area" ? r.goal : r.id });
  }
  return events.sort((a, b) => a.day.localeCompare(b.day));
}

/** How many of `events` fall inside the range buttons' `view` ending now. */
export function eventsInView(events: GoalEvent[], view: View, now: Date): number {
  return eventBuckets(events, view, now).buckets.reduce((n, b) => n + b.total, 0);
}
