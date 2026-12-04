import { useMemo, useState } from "react";
import { GoalChips, RangeButtons, TotalLine, toggled, useChartPrefs, visibleGoals, VIEW_SPANS } from "../components/ChartControls";
import { GoalLines } from "../components/GoalLines";
import { Header } from "../components/Header";
import { BackIcon } from "../components/Icons";
import { ItemMenu } from "../components/ItemMenu";
import { bucketLabel, type ChartGoal } from "../components/TimeChart";
import { goalStyle } from "../format";
import { PALETTE_KEYS, goalColor } from "../palette";
import { goalStats, viewBuckets } from "../stats";
import { useStoa } from "../state";
import { formatDuration } from "../time";
import type { Goal, SubGoal } from "../types";
import { NOW_WORDS, WatchRow, runningTotals } from "./Goals";

/** Sub-goal colours: the goal's own for the first, then the palette onward from it, so neighbours differ. */
export function subGoalSeries(goal: Goal, subGoals: SubGoal[]): ChartGoal[] {
  const first = PALETTE_KEYS.indexOf(goalColor(goal));
  return subGoals.map((h, i) => ({ id: h.id, name: h.name, color: PALETTE_KEYS[(first + i) % PALETTE_KEYS.length] }));
}

/**
 * One goal, laid out as the Goals tab over its sub-goals: the goal's all-time total, the range buttons
 * (shared), running totals per sub-goal with chips that hide or show them, and a watchlist row per shown
 * sub-goal (a tap opens its menu). Then the archived sub-goals.
 */
export function GoalDetail({ goalId }: { goalId: string }) {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const goal = config.goals.find((g) => g.id === goalId);
  const [menu, setMenu] = useState<"goal" | SubGoal | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<number | null>(null);
  const { range: view, setRange } = useChartPrefs();
  const subGoals = useMemo(() => config.subGoals.filter((h) => h.goal === goalId), [config.subGoals, goalId]);
  const goalEntries = useMemo(() => {
    const ids = new Set(subGoals.map((h) => h.id));
    return entries.filter((e) => ids.has(e.subGoal));
  }, [entries, subGoals]);
  // The same views as Time and Goals, over this goal's sessions, by sub-goal.
  const { size, buckets } = useMemo(() => viewBuckets(config, goalEntries, view, new Date(), "subGoal"), [config, goalEntries, view]);
  const totals = useMemo(() => runningTotals(buckets, subGoals.map((h) => h.id)), [buckets, subGoals]);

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
  const stats = goalStats(config, entries, new Date()).find((s) => s.goal === goal.id);
  // Active sub-goals in their order, and an archived one only while it has time, as goalStats lists them.
  const listed = new Set(stats?.subGoals.filter((s) => !subGoals.find((h) => h.id === s.subGoal)!.archived).map((s) => s.subGoal));
  const series = subGoalSeries(goal, subGoals).filter((s) => listed.has(s.id));
  const shown = visibleGoals(series, hidden);
  const allTime = new Map(stats?.subGoals.map((s) => [s.subGoal, s.allTimeMs]));

  const last = buckets.length - 1;
  const at = selected !== null && selected <= last ? selected : last;
  const words = NOW_WORDS[size];
  const stepLabel = at === last || at < 0 ? words[0] : bucketLabel(buckets[at].start, size);
  const beforeLabel = at === last ? words[1] : at > 0 ? bucketLabel(buckets[at - 1].start, size) : "before";
  const msAt = (id: string, i: number) => (i >= 0 ? (buckets[i]?.byGoal[id] ?? 0) : 0);
  const totalAt = (id: string, i: number) => (i >= 0 ? (totals[id]?.[i] ?? 0) : 0);
  const span = at === last || at < 0 ? VIEW_SPANS[view] : `${VIEW_SPANS[view]}, up to ${bucketLabel(buckets[at].start, size)}`;
  const rows = shown
    .map((s, rank) => ({ series: s, rank, total: totalAt(s.id, at), step: msAt(s.id, at), before: msAt(s.id, at - 1) }))
    .sort((a, b) => b.total - a.total || a.rank - b.rank);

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

      {!stats ? (
        <section className="card">
          <p className="muted">This goal is archived. Its time still counts in your totals.</p>
          <button onClick={() => void stoa.setGoalArchived(goal.id, false)}>Restore</button>
        </section>
      ) : (
        <>
          <TotalLine ms={stats.allTimeMs} />
          {buckets.length > 0 && series.length > 0 && (
            <>
              <RangeButtons range={view} onPick={(r) => { setRange(r); setSelected(null); }} />
              <div className="card">
                <GoalLines
                  buckets={buckets} totals={totals} goals={shown} range={size} selected={at}
                  onSelect={(i) => setSelected(i === at && i !== last ? null : i)}
                  label={`Total time by sub-goal, ${VIEW_SPANS[view].toLowerCase()}: ${shown.map((s) => `${s.name} ${formatDuration(totalAt(s.id, at))}`).join(", ")}`}
                />
                <GoalChips goals={series} hidden={hidden} onToggle={(id) => setHidden(toggled(hidden, id, series))} />
              </div>
            </>
          )}
          {series.length === 0 ? (
            <p className="muted">No sub-goals yet. The daily check-in creates them.</p>
          ) : (
            <div className="watchlist" aria-live="polite">
              <div className="readout-head">
                <strong>{span}</strong>
                <span className="muted small">added {stepLabel}</span>
              </div>
              <ul>
                {rows.map((r) => (
                  <WatchRow key={r.series.id} item={r.series} meta={<>{formatDuration(allTime.get(r.series.id) ?? 0)} all time</>}
                            total={r.total} step={r.step} before={r.before} span={span} stepLabel={stepLabel} beforeLabel={beforeLabel}
                            onMenu={() => setMenu(subGoals.find((h) => h.id === r.series.id) ?? null)} />
                ))}
              </ul>
            </div>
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
