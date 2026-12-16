import { useMemo, useState } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { OutOfCount } from "../components/OutOfCount";
import { Header } from "../components/Header";
import { ColorSheet } from "../components/ColorSheet";
import { TimeBreakdown } from "../components/TimeBreakdown";
import { COUNT_SCALE, type ChartGoal } from "../components/TimeChart";
import { goalHref, goalStyle } from "../format";
import { diagramModel } from "../goalDiagram";
import { withReachedMilestones } from "../goalModel";
import { allTimeCounts, milestoneEvents } from "../goalsReached";
import { PALETTE, goalColor, shades } from "../palette";
import { areaRoutines, eventsInView, routineEvents, streak } from "../routines";
import { eventBuckets } from "../stats";
import { useStoa } from "../state";
import { localDate } from "../time";
import type { Goal, Result, SubGoal } from "../types";

/** Goal colours: shades of the area's colour by rank, the top goal in the colour itself. */
export function goalSeries(area: Goal, goals: SubGoal[]): ChartGoal[] {
  const colors = shades(PALETTE[goalColor(area)], goals.length);
  return goals.map((h, i) => ({ id: h.id, name: h.name, color: colors[i] as `#${string}` }));
}

/** Routine colours in a routine-only area: shades of the area's colour in the order given. */
export function routineSeries(area: Goal, routines: Result[]): ChartGoal[] {
  const colors = shades(PALETTE[goalColor(area)], routines.length);
  return routines.map((r, i) => ({ id: r.id, name: r.name, color: colors[i] as `#${string}` }));
}

/**
 * One area (`#/goals/<area id>`), laid out as the Goals tab over its active goals: its colour dot left of
 * its total (milestones reached; routine checks in an area with no listed goals, labelled so), the chart with its
 * range (kept per area), and one row per goal with its milestones reached out of all and its nearest dated step;
 * a tap opens the goal's diagram, its eye hides or shows its line. The name lives in the header. Routines of
 * the area follow in a Routines section (checks in range, streak); in an area with no listed goals the
 * chart rows carry the streak instead. Then the parked and archived goals.
 */
export function AreaView({ areaId }: { areaId: string }) {
  const stoa = useStoa();
  const { config, checks } = stoa;
  const area = config.goals.find((g) => g.id === areaId);
  const [colorOpen, setColorOpen] = useState(false);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const prefs = useChartPrefs();
  const view = prefs.rangeOf(areaId);
  const goals = useMemo(() => config.subGoals.filter((h) => h.goal === areaId).sort((a, b) => a.rank - b.rank), [config.subGoals, areaId]);
  const reachedConfig = useMemo(() => withReachedMilestones(config, checks), [config, checks]);
  const events = useMemo(() => milestoneEvents(reachedConfig, "goal").filter((e) => goals.some((h) => h.id === e.id)), [reachedConfig, goals]);
  const routines = useMemo(() => areaRoutines(config.results, areaId), [config.results, areaId]);
  const routineChecks = useMemo(() => routineEvents(routines, checks, "routine"), [routines, checks]);
  const routineOnly = routines.length > 0 && !goals.some((h) => !h.archived && h.status !== "parked");
  const chartEvents = routineOnly ? routineChecks : events;
  const chartAllTime = useMemo(() => allTimeCounts(chartEvents), [chartEvents]);
  const { size, buckets } = useMemo(() => eventBuckets(chartEvents, view, new Date()), [chartEvents, view]);

  if (!area) {
    return (
      <div>
        <Header title="Goals" />
        <p className="muted">This area does not exist. Open the Goals tab to see your areas.</p>
      </div>
    );
  }

  const open = (h: SubGoal) => (location.hash = goalHref(area.id, h.id));
  const listed = goals.filter((h) => !h.archived && h.status !== "parked");
  const parked = goals.filter((h) => !h.archived && h.status === "parked");
  const archived = goals.filter((h) => h.archived);
  const series = routineOnly ? routineSeries(area, routines) : goalSeries(area, listed);
  const today = localDate(new Date());
  const notes = Object.fromEntries(
    listed.map((h) => {
      const upcoming = diagramModel(config, checks, h.id, today).upcoming;
      const parts = [upcoming && `${upcoming.step.label} · ${upcoming.when}`];
      return [h.id, parts.filter(Boolean).join(" · ")];
    }),
  );

  const outOf = Object.fromEntries(
    listed.map((h) => [h.id, reachedConfig.milestones.filter((m) => m.subGoal === h.id).length]),
  );

  const routineNotes = Object.fromEntries(
    routines.map((r) => [r.id, `streak ${streak(r, checks, today)}`]),
  );

  return (
    <div style={goalStyle(area)}>
      <Header title={area.name} />

      {area.archived ? (
        <section className="card">
          <p className="muted">This area is archived. Its milestones still count in your totals.</p>
          <button onClick={() => void stoa.setGoalArchived(area.id, false)}>Restore</button>
        </section>
      ) : (
        <>
          <TotalLine count={chartEvents.length}>
            <button type="button" className="color-dot" aria-label={`Colour of ${area.name}`} onClick={() => setColorOpen(true)} />
            {routineOnly && "Routine checks"}
          </TotalLine>
          {series.length === 0 ? (
            <p className="muted">No goals yet. The daily check-in creates them.</p>
          ) : !buckets.length ? (
            <>
              <p className="muted">{routineOnly ? "No routine checked in this area yet." : "No milestone reached in this area yet."}</p>
              {listed.length > 0 && (
                <ul className="list">
                  {listed.map((h) => (
                    <li key={h.id} className="row">
                      <a href={goalHref(area.id, h.id)}>{h.name}</a>
                      <span className="muted">{notes[h.id]}{notes[h.id] && outOf[h.id] > 0 && " · "}{outOf[h.id] > 0 && <OutOfCount count={0} outOf={outOf[h.id]} />}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <TimeBreakdown
              prefs={prefs} chart={areaId} series={series} buckets={buckets} size={size} allTime={chartAllTime} noun={routineOnly ? "Routine" : "Goal"} scale={COUNT_SCALE} notes={routineOnly ? routineNotes : notes} outOf={routineOnly ? undefined : outOf}
              hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))}
              onOpen={(s) => (routineOnly ? void (location.hash = "#/routines") : open(listed.find((h) => h.id === s.id)!))}
            />
          )}
        </>
      )}

      {!area.archived && routines.length > 0 && !routineOnly && (
        <section>
          <h2>Routines</h2>
          <ul className="list area-routines">
            {routines.map((r) => {
              const n = eventsInView(routineChecks.filter((e) => e.id === r.id), view, new Date());
              return (
                <li key={r.id} className="row">
                  <a href="#/routines">{r.name}</a>
                  <span className="muted">{n} {n === 1 ? "check" : "checks"} · streak {streak(r, checks, today)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {parked.length > 0 && (
        <section>
          <h2>Parked</h2>
          <ul className="list">
            {parked.map((h) => (
              <li key={h.id} className="row">
                <a href={goalHref(area.id, h.id)}>{h.name}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {archived.length > 0 && (
        <section>
          <h2>Archived goals</h2>
          <ul className="list">
            {archived.map((h) => (
              <li key={h.id} className="row">
                <span>{h.name}</span>
                <button className="link" onClick={() => void stoa.setSubGoalArchived(h.id, false)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {colorOpen && (
        <ColorSheet title={`Colour of ${area.name}`} color={goalColor(area)} onColor={(key) => void stoa.setGoalColor(area.id, key)} onClose={() => setColorOpen(false)} />
      )}
    </div>
  );
}
