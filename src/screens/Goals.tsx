import { useRef, useState, type CSSProperties } from "react";
import { Header } from "../components/Header";
import { ItemMenu } from "../components/ItemMenu";
import { Trend } from "../components/Trend";
import { daysAgoText, goalStyle } from "../format";
import { PALETTE, goalColor } from "../palette";
import { goalStats, type GoalStats } from "../stats";
import { useStoa } from "../state";
import { formatDuration } from "../time";
import type { Goal } from "../types";
import { GoalDetail } from "./GoalDetail";

const LONG_PRESS_MS = 500;

/** The Goals tab: the goal list, or the detail of the goal in the URL (`#/goals/<id>`). */
export function GoalsScreen({ goalId }: { goalId?: string }) {
  return goalId ? <GoalDetail key={goalId} goalId={goalId} /> : <GoalList />;
}

/**
 * Goals as a bar chart ordered by time this week: per goal a bar for this week and a thin one for last
 * week, with the trend and the all-time total. Goal chips hide or show a goal's row; the scale follows
 * the goals shown, so the longest shown bar fills the width.
 */
function GoalList() {
  const stoa = useStoa();
  const { config, entries } = stoa;
  const [menuFor, setMenuFor] = useState<Goal | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const stats = goalStats(config, entries, new Date());
  const archived = config.goals.filter((g) => g.archived);
  const goalOf = (id: string) => config.goals.find((g) => g.id === id)!;
  const shown = stats.filter((s) => !hidden.has(s.goal));
  const max = Math.max(1, ...shown.flatMap((s) => [s.weekMs, s.lastWeekMs]));

  /** Shows or hides a goal's row; the last goal shown stays. */
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else if (shown.length > 1) next.add(id);
    setHidden(next);
  };

  return (
    <div>
      <Header title="Goals" />
      {stats.length === 0 && <p className="muted">No goals yet. The daily check-in creates them.</p>}
      {stats.length > 0 && (
        <>
          <div className="goal-chips" role="group" aria-label="Goals in the chart">
            {stats.map((s) => {
              const g = goalOf(s.goal);
              const on = !hidden.has(g.id);
              return (
                <button key={g.id} type="button" className={on ? "chip on" : "chip"} aria-pressed={on} onClick={() => toggle(g.id)}
                        style={{ "--goal": PALETTE[goalColor(g)] } as CSSProperties}>
                  <span className="swatch" aria-hidden="true" />{g.name}
                </button>
              );
            })}
          </div>
          <div className="card goal-chart">
            <ul>
              {shown.map((s) => {
                const goal = goalOf(s.goal);
                return <GoalCard key={goal.id} goal={goal} stats={s} max={max} onMenu={() => setMenuFor(goal)} />;
              })}
            </ul>
            <p className="goal-chart-key muted small">
              <span className="key-week" aria-hidden="true" /> this week <span className="key-last" aria-hidden="true" /> last week
            </p>
          </div>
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

/** The share of the chart width a time takes, at least a sliver when there is any time. */
const barStyle = (ms: number, max: number): CSSProperties => ({ width: `${(ms / max) * 100}%`, minWidth: ms > 0 ? 3 : 0 });

/** One goal row of the chart. A tap opens the detail; a long press (or right click) opens the goal's menu. */
function GoalCard({ goal, stats, max, onMenu }: { goal: Goal; stats: GoalStats; max: number; onMenu: () => void }) {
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
        <div className="row">
          <span className="goal-title">{goal.name}</span>
          {stats.neglected && <span className="neglected">Neglected</span>}
        </div>
        <div className="goal-bars" aria-hidden="true">
          <span className="bar-week" style={barStyle(stats.weekMs, max)} />
          <span className="bar-last" style={barStyle(stats.lastWeekMs, max)} />
        </div>
        <div className="goal-week">
          {formatDuration(stats.weekMs)} <span className="muted">this week · {formatDuration(stats.lastWeekMs)} last week</span>
          <Trend now={stats.weekMs} before={stats.lastWeekMs} />
        </div>
        <div className="goal-meta muted">
          <span>{formatDuration(stats.allTimeMs)} all time</span>
          {stats.neglected && <span>{daysAgoText(stats.lastSpentDaysAgo)}</span>}
        </div>
      </a>
    </li>
  );
}

