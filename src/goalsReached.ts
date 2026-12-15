import { repeatProgress } from "./goalModel";
import type { GoalEvent } from "./stats";
import type { Config, ResultCheck } from "./types";

/**
 * The reached milestones as events, one per milestone with a `done` date, keyed by the area it belongs to
 * (`by` "area") or by its goal (`by` "goal").
 */
export function milestoneEvents(config: Config, by: "area" | "goal"): GoalEvent[] {
  const areaOf = new Map(config.subGoals.map((h) => [h.id, h.goal]));
  const events: GoalEvent[] = [];
  for (const m of config.milestones) {
    const area = areaOf.get(m.subGoal);
    if (m.done && area) events.push({ day: m.done, id: by === "area" ? area : m.subGoal });
  }
  return events.sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * The finished steps of one goal as events keyed by the goal's id: a finished step counts once on its
 * `done` day, and every item of a repeat step counts as one on its own day, whatever its outcome.
 */
export function finishedStepEvents(config: Config, checks: ResultCheck[], goalId: string): GoalEvent[] {
  const events: GoalEvent[] = [];
  for (const s of config.steps) {
    if (s.subGoal !== goalId) continue;
    if (s.kind === "repeat") {
      for (const item of repeatProgress(s, config.results, checks, config.stepItems).items) events.push({ day: item.day, id: goalId });
    } else if (s.done) events.push({ day: s.done, id: goalId });
  }
  return events.sort((a, b) => a.day.localeCompare(b.day));
}

/** The number of events per id, all time. */
export function allTimeCounts(events: GoalEvent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) out[e.id] = (out[e.id] ?? 0) + 1;
  return out;
}
