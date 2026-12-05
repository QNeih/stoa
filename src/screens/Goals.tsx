import { useMemo } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { Header } from "../components/Header";
import { TimeBreakdown } from "../components/TimeBreakdown";
import { allTimeBy, viewBuckets } from "../stats";
import { useStoa } from "../state";
import { GoalDetail } from "./GoalDetail";

/** The Goals tab: time on all goals, or the detail of the goal in the URL (`#/goals/<id>`). */
export function GoalsScreen({ goalId }: { goalId?: string }) {
  return goalId ? <GoalDetail key={goalId} goalId={goalId} /> : <GoalList />;
}

/**
 * Time per hour, day or month in the picked range, by goal (`TimeBreakdown`): the chart, its chart type
 * icons, and the goal list that hides or shows goals; the arrow at the end of a row opens the goal.
 * Hidden goals are kept on the phone. Archived goals can be restored below.
 */
function GoalList() {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const prefs = useChartPrefs();
  const { range: view, hidden, setHidden } = prefs;

  const allTime = useMemo(() => allTimeBy(config, entries, new Date()), [config, entries]);
  const total = Object.values(allTime).reduce((n, ms) => n + ms, 0);
  const { size, buckets } = useMemo(() => viewBuckets(config, entries, view, new Date()), [config, entries, view]);

  // Every active goal in rank order; an archived goal only while it has time in view.
  const goals = [...config.goals].sort((a, b) => a.rank - b.rank).filter((g) => !g.archived || buckets.some((b) => b.byGoal[g.id]));
  const archived = config.goals.filter((g) => g.archived);

  return (
    <div>
      <Header title="Goals" />
      {config.goals.length === 0 ? (
        <p className="muted">No goals yet. The daily check-in creates them.</p>
      ) : !buckets.length ? (
        <p className="muted">No time logged yet. A chart appears after your first session.</p>
      ) : (
        <>
          <TotalLine ms={total} />
          <TimeBreakdown
            prefs={prefs} series={goals} buckets={buckets} size={size} allTime={allTime} noun="Goal"
            hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, goals))}
            rowAction={(g) => <a className="row-action" href={`#/goals/${g.id}`} aria-label={`Open ${g.name}`}>›</a>}
          />
        </>
      )}
      {archived.length > 0 && (
        <section>
          <h2>Archived</h2>
          <ul className="list">
            {archived.map((g) => (
              <li key={g.id} className="row">
                <span>{g.name}</span>
                <button className="link" onClick={() => void stoa.setGoalArchived(g.id, false)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
