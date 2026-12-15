import { useMemo, useState } from "react";
import { withReachedMilestones } from "../goalModel";
import { finishedStepEvents, allTimeCounts, milestoneEvents } from "../goalsReached";
import { eventBuckets } from "../stats";
import { useStoa } from "../state";
import type { Bucket } from "../stats";
import type { Goal, SubGoal } from "../types";
import { TotalLine, toggled, useChartPrefs } from "./ChartControls";
import { TimeBreakdown } from "./TimeBreakdown";
import { STEP_SCALE } from "./TimeChart";

/** The starts of the buckets that hold a day from `days`: the last bucket starting on or before it, none for a day outside the chart. */
function dotStarts(buckets: Bucket[], days: string[]): string[] {
  const starts = new Set<string>();
  for (const day of days) {
    const b = buckets.filter((x) => x.start.slice(0, 10) <= day).pop();
    if (b) starts.add(b.start);
  }
  return [...starts];
}

/**
 * The chart above a goal's diagram: the goal's finished steps over the picked range (each item of a
 * repeat step counts as one), with a dot on the line where a milestone was reached. The range is kept per goal.
 */
export function GoalStepsChart({ area, goal }: { area: Goal; goal: SubGoal }) {
  const { config, checks } = useStoa();
  const prefs = useChartPrefs();
  const chart = `goal:${goal.id}`;
  const view = prefs.rangeOf(chart);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const events = useMemo(() => finishedStepEvents(config, checks, goal.id), [config, checks, goal.id]);
  const allTime = useMemo(() => allTimeCounts(events), [events]);
  const { size, buckets } = useMemo(() => eventBuckets(events, view, new Date()), [events, view]);
  const reachedDays = useMemo(() => milestoneEvents(withReachedMilestones(config, checks), "goal").filter((e) => e.id === goal.id).map((e) => e.day), [config, checks, goal.id]);
  const dots = { [goal.id]: dotStarts(buckets, reachedDays) };
  const series = [{ id: goal.id, name: "Steps finished", color: area.color }];

  if (!buckets.length) return null;
  return (
    <>
      <TotalLine count={events.length}>Steps finished</TotalLine>
      <TimeBreakdown
        prefs={prefs} chart={chart} series={series} buckets={buckets} size={size} allTime={allTime} noun="Goal" scale={STEP_SCALE} dots={dots} list={false}
        hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))} onOpen={() => {}}
      />
    </>
  );
}
