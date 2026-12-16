import { useMemo } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { OutOfCount } from "../components/OutOfCount";
import { Header } from "../components/Header";
import { TimeBreakdown } from "../components/TimeBreakdown";
import { COUNT_SCALE } from "../components/TimeChart";
import { withReachedMilestones } from "../goalModel";
import { goalHref } from "../format";
import { allTimeCounts, milestoneEvents } from "../goalsReached";
import { areaRoutines, eventsInView, routineEvents } from "../routines";
import { eventBuckets } from "../stats";
import { useStoa } from "../state";
import { AreaView } from "./AreaView";

/** The Goals tab: milestones reached per area, or the area in the URL (`#/goals/<area id>`). */
export function GoalsScreen({ areaId }: { areaId?: string }) {
  return areaId ? <AreaView key={areaId} areaId={areaId} /> : <AreaList />;
}

/**
 * Milestones reached per hour, day or month in the picked range, one line or bar group per area
 * (`TimeBreakdown` over counts): a tap on a row opens the area, its eye hides or shows it. Archived
 * areas can be restored below.
 */
function AreaList() {
  const stoa = useStoa();
  const { config, checks } = stoa;
  const prefs = useChartPrefs();
  const { hidden, setHidden } = prefs;
  const view = prefs.rangeOf("goals");

  const reachedConfig = useMemo(() => withReachedMilestones(config, checks), [config, checks]);
  const events = useMemo(() => milestoneEvents(reachedConfig, "area"), [reachedConfig]);
  const allTime = useMemo(() => allTimeCounts(events), [events]);
  const total = events.length;
  const { size, buckets } = useMemo(() => eventBuckets(events, view, new Date()), [events, view]);

  const areas = [...config.goals].sort((a, b) => a.rank - b.rank).filter((g) => !g.archived);
  const archived = config.goals.filter((g) => g.archived);
  const routineChecks = useMemo(() => routineEvents(config.results, checks, "area"), [config.results, checks]);
  const hasRoutines = new Set(areaRoutines(config.results).map((r) => r.goal));
  const notes = Object.fromEntries(
    areas.map((g) => {
      const parts: string[] = [];
      if (hasRoutines.has(g.id)) {
        const n = eventsInView(routineChecks.filter((e) => e.id === g.id), view, new Date());
        parts.push(`${n} routine ${n === 1 ? "check" : "checks"}`);
      }
      return [g.id, parts.join(" · ")];
    }),
  );
  const outOf = Object.fromEntries(
    areas.map((g) => [g.id, reachedConfig.milestones.filter((m) => reachedConfig.subGoals.some((h) => h.id === m.subGoal && h.goal === g.id)).length]),
  );

  return (
    <div>
      <Header title="Goals" />
      {config.goals.length === 0 ? (
        <p className="muted">No areas yet. The daily check-in creates them.</p>
      ) : !buckets.length ? (
        <>
          <p className="muted">No milestone reached yet. A chart appears after the first one.</p>
          <ul className="list">
            {areas.map((g) => (
              <li key={g.id} className="row">
                <a href={goalHref(g.id)}>{g.name}</a>
                <span className="muted">{notes[g.id]}{notes[g.id] && outOf[g.id] > 0 && " · "}{outOf[g.id] > 0 && <OutOfCount count={0} outOf={outOf[g.id]} />}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <TotalLine count={total} />
          <TimeBreakdown
            prefs={prefs} chart="goals" series={areas} buckets={buckets} size={size} allTime={allTime} noun="Area" scale={COUNT_SCALE} notes={notes} outOf={outOf}
            hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, areas))}
            onOpen={(g) => (location.hash = goalHref(g.id))}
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
