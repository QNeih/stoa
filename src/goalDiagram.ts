import { isOpen, repeatProgress } from "./goalModel";
import { daysBetween } from "./time";
import type { Config, Milestone, ResultCheck, Step } from "./types";
import { waiting } from "./waiting";

export function countdown(date: string, today: string): string {
  if (!date) return "";
  const n = daysBetween(today, date);
  if (n < 0) return "";
  if (n === 0) return "today";
  return n === 1 ? "tomorrow" : `in ${n} days`;
}

export const TIME_BAR_DAYS = 30;

export function timeBarShare(date: string, today: string): number | null {
  if (!date) return null;
  const left = daysBetween(today, date);
  return left >= 0 && left <= TIME_BAR_DAYS ? left / TIME_BAR_DAYS : null;
}

export interface DiagramNode {
  step: Step;
  count: number;
  target: number | null;
  when: string;
  timeLeft: number | null;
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

function doneFirst(a: Step, b: Step): number {
  if (isOpen(a) !== isOpen(b)) return isOpen(a) ? 1 : -1;
  return (isOpen(a) ? 0 : a.done.localeCompare(b.done)) || a.order - b.order;
}

export function diagramModel(config: Config, checks: ResultCheck[], subGoal: string, today: string): DiagramModel {
  const steps = config.steps.filter((s) => s.subGoal === subGoal).sort(doneFirst);
  const nodes = steps.map<DiagramNode>((step) => {
    const progress = step.kind === "repeat" ? repeatProgress(step, config.results, checks, config.stepItems) : null;
    return {
      step,
      count: progress?.count ?? 0,
      target: progress?.target ?? null,
      when: isOpen(step) ? countdown(step.date, today) : "",
      timeLeft: isOpen(step) ? timeBarShare(step.date, today) : null,
    };
  });
  const milestones = config.milestones.filter((m) => m.subGoal === subGoal).sort((a, b) => a.planned.localeCompare(b.planned));
  const groups: DiagramGroup[] = milestones.map((milestone) => ({ milestone, steps: nodes.filter((n) => n.step.milestone === milestone.id) }));
  const loose = nodes.filter((n) => !milestones.some((m) => m.id === n.step.milestone));
  if (loose.length) groups.push({ milestone: null, steps: loose });
  const shown = groups.filter((g) => g.steps.length);
  const dated = nodes.filter((n) => n.when).sort((a, b) => a.step.date.localeCompare(b.step.date))[0];
  const ahead = shown.flatMap((g) => g.steps).filter((n) => isOpen(n.step) && n.step.kind !== "fog");
  const late = milestones.find((m) => !m.done && delay(m) > 0);
  return {
    groups: shown,
    now: ahead.find((n) => !waiting(n.step)) ?? ahead[0] ?? null,
    upcoming: dated ? { step: dated.step, when: dated.when, days: daysBetween(today, dated.step.date) } : null,
    lateDays: late ? delay(late) : 0,
  };
}

export function delay(m: Milestone): number {
  return m.forecast && m.planned ? Math.max(0, daysBetween(m.planned, m.forecast)) : 0;
}

export function delayText(days: number): string {
  return days < 7 ? `${days} d` : `${Math.round(days / 7)} wk`;
}

export function daysLeft(days: number): string {
  return days === 0 ? "today" : `${days} d`;
}

export function nowText(node: DiagramNode): string {
  return node.step.kind === "repeat" && node.target ? `${node.step.label} ${node.count}/${node.target}` : node.step.label;
}
