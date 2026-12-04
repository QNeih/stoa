import { useMemo, useRef, useState, type ReactNode } from "react";
import { GoalChips, RangeButtons, TotalLine, toggled, useChartPrefs, visibleGoals, VIEW_SPANS } from "../components/ChartControls";
import { GoalLines } from "../components/GoalLines";
import { Header } from "../components/Header";
import { ItemMenu } from "../components/ItemMenu";
import { bucketLabel } from "../components/TimeChart";
import { Trend } from "../components/Trend";
import { daysAgoText, goalStyle } from "../format";
import { goalColor } from "../palette";
import { goalStats, timeBuckets, viewBuckets, type Bucket, type Unit } from "../stats";
import { useStoa } from "../state";
import { formatDuration } from "../time";
import type { Goal } from "../types";
import { GoalDetail } from "./GoalDetail";

const LONG_PRESS_MS = 500;

/** The Goals tab: the goal list, or the detail of the goal in the URL (`#/goals/<id>`). */
export function GoalsScreen({ goalId }: { goalId?: string }) {
  return goalId ? <GoalDetail key={goalId} goalId={goalId} /> : <GoalList />;
}

export const NOW_WORDS: Record<Unit, [string, string]> = {
  hour: ["this hour", "the hour before"],
  day: ["today", "yesterday"],
  week: ["this week", "last week"],
  month: ["this month", "last month"],
  year: ["this year", "last year"],
};

/** Running total of time per goal through each bucket: `out[goal][i]` is the time in buckets 0..i. */
export function runningTotals(buckets: Bucket[], goals: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const g of goals) {
    let sum = 0;
    out[g] = buckets.map((b) => (sum += b.byGoal[g] ?? 0));
  }
  return out;
}

/**
 * Goals compared like stocks: x is time, y the running total of time on each goal since the start of
 * the view, with the same range buttons and goal chips as the Time tab (shared with it). Below, a
 * watchlist row per shown goal: its total up to the selected point (the latest until one is tapped),
 * what the last step added with a trend against the step before, the all-time total and the neglected marker.
 */
