import type { CSSProperties } from "react";
import { PALETTE, goalColor, shades } from "./palette";
import type { Config, Goal, SubGoal } from "./types";

export const activeGoals = (c: Config): Goal[] => c.goals.filter((g) => !g.archived).sort((a, b) => a.rank - b.rank);

export const goalStyle = (goal: Pick<Goal, "id" | "color">) => ({ "--goal": PALETTE[goalColor(goal)] }) as CSSProperties;

export const colorStyle = (hex: string) => ({ "--goal": hex }) as CSSProperties;

export const goalHref = (goal: string) => `#/goals/${encodeURIComponent(goal)}`;

export const isListed = (h: SubGoal) => !h.archived && h.status !== "parked";

export function listedGoals(config: Config): SubGoal[] {
  const rankOf = new Map(activeGoals(config).map((g, i) => [g.id, i]));
  return config.subGoals
    .filter((h) => isListed(h) && rankOf.has(h.goal))
    .sort((a, b) => rankOf.get(a.goal)! - rankOf.get(b.goal)! || a.rank - b.rank);
}

export function goalColors(config: Config): Map<string, string> {
  const out = new Map<string, string>();
  for (const area of config.goals) {
    const goals = config.subGoals.filter((h) => h.goal === area.id && isListed(h)).sort((a, b) => a.rank - b.rank);
    const colors = shades(PALETTE[goalColor(area)], goals.length);
    goals.forEach((h, i) => out.set(h.id, colors[i]));
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]}` : day;
}
