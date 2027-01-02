import { standingChecks } from "./results";
import type { Config, Result, ResultCheck, Step, StepItem } from "./types";

export const isOpen = (s: Step) => !s.done && s.kind !== "done";

export interface RepeatProgress {
  count: number;
  target: number | null;
  items: StepItem[];
}

/**
 * A repeat step's count and items. A step linked to an existing key result takes its count from that
 * result's standing checks and its items from their days and notes, each with the outcome of the step's
 * `step_items` row whose id is the check's uid; any other repeat step counts its own `step_items`.
 */
export function repeatProgress(step: Step, results: Result[], checks: ResultCheck[], stepItems: StepItem[]): RepeatProgress {
  const linked = step.result && results.some((r) => r.id === step.result);
  const own = stepItems.filter((i) => i.step === step.id);
  const outcomes = new Map(own.map((i) => [i.id, i.outcome]));
  const items = linked
    ? standingChecks(checks, step.result).map((c) => ({ id: c.uid, step: step.id, day: c.day, label: c.note, outcome: outcomes.get(c.uid) ?? "" }))
    : own;
  return { count: items.length, target: step.target, items };
}

/**
 * The config with each open milestone that names a key result marked done on the day that result's
 * standing checks first reach its target. A milestone with its own `done` date keeps it.
 */
export function withReachedMilestones(config: Config, checks: ResultCheck[]): Config {
  if (!config.milestones.some((m) => m.result && !m.done)) return config;
  return {
    ...config,
    milestones: config.milestones.map((m) => {
      const kr = m.done || !m.result ? null : config.results.find((r) => r.id === m.result);
      if (!kr?.target) return m;
      const days = standingChecks(checks, kr.id).map((c) => c.day).sort();
      return days.length >= kr.target ? { ...m, done: days[kr.target - 1] } : m;
    }),
  };
}
