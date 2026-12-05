import { useMemo, useState } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { Header } from "../components/Header";
import { ColorSheet, ItemMenu } from "../components/ItemMenu";
import { TimeBreakdown } from "../components/TimeBreakdown";
import type { ChartGoal } from "../components/TimeChart";
import { goalStyle } from "../format";
import { PALETTE_KEYS, goalColor } from "../palette";
import { allTimeBy, viewBuckets } from "../stats";
import { useStoa } from "../state";
import type { Goal, SubGoal } from "../types";

/** Sub-goal colours: the goal's own for the first, then the palette onward from it, so neighbours differ. */
export function subGoalSeries(goal: Goal, subGoals: SubGoal[]): ChartGoal[] {
  const first = PALETTE_KEYS.indexOf(goalColor(goal));
  return subGoals.map((h, i) => ({ id: h.id, name: h.name, color: PALETTE_KEYS[(first + i) % PALETTE_KEYS.length] }));
}

/**
 * One goal, laid out as the Goals tab over its sub-goals, under the same "Goals" top bar: the goal's name
 * and colour dot (tap to pick its colour) left of its all-time total, the chart with its range (kept per goal) and chart type
 * (shared), and the sub-goal list: a tap on a row opens the sub-goal's menu (rename, archive), its eye
 * hides or shows it (not kept). Then the archived sub-goals.
 */
export function GoalDetail({ goalId }: { goalId: string }) {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const goal = config.goals.find((g) => g.id === goalId);
  const [menu, setMenu] = useState<SubGoal | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const prefs = useChartPrefs();
  const subGoals = useMemo(() => config.subGoals.filter((h) => h.goal === goalId), [config.subGoals, goalId]);
  const goalEntries = useMemo(() => {
    const ids = new Set(subGoals.map((h) => h.id));
    return entries.filter((e) => ids.has(e.subGoal));
  }, [entries, subGoals]);
  const allTime = useMemo(() => allTimeBy(config, goalEntries, new Date(), "subGoal"), [config, goalEntries]);
  // The same views as the Goals tab, over this goal's sessions, by sub-goal.
  const { size, buckets } = useMemo(() => viewBuckets(config, goalEntries, prefs.rangeOf(goalId), new Date(), "subGoal"), [config, goalEntries, prefs.rangeOf(goalId)]);

  if (!goal) {
    return (
      <div>
        <Header title="Goal" />
        <p className="muted">This goal does not exist.</p>
        <a href="#/goals">Back to goals</a>
      </div>
    );
  }

  const archivedSubGoals = subGoals.filter((h) => h.archived);
  // Active sub-goals, and an archived one only while it has time in view, as goals on the Goals tab.
  const series = subGoalSeries(goal, subGoals).filter((s) => !subGoals.find((h) => h.id === s.id)!.archived || buckets.some((b) => b.byGoal[s.id]));
  const total = Object.values(allTime).reduce((n, ms) => n + ms, 0);

  return (
    <div style={goalStyle(goal)}>
      <Header title="Goals" />

      {goal.archived ? (
        <section className="card">
          <p className="muted">This goal is archived. Its time still counts in your totals.</p>
          <button onClick={() => void stoa.setGoalArchived(goal.id, false)}>Restore</button>
        </section>
      ) : (
        <>
          <TotalLine ms={total}>
            <h2>{goal.name}</h2>
            <button type="button" className="color-dot" aria-label={`Colour of ${goal.name}`} onClick={() => setColorOpen(true)} />
          </TotalLine>
          {series.length === 0 ? (
            <p className="muted">No sub-goals yet. The daily check-in creates them.</p>
          ) : !buckets.length ? (
            <p className="muted">No time tracked on this goal yet.</p>
          ) : (
            <TimeBreakdown
              prefs={prefs} chart={goalId} series={series} buckets={buckets} size={size} allTime={allTime} noun="Sub-goal"
              hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))}
              onOpen={(s) => setMenu(subGoals.find((h) => h.id === s.id) ?? null)}
            />
          )}
        </>
      )}

      {archivedSubGoals.length > 0 && (
        <section>
          <h2>Archived sub-goals</h2>
          <ul className="list">
            {archivedSubGoals.map((h) => (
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
        <ColorSheet title={`Colour of ${goal.name}`} color={goalColor(goal)} onColor={(key) => void stoa.setGoalColor(goal.id, key)} onClose={() => setColorOpen(false)} />
      )}
      {menu && (
        <ItemMenu
          title={menu.name}
          name={menu.name}
          onRename={(name) => void stoa.renameSubGoal(menu.id, name)}
          onArchive={() => void stoa.setSubGoalArchived(menu.id, true)}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
