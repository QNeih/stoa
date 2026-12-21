import { useState, type CSSProperties } from "react";
import { Header } from "../components/Header";
import { ArchiveIcon, PenIcon } from "../components/Icons";
import { activeGoals, goalStyle } from "../format";
import { routineDue, standingChecks } from "../results";
import { routineStats, type RoutineStats, type Trend } from "../routines";
import { useStoa, type RoutineEdit } from "../state";
import { localDate } from "../time";
import type { Config, Goal, Result } from "../types";

const TREND_MARK: Record<Trend, [mark: string, label: string]> = { up: ["↑", "Trend up"], down: ["↓", "Trend down"], flat: ["→", "Trend flat"] };

const noGoalStyle = { "--goal": "var(--line)" } as CSSProperties;

/** Active routines: not archived, in an area that is not archived (or in none). */
function visibleRoutines(config: Config): Result[] {
  const gone = new Set(config.goals.filter((g) => g.archived).map((g) => g.id));
  return config.results.filter((r) => r.type === "routine" && !r.archived && !gone.has(r.goal));
}

/** "every 10 d, aim 7": the real rhythm against the aim; just the aim until two checks exist. */
function rhythmText(stats: RoutineStats, aim: number): string {
  return stats.rhythm === null ? `aim ${aim} d` : `every ${Math.round(stats.rhythm * 10) / 10} d, aim ${aim}`;
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const w = 60;
  const h = 20;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - (v / max) * (h - 4)}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Intervals">
      <polyline points={points} fill="none" stroke="var(--goal)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Every active routine, grouped under its area (in area rank order), due ones first within each area: a checkbox that checks and undoes in one tap, its streak, the
 * on-time share over 90 days with a trend arrow, the real rhythm against the aim and a sparkline of
 * intervals. Routines are added, edited and archived here.
 */
export function RoutinesScreen() {
  const { config, checks, checkResult, uncheckResult, addRoutine, updateRoutine, setRoutineArchived } = useStoa();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const today = localDate(new Date());
  const areas = activeGoals(config);
  const areaOf = (r: Result): Goal | undefined => config.goals.find((g) => g.id === r.goal);
  const rank = (r: Result) => areaOf(r)?.rank ?? Infinity;

  const routines = visibleRoutines(config)
    .map((r) => ({ r, due: routineDue(r, checks, today) }))
    .sort((a, b) => rank(a.r) - rank(b.r) || Number(b.due) - Number(a.due) || a.r.name.localeCompare(b.r.name));
  const groups: { area: Goal | undefined; items: typeof routines }[] = [];
  for (const item of routines) {
    const area = areaOf(item.r);
    const last = groups[groups.length - 1];
    if (last && last.area?.id === area?.id) last.items.push(item);
    else groups.push({ area, items: [item] });
  }

  const form = (r?: Result) => (
    <RoutineForm
      key={r?.id ?? "new"}
      initial={r ? { name: r.name, every_days: r.every_days, goal: r.goal } : { name: "", every_days: 1, goal: areas[0]?.id ?? "" }}
      areas={areas}
      onSave={(edit) => {
        setEditing(null);
        void (r ? updateRoutine(r.id, edit) : addRoutine(edit));
      }}
      onArchive={r ? () => (setEditing(null), void setRoutineArchived(r.id, true)) : undefined}
      onCancel={() => setEditing(null)}
    />
  );

  return (
    <div>
      <Header title="Routines" />
      {groups.map(({ area, items }) => (
        <section key={area?.id ?? ""} className="routine-group" style={area ? goalStyle(area) : noGoalStyle}>
          <h2 className="routine-area">{area?.name ?? "No area"}</h2>
          <ul className="result-list">
            {items.map(({ r, due }) => {
              const stats = routineStats(r, checks, today);
              const todays = standingChecks(checks, r.id).filter((c) => c.day === today);
              return (
                <li key={r.id} className={due ? "result routine-card due" : "result routine-card"}>
                  <div className="routine-head">
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={todays.length > 0}
                        aria-label={todays.length ? `Undo ${r.name}` : `Check ${r.name}`}
                        onChange={() => void (todays.length ? uncheckResult(todays[todays.length - 1].uid) : checkResult(r.id))}
                      />
                      <div className="result-body">
                        <span className="result-name">{r.name}</span>
                      </div>
                    </label>
                    <button type="button" className="icon-button" aria-label={`Edit ${r.name}`} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                      <PenIcon />
                    </button>
                  </div>
                  <div className="routine-stats small">
                    <span className="streak">Streak {stats.streak}</span>
                    {stats.onTime !== null && (
                      <span className="ontime">
                        {Math.round(stats.onTime * 100)}% on time
                        {stats.trend && (
                          <span className="trend" role="img" aria-label={TREND_MARK[stats.trend][1]}>
                            {" "}
                            {TREND_MARK[stats.trend][0]}
                          </span>
                        )}
                      </span>
                    )}
                    <span className="rhythm muted">{rhythmText(stats, r.every_days)}</span>
                    <Sparkline values={stats.intervals} />
                  </div>
                  {editing === r.id && form(r)}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!routines.length && editing !== "new" && <p className="muted">No routines yet.</p>}
      {editing === "new" ? form() : (
        <button type="button" className="add-routine" onClick={() => setEditing("new")}>
          Add routine
        </button>
      )}
    </div>
  );
}

function RoutineForm({
  initial,
  areas,
  onSave,
  onArchive,
  onCancel,
}: {
  initial: RoutineEdit;
  areas: Goal[];
  onSave: (edit: RoutineEdit) => void;
  onArchive?: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [every, setEvery] = useState(String(initial.every_days));
  const [goal, setGoal] = useState(initial.goal);
  const days = Math.floor(Number(every));
  const valid = name.trim() !== "" && days >= 1;
  return (
    <form
      className="stack routine-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ name, every_days: days, goal });
      }}
    >
      <label className="stack">
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="stack">
        Every N days
        <input type="number" min={1} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} />
      </label>
      <label className="stack">
        Area
        <select value={goal} onChange={(e) => setGoal(e.target.value)}>
          {!areas.some((g) => g.id === goal) && <option value={goal}>No area</option>}
          {areas.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button type="submit" className="primary" disabled={!valid}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        {onArchive && (
          <button type="button" onClick={onArchive}>
            <ArchiveIcon /> Archive
          </button>
        )}
      </div>
    </form>
  );
}
