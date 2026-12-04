import { useMemo } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { Header } from "../components/Header";
import { TimeBreakdown } from "../components/TimeBreakdown";
import { timeBuckets, viewBuckets } from "../stats";
import { useStoa } from "../state";

/**
 * Time per hour, day or month in the picked range, by goal (`TimeBreakdown`): the chart, its chart type
 * icons, and the goal list that hides or shows goals and shows each one's time. Hidden goals are shared
 * with the Goals tab.
 */
export function TimeScreen() {
  const { config, entries } = useStoa();
  const prefs = useChartPrefs();
  const { range: view, hidden, setHidden } = prefs;

  const total = useMemo(
    () => timeBuckets(config, entries, "year", new Date(), Infinity).reduce((n, b) => n + b.totalMs, 0),
    [config, entries],
  );
  const { size, buckets } = useMemo(() => viewBuckets(config, entries, view, new Date()), [config, entries, view]);

  // Every active goal in rank order, as on Goals; an archived goal only while it has time in view.
  const goals = [...config.goals].sort((a, b) => a.rank - b.rank).filter((g) => !g.archived || buckets.some((b) => b.byGoal[g.id]));

  return (
    <div>
      <Header title="Time" />
      {!buckets.length ? (
        <p className="muted">No time logged yet. A chart appears after your first session.</p>
      ) : (
        <>
          <TotalLine ms={total} />
          <TimeBreakdown prefs={prefs} series={goals} buckets={buckets} size={size} noun="Goal" hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, goals))} />
        </>
      )}
    </div>
  );
}
