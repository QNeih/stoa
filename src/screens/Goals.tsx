import { useMemo, useRef, useState } from "react";
import { GoalChips, RangeButtons, TotalLine, toggled, useChartPrefs, visibleGoals } from "../components/ChartControls";
import { GoalLines } from "../components/GoalLines";
import { Header } from "../components/Header";
import { ItemMenu } from "../components/ItemMenu";
import { bucketLabel } from "../components/TimeChart";
import { Trend, changeText } from "../components/Trend";
import { daysAgoText, goalStyle } from "../format";
import { goalColor } from "../palette";
import { goalStats, rangesWithData, timeBuckets, type GoalStats, type Range } from "../stats";
import { useStoa } from "../state";
import { formatDuration } from "../time";
import type { Goal } from "../types";
import { GoalDetail } from "./GoalDetail";

const LONG_PRESS_MS = 500;

/** The Goals tab: the goal list, or the detail of the goal in the URL (`#/goals/<id>`). */
export function GoalsScreen({ goalId }: { goalId?: string }) {
  return goalId ? <GoalDetail key={goalId} goalId={goalId} /> : <GoalList />;
}

const NOW_WORDS: Record<Range, [string, string]> = {
  day: ["today", "yesterday"],
  week: ["this week", "last week"],
  month: ["this month", "last month"],
  year: ["this year", "last year"],
};

/**
 * Goals compared like stocks: a line per goal through its time per day, week, month or year, with the
 * same range buttons and goal chips as the Time tab (shared with it). Below, a watchlist row per shown
 * goal: its time in the selected period (the current one until a point is tapped) and the change
 * against the period before, the all-time total and the neglected marker.
 */
function GoalList() {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const [menuFor, setMenuFor] = useState<Goal | null>(null);
  const { range: picked, setRange, hidden, setHidden } = useChartPrefs();
  const [selected, setSelected] = useState<number | null>(null);
  const now = new Date();
  const stats = goalStats(config, entries, now);
  const archived = config.goals.filter((g) => g.archived);
  const goalOf = (id: string) => config.goals.find((g) => g.id === id)!;

  const available = rangesWithData(entries, now);
  const range = available.includes(picked) ? picked : (available[0] ?? null);
  const buckets = useMemo(() => timeBuckets(config, entries, range ?? "week", new Date()), [config, entries, range]);
  const total = useMemo(
    () => timeBuckets(config, entries, "year", new Date(), Infinity).reduce((n, b) => n + b.totalMs, 0),
    [config, entries],
  );
  const last = buckets.length - 1;
  const at = selected !== null && selected <= last ? selected : last;
  const words = NOW_WORDS[range ?? "week"];
  const nowLabel = at === last ? words[0] : bucketLabel(buckets[at].start, range ?? "week");
  const beforeLabel = at === last ? words[1] : at > 0 ? bucketLabel(buckets[at - 1].start, range ?? "week") : "before";
  const msAt = (goal: string, i: number) => (i >= 0 ? (buckets[i]?.byGoal[goal] ?? 0) : 0);

  // Rank order, as on the Time tab, so each chip sits in the same place on both.
  const goals = stats.map((s) => goalOf(s.goal)).sort((a, b) => a.rank - b.rank);
  const shown = visibleGoals(goals, hidden);
  const shownIds = new Set(shown.map((g) => g.id));
  const rows = stats
    .filter((s) => shownIds.has(s.goal))
    .map((s) => ({ stats: s, now: msAt(s.goal, at), before: msAt(s.goal, at - 1) }))
    .sort((a, b) => b.now - a.now || goalOf(a.stats.goal).rank - goalOf(b.stats.goal).rank);
  const toggle = (id: string) => setHidden(toggled(hidden, id, goals));

  return (
    <div>
      <Header title="Goals" />
      {stats.length === 0 && <p className="muted">No goals yet. The daily check-in creates them.</p>}
      {stats.length > 0 && range && (
        <>
          <TotalLine ms={total} />
          <RangeButtons available={available} range={range} onPick={(r) => { setRange(r); setSelected(null); }} />
          <div className="card">
            <GoalLines
              buckets={buckets} goals={shown} range={range} selected={at} onSelect={(i) => setSelected(i === at && i !== last ? null : i)}
              label={`Time per ${range} by goal, ${shown.map((g) => `${g.name} ${formatDuration(msAt(g.id, at))} ${nowLabel}`).join(", ")}`}
            />
            <GoalChips goals={goals} hidden={hidden} onToggle={toggle} />
          </div>
        </>
      )}
      {stats.length > 0 && (
        <div className="watchlist" aria-live="polite">
          <div className="readout-head">
            <strong>{nowLabel === words[0] ? nowLabel[0].toUpperCase() + nowLabel.slice(1) : nowLabel}</strong>
            <span className="muted small">vs {beforeLabel}</span>
          </div>
          <ul>
            {rows.map((r) => {
              const goal = goalOf(r.stats.goal);
              return (
                <GoalCard key={goal.id} goal={goal} stats={r.stats} now={r.now} before={r.before}
                          nowLabel={nowLabel} beforeLabel={beforeLabel} onMenu={() => setMenuFor(goal)} />
              );
            })}
          </ul>
        </div>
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
      {menuFor && (
        <ItemMenu
          title={menuFor.name}
          name={menuFor.name}
          color={goalColor(menuFor)}
          onRename={(name) => void stoa.renameGoal(menuFor.id, name)}
          onColor={(key) => void stoa.setGoalColor(menuFor.id, key)}
          onArchive={() => void stoa.setGoalArchived(menuFor.id, true)}
          onClose={() => setMenuFor(null)}
        />
      )}
    </div>
  );
}


/** One goal row of the watchlist. A tap opens the detail; a long press (or right click) opens the goal's menu. */
function GoalCard({ goal, stats, now, before, nowLabel, beforeLabel, onMenu }: {
  goal: Goal; stats: GoalStats; now: number; before: number; nowLabel: string; beforeLabel: string; onMenu: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pressed = useRef(false);
  const cancel = () => clearTimeout(timer.current);

  return (
    <li>
      <a
        className="goal-card"
        href={`#/goals/${goal.id}`}
        style={goalStyle(goal)}
        onPointerDown={() => {
          pressed.current = false;
          timer.current = setTimeout(() => {
            pressed.current = true;
            onMenu();
          }, LONG_PRESS_MS);
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => {
          e.preventDefault();
          cancel();
          pressed.current = true;
          onMenu();
        }}
        onClick={(e) => {
          // The press that opened the menu must not also open the detail.
          if (pressed.current) e.preventDefault();
          pressed.current = false;
        }}
      >
        <span className="swatch" aria-hidden="true" />
        <span className="goal-head">
          <span className="goal-title">{goal.name}</span>
          {stats.neglected && <span className="neglected">Neglected</span>}
        </span>
        <span className="goal-week">
          {formatDuration(now)} <span className="sr-only">{nowLabel}</span>
        </span>
        <span className="goal-meta muted">
          {formatDuration(stats.allTimeMs)} all time{stats.neglected && <> · {daysAgoText(stats.lastSpentDaysAgo)}</>}
        </span>
        <span className="goal-change">
          <Trend now={now} before={before} than={beforeLabel} />
          <span className="pct">{changeText(now, before)}</span>
        </span>
      </a>
    </li>
  );
}
