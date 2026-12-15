// The goal model read from the sheet: what a repeat step has counted so far.
import { standingChecks } from "./results";
import type { Result, ResultCheck, Step, StepItem } from "./types";

export interface RepeatProgress {
  count: number;
  target: number | null;
  items: StepItem[];
}

/**
 * A repeat step's count and items. A step linked to an existing key result takes its count from that
 * result's standing checks and its items from their days and notes; any other repeat step counts its
 * own `step_items`.
 */
export function repeatProgress(step: Step, results: Result[], checks: ResultCheck[], stepItems: StepItem[]): RepeatProgress {
  const linked = step.result && results.some((r) => r.id === step.result);
  const items = linked
    ? standingChecks(checks, step.result).map((c) => ({ id: c.uid, step: step.id, day: c.day, label: c.note, outcome: "" }))
    : stepItems.filter((i) => i.step === step.id);
  return { count: items.length, target: step.target, items };
}
