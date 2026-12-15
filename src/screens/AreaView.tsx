import { useMemo, useState } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { Header } from "../components/Header";
import { ColorSheet } from "../components/ColorSheet";
import { TimeBreakdown } from "../components/TimeBreakdown";
import { COUNT_SCALE, type ChartGoal } from "../components/TimeChart";
import { goalHref, goalStyle } from "../format";
import { diagramModel } from "../goalDiagram";
import { withReachedMilestones } from "../goalModel";
import { allTimeCounts, milestoneEvents } from "../goalsReached";
import { PALETTE_KEYS, goalColor } from "../palette";
import { eventBuckets } from "../stats";
import { useStoa } from "../state";
import { localDate } from "../time";
import type { Goal, SubGoal } from "../types";

/** Goal colours: the area's own for the first, then the palette onward from it, so neighbours differ. */
export function goalSeries(area: Goal, goals: SubGoal[]): ChartGoal[] {
  const first = PALETTE_KEYS.indexOf(goalColor(area));
  return goals.map((h, i) => ({ id: h.id, name: h.name, color: PALETTE_KEYS[(first + i) % PALETTE_KEYS.length] }));
}

/**
 * One area (`#/goals/<area id>`), laid out as the Goals tab over its active goals: the area's name and
 * colour dot left of its milestones reached, the chart with its range (kept per area), and one row per
 * goal with its milestones reached out of all and its nearest dated step; a tap opens the goal's diagram,
 * its eye hides or shows its line. Then the parked and archived goals.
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
  const allTime = useMemo(() => allTimeCounts(events), [events]);
  const { size, buckets } = useMemo(() => eventBuckets(events, view, new Date()), [events, view]);

  if (!area) {
    return (
      <div>
        <Header title="Goals" />
        <p className="muted">This area does not exist.</p>
        <a href="#/goals">Back to goals</a>
      </div>
    );
  }

  const open = (h: SubGoal) => (location.hash = goalHref(area.id, h.id));
  const listed = goals.filter((h) => !h.archived && h.status !== "parked");
  const parked = goals.filter((h) => !h.archived && h.status === "parked");
  const archived = goals.filter((h) => h.archived);
  const series = goalSeries(area, listed);
  const today = localDate(new Date());
  const notes = Object.fromEntries(
    listed.map((h) => {
      const all = reachedConfig.milestones.filter((m) => m.subGoal === h.id);
      const upcoming = diagramModel(config, checks, h.id, today).upcoming;
      const parts = [`${all.filter((m) => m.done).length}/${all.length} reached`, upcoming && `${upcoming.step.label} · ${upcoming.when}`];
      return [h.id, parts.filter(Boolean).join(" · ")];
    }),
  );

  return (
    <div style={goalStyle(area)}>
      <Header title="Goals">
        <a className="link back" href="#/goals">
          ‹ Goals
        </a>
      </Header>

      {area.archived ? (
        <section className="card">
          <p className="muted">This area is archived. Its milestones still count in your totals.</p>
          <button onClick={() => void stoa.setGoalArchived(area.id, false)}>Restore</button>
        </section>
      ) : (
        <>
          <TotalLine count={events.length}>
            <h2>{area.name}</h2>
            <button type="button" className="color-dot" aria-label={`Colour of ${area.name}`} onClick={() => setColorOpen(true)} />
          </TotalLine>
          {series.length === 0 ? (
            <p className="muted">No goals yet. The daily check-in creates them.</p>
          ) : !buckets.length ? (
            <>
              <p className="muted">No milestone reached in this area yet.</p>
              <ul className="list">
                {listed.map((h) => (
                  <li key={h.id} className="row">
                    <a href={goalHref(area.id, h.id)}>{h.name}</a>
                    <span className="muted">{notes[h.id]}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <TimeBreakdown
              prefs={prefs} chart={areaId} series={series} buckets={buckets} size={size} allTime={allTime} noun="Goal" scale={COUNT_SCALE} notes={notes}
              hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))}
              onOpen={(s) => open(listed.find((h) => h.id === s.id)!)}
            />
          )}
        </>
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
