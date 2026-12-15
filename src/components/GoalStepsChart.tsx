import { useMemo, useState } from "react";
import { finishedStepEvents, allTimeCounts, milestoneEvents } from "../goalsReached";
import { eventBuckets } from "../stats";
import { useStoa } from "../state";
import type { Goal, SubGoal } from "../types";
import { TotalLine, toggled, useChartPrefs } from "./ChartControls";
import { TimeBreakdown } from "./TimeBreakdown";
import { COUNT_SCALE } from "./TimeChart";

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
  const reached = useMemo(() => eventBuckets(milestoneEvents(config, "goal").filter((e) => e.id === goal.id), view, new Date()).buckets, [config, goal.id, view]);
  const dots = { [goal.id]: reached.filter((b) => b.byGoal[goal.id]).map((b) => b.start) };
  const series = [{ id: goal.id, name: "Steps finished", color: area.color }];

  if (!buckets.length) return null;
  return (
    <>
      <TotalLine count={events.length}>Steps finished</TotalLine>
      <TimeBreakdown
        prefs={prefs} chart={chart} series={series} buckets={buckets} size={size} allTime={allTime} noun="Goal" scale={COUNT_SCALE} dots={dots}
        hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))} onOpen={() => {}}
      />
    </>
  );
}