function GoalList() {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const [menuFor, setMenuFor] = useState<Goal | null>(null);
  const { range: view, setRange, hidden, setHidden } = useChartPrefs();
  const [selected, setSelected] = useState<number | null>(null);
  const now = new Date();
  const stats = goalStats(config, entries, now);
  const archived = config.goals.filter((g) => g.archived);
  const goalOf = (id: string) => config.goals.find((g) => g.id === id)!;

  const { size, buckets } = useMemo(() => viewBuckets(config, entries, view, new Date()), [config, entries, view]);
  const total = useMemo(
    () => timeBuckets(config, entries, "year", new Date(), Infinity).reduce((n, b) => n + b.totalMs, 0),
    [config, entries],
  );
  const totals = useMemo(() => runningTotals(buckets, config.goals.map((g) => g.id)), [buckets, config.goals]);
  const last = buckets.length - 1;
  const at = selected !== null && selected <= last ? selected : last;
  const words = NOW_WORDS[size];
  const stepLabel = at === last ? words[0] : at >= 0 ? bucketLabel(buckets[at].start, size) : words[0];
  const beforeLabel = at === last ? words[1] : at > 0 ? bucketLabel(buckets[at - 1].start, size) : "before";
  const msAt = (goal: string, i: number) => (i >= 0 ? (buckets[i]?.byGoal[goal] ?? 0) : 0);
  const totalAt = (goal: string, i: number) => (i >= 0 ? (totals[goal]?.[i] ?? 0) : 0);
  const span = at === last || at < 0 ? VIEW_SPANS[view] : `${VIEW_SPANS[view]}, up to ${bucketLabel(buckets[at].start, size)}`;

  // Rank order, as on the Time tab, so each chip sits in the same place on both.
  const goals = stats.map((s) => goalOf(s.goal)).sort((a, b) => a.rank - b.rank);
  const shown = visibleGoals(goals, hidden);
  const shownIds = new Set(shown.map((g) => g.id));
  const rows = stats
    .filter((s) => shownIds.has(s.goal))
    .map((s) => ({ stats: s, total: totalAt(s.goal, at), step: msAt(s.goal, at), before: msAt(s.goal, at - 1) }))
    .sort((a, b) => b.total - a.total || goalOf(a.stats.goal).rank - goalOf(b.stats.goal).rank);
  const toggle = (id: string) => setHidden(toggled(hidden, id, goals));

  return (
    <div>
      <Header title="Goals" />
      {stats.length === 0 && <p className="muted">No goals yet. The daily check-in creates them.</p>}
      {stats.length > 0 && buckets.length > 0 && (
        <>
          <TotalLine ms={total} />
          <RangeButtons range={view} onPick={(r) => { setRange(r); setSelected(null); }} />
          <div className="card">
            <GoalLines
              buckets={buckets} totals={totals} goals={shown} range={size} selected={at} onSelect={(i) => setSelected(i === at && i !== last ? null : i)}
              label={`Total time by goal, ${VIEW_SPANS[view].toLowerCase()}: ${shown.map((g) => `${g.name} ${formatDuration(totalAt(g.id, at))}`).join(", ")}`}
            />
            <GoalChips goals={goals} hidden={hidden} onToggle={toggle} />
          </div>
        </>
      )}
      {stats.length > 0 && (
        <div className="watchlist" aria-live="polite">
          <div className="readout-head">
            <strong>{span}</strong>
            <span className="muted small">added {stepLabel}</span>
          </div>
          <ul>
            {rows.map((r) => {
              const goal = goalOf(r.stats.goal);
              return (
                <WatchRow key={goal.id} item={goal} href={`#/goals/${goal.id}`} neglected={r.stats.neglected}
                          meta={<>{formatDuration(r.stats.allTimeMs)} all time{r.stats.neglected && <> · {daysAgoText(r.stats.lastSpentDaysAgo)}</>}</>}
                          total={r.total} step={r.step} before={r.before}
                          span={span} stepLabel={stepLabel} beforeLabel={beforeLabel} onMenu={() => setMenuFor(goal)} />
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


/**
 * One row of the watchlist: a goal on the Goals tab, a sub-goal on the goal detail. With `href` a tap
 * opens it and a long press (or right click) opens its menu; without one (a sub-goal has no page) a tap
 * opens the menu.
 */
export function WatchRow({ item, href, neglected = false, meta, total, step, before, span, stepLabel, beforeLabel, onMenu }: {
  item: Pick<Goal, "id" | "name" | "color">; href?: string; neglected?: boolean; meta: ReactNode;
  total: number; step: number; before: number; span: string; stepLabel: string; beforeLabel: string; onMenu: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pressed = useRef(false);
  const cancel = () => clearTimeout(timer.current);

  const body = (
    <>
      <span className="swatch" aria-hidden="true" />
      <span className="goal-head">
        <span className="goal-title">{item.name}</span>
        {neglected && <span className="neglected">Neglected</span>}
      </span>
      <span className="goal-week">
        {formatDuration(total)} <span className="sr-only">{span}</span>
      </span>
      <span className="goal-meta muted">{meta}</span>
      <span className="goal-change">
        <Trend now={step} before={before} than={beforeLabel} />
        <span className="step">+{formatDuration(step)} <span className="sr-only">{stepLabel}</span></span>
      </span>
    </>
  );

  if (!href) {
    return (
      <li>
        <button type="button" className="goal-card" style={goalStyle(item)} aria-haspopup="dialog" onClick={onMenu}>{body}</button>
      </li>
    );
  }
  return (
    <li>
      <a
        className="goal-card"
        href={href}
        style={goalStyle(item)}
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
        {body}
      </a>
    </li>
  );
}
