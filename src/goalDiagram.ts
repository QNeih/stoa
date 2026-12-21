import { repeatProgress } from "./goalModel";
import { daysBetween } from "./time";
import type { Config, Milestone, ResultCheck, Step } from "./types";

export function countdown(date: string, today: string): string {
  if (!date) return "";
  const n = daysBetween(today, date);
  if (n < 0) return "";
  if (n === 0) return "today";
  return n === 1 ? "tomorrow" : `in ${n} days`;
}

export interface DiagramNode {
  step: Step;
  count: number;
  target: number | null;
  when: string;
}

export interface DiagramGroup {
  milestone: Milestone | null;
  steps: DiagramNode[];
}

export interface DiagramModel {
  groups: DiagramGroup[];
  now: DiagramNode | null;
  upcoming: { step: Step; when: string; days: number } | null;
  lateDays: number;
}

export const isOpen = (s: Step) => !s.done && s.kind !== "done";

export function diagramModel(config: Config, checks: ResultCheck[], subGoal: string, today: string): DiagramModel {
  const steps = config.steps.filter((s) => s.subGoal === subGoal).sort((a, b) => a.order - b.order);
  const nodes = steps.map<DiagramNode>((step) => {
    const progress = step.kind === "repeat" ? repeatProgress(step, config.results, checks, config.stepItems) : null;
    return { step, count: progress?.count ?? 0, target: progress?.target ?? null, when: isOpen(step) ? countdown(step.date, today) : "" };
  });
  const milestones = config.milestones.filter((m) => m.subGoal === subGoal).sort((a, b) => a.planned.localeCompare(b.planned));
  const groups: DiagramGroup[] = milestones.map((milestone) => ({ milestone, steps: nodes.filter((n) => n.step.milestone === milestone.id) }));
  const loose = nodes.filter((n) => !milestones.some((m) => m.id === n.step.milestone));
  if (loose.length) groups.push({ milestone: null, steps: loose });
  const shown = groups.filter((g) => g.steps.length);
  const dated = nodes.filter((n) => n.when).sort((a, b) => a.step.date.localeCompare(b.step.date))[0];
  const late = milestones.find((m) => !m.done && delay(m) > 0);
  return {
    groups: shown,
    now: shown.flatMap((g) => g.steps).find((n) => isOpen(n.step) && n.step.kind !== "fog") ?? null,
    upcoming: dated ? { step: dated.step, when: dated.when, days: daysBetween(today, dated.step.date) } : null,
    lateDays: late ? delay(late) : 0,
  };
}

export function delay(m: Milestone): number {
  return m.forecast && m.planned ? Math.max(0, daysBetween(m.planned, m.forecast)) : 0;
}

export function lateText(days: number): string {
  return days < 7 ? `${days} d late` : `${Math.round(days / 7)} wk late`;
}

export function daysLeft(days: number): string {
  return days === 0 ? "today" : `${days} d`;
}

export function nowText(node: DiagramNode): string {
  return node.step.kind === "repeat" && node.target ? `${node.step.label} ${node.count}/${node.target}` : node.step.label;
}
