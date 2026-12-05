import { useMemo, useState } from "react";
import { TotalLine, toggled, useChartPrefs } from "../components/ChartControls";
import { Header } from "../components/Header";
import { BackIcon } from "../components/Icons";
import { ItemMenu } from "../components/ItemMenu";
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
 * One goal, laid out as the Goals tab over its sub-goals: the goal's all-time total, the range buttons
 * and chart type (shared), and the sub-goal list that hides or shows sub-goals (not kept); the menu at
 * the end of a row renames or archives the sub-goal. Then the archived sub-goals.
 */
export function GoalDetail({ goalId }: { goalId: string }) {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const goal = config.goals.find((g) => g.id === goalId);
  const [menu, setMenu] = useState<"goal" | SubGoal | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const prefs = useChartPrefs();
  const subGoals = useMemo(() => config.subGoals.filter((h) => h.goal === goalId), [config.subGoals, goalId]);
  const goalEntries = useMemo(() => {
    const ids = new Set(subGoals.map((h) => h.id));
    return entries.filter((e) => ids.has(e.subGoal));
  }, [entries, subGoals]);
  const allTime = useMemo(() => allTimeBy(config, goalEntries, new Date(), "subGoal"), [config, goalEntries]);
  // The same views as the Goals tab, over this goal's sessions, by sub-goal.
  const { size, buckets } = useMemo(() => viewBuckets(config, goalEntries, prefs.range, new Date(), "subGoal"), [config, goalEntries, prefs.range]);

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
      <Header title={goal.name}>
        <button className="icon" aria-label="Goal menu" onClick={() => setMenu("goal")}>
          ⋯
        </button>
      </Header>
      <a className="back" href="#/goals">
        <BackIcon />
        Back
      </a>

      {goal.archived ? (
        <section className="card">
          <p className="muted">This goal is archived. Its time still counts in your totals.</p>
          <button onClick={() => void stoa.setGoalArchived(goal.id, false)}>Restore</button>
        </section>
      ) : (
        <>
          <TotalLine ms={total} />
          {series.length === 0 ? (
            <p className="muted">No sub-goals yet. The daily check-in creates them.</p>
          ) : !buckets.length ? (
            <p className="muted">No time tracked on this goal yet.</p>
          ) : (
            <TimeBreakdown
              prefs={prefs} series={series} buckets={buckets} size={size} allTime={allTime} noun="Sub-goal"
              hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))}
              rowAction={(s) => (
                <button type="button" className="row-action" aria-label={`Menu for ${s.name}`}
                        onClick={() => setMenu(subGoals.find((h) => h.id === s.id) ?? null)}>⋯</button>
              )}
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

      {menu === "goal" && (
        <ItemMenu
          title={goal.name}
          name={goal.name}
          color={goalColor(goal)}
          onRename={(name) => void stoa.renameGoal(goal.id, name)}
          onColor={(key) => void stoa.setGoalColor(goal.id, key)}
          onArchive={() => {
            void stoa.setGoalArchived(goal.id, true);
            location.hash = "#/goals";
          }}
          onClose={() => setMenu(null)}
        />
      )}
      {menu && menu !== "goal" && (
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
