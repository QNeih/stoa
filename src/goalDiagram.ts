import { repeatProgress } from "./goalModel";
import { daysBetween } from "./time";
import type { Config, Milestone, ResultCheck, Step } from "./types";

/** "in 6 days", "tomorrow" or "today" for a date from `today` on; "" for a past or empty date. */
export function countdown(date: string, today: string): string {
  if (!date) return "";
  const n = daysBetween(today, date);
  if (n < 0) return "";
  if (n === 0) return "today";
  return n === 1 ? "tomorrow" : `in ${n} days`;
}

/** A node of the path: the step and, for a repeat step, how far its count is. */
export interface DiagramNode {
  step: Step;
  count: number;
  target: number | null;
  when: string;
}

/** The steps of one milestone, in order; `milestone` is null for steps that belong to none. */
export interface DiagramGroup {
  milestone: Milestone | null;
  steps: DiagramNode[];
}

export interface DiagramModel {
  groups: DiagramGroup[];
  /** The step the Next card shows: the first open `next` step, else the first `current` one. */
  next: Step | null;
  /** The nearest unfinished dated step from today on, with its countdown. */
  upcoming: { step: Step; when: string } | null;
}

/** The goal's steps ordered and grouped by milestone (planned date order, steps without one last). */
export function diagramModel(config: Config, checks: ResultCheck[], subGoal: string, today: string): DiagramModel {
  const steps = config.steps.filter((s) => s.subGoal === subGoal).sort((a, b) => a.order - b.order);
  const nodes = steps.map<DiagramNode>((step) => {
    const progress = step.kind === "repeat" ? repeatProgress(step, config.results, checks, config.stepItems) : null;
    return { step, count: progress?.count ?? 0, target: progress?.target ?? null, when: step.done ? "" : countdown(step.date, today) };
  });
  const milestones = config.milestones.filter((m) => m.subGoal === subGoal).sort((a, b) => a.planned.localeCompare(b.planned));
  const groups: DiagramGroup[] = milestones.map((milestone) => ({ milestone, steps: nodes.filter((n) => n.step.milestone === milestone.id) }));
  const loose = nodes.filter((n) => !milestones.some((m) => m.id === n.step.milestone));
  if (loose.length) groups.push({ milestone: null, steps: loose });
  const dated = nodes.filter((n) => n.when).sort((a, b) => a.step.date.localeCompare(b.step.date))[0];
  return {
    groups: groups.filter((g) => g.steps.length),
    next: steps.find((s) => !s.done && s.kind === "next") ?? steps.find((s) => !s.done && s.kind === "current") ?? null,
    upcoming: dated ? { step: dated.step, when: dated.when } : null,
  };
}
