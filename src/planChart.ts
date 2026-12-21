import { listedGoals } from "./format";
import type { Config } from "./types";
import { addDays, daysBetween } from "./time";

const LEAD_MIN_DAYS = 3;
const LEAD_SHARE = 0.05;

export interface StepPoint {
  day: string;
  count: number;
}

export interface PlanChart {
  from: string;
  to: string;
  today: string;
  max: number;
  planned: StepPoint[];
  reached: StepPoint[];
  gap: number;
}

function cumulative(days: string[]): StepPoint[] {
  return [...days].sort().map((day, i) => ({ day, count: i + 1 }));
}

export const countBy = (points: StepPoint[], day: string) => points.filter((p) => p.day <= day).length;

export function planChart(config: Config, today: string): PlanChart | null {
  const goals = new Set(listedGoals(config).map((h) => h.id));
  const milestones = config.milestones.filter((m) => goals.has(m.subGoal));
  const planned = cumulative(milestones.map((m) => m.planned).filter(Boolean));
  const reached = cumulative(milestones.map((m) => m.done).filter((d) => d && d <= today));
  if (!planned.length) return null;
  const days = [...planned, ...reached].map((p) => p.day).sort();
  const last = days[days.length - 1];
  const to = last > today ? last : today;
  const from = addDays(days[0], -Math.max(LEAD_MIN_DAYS, Math.round(daysBetween(days[0], to) * LEAD_SHARE)));
  return {
    from,
    to,
    today,
    max: Math.max(planned.length, reached.length, 1),
    planned,
    reached,
    gap: countBy(reached, today) - countBy(planned, today),
  };
}

export function gapText(gap: number): string {
  if (gap === 0) return "On plan";
  return gap > 0 ? `${gap} ahead of plan` : `${-gap} behind plan`;
}

export function stepPath(points: StepPoint[], from: string, end: string, x: (day: string) => number, y: (count: number) => number): string {
  let d = `M${x(from)},${y(0)}`;
  let count = 0;
  for (const p of points) {
    if (p.day > end) break;
    d += ` H${x(p.day)} V${y(p.count)}`;
    count = p.count;
  }
  return `${d} H${x(end)} V${y(count)}`;
}

export const span = (c: Pick<PlanChart, "from" | "to">) => Math.max(1, daysBetween(c.from, c.to));
