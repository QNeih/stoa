import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Header } from "../components/Header";
import { ArchiveIcon, CalendarIcon, CheckIcon, ClockIcon, FlameIcon, LoopIcon, OpenIcon, PenIcon } from "../components/Icons";
import { MonthSheet } from "../components/MonthSheet";
import { activeGoals, goalStyle, weekdayDate } from "../format";
import { isRequestingToken } from "../googleAuth";
import { routineDue, standingChecksOn } from "../results";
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

const NONE = "–";

function Stat({ kind, label, icon, children }: { kind: string; label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <span className={`stat ${kind}`} role="img" aria-label={label} title={label}>
      {icon}
      {children}
    </span>
  );
}

function Stats({ stats, aim }: { stats: RoutineStats; aim: number }) {
  const onTime = stats.onTime === null ? NONE : `${Math.round(stats.onTime * 100)}%`;
  const [mark, trendLabel] = stats.trend ? TREND_MARK[stats.trend] : ["", ""];
  const rhythm = stats.rhythm === null ? NONE : String(Math.round(stats.rhythm * 10) / 10);
  return (
    <div className="routine-stats small">
      <Stat kind="streak" label={`Streak ${stats.streak}`} icon={<FlameIcon />}>
        {stats.streak}
      </Stat>
      <Stat kind="ontime" label={stats.onTime === null ? "On time: no data yet" : [`${onTime} on time`, trendLabel].filter(Boolean).join(", ")} icon={<ClockIcon />}>
        {onTime} {mark}
      </Stat>
      <Stat kind="rhythm" label={stats.rhythm === null ? `Aim every ${aim} days` : `Every ${rhythm} days, aim ${aim}`} icon={<LoopIcon />}>
        {rhythm} / {aim} d
      </Stat>
      <Sparkline values={stats.intervals} />
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <svg className="spark" width={60} height={20} aria-hidden="true" />;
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

function useDayUntilReturn(): [string | null, (day: string | null) => void] {
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => {
    let hiddenBySignIn = false;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenBySignIn = isRequestingToken();
      else if (!hiddenBySignIn) setDay(null);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  return [day, setDay];
}

function DayButton({ pastDay, onOpen }: { pastDay: string | null; onOpen: () => void }) {
  const text = pastDay ? weekdayDate(pastDay) : "Today";
  return (
    <button type="button" className={pastDay ? "day-button past" : "day-button"} aria-label={`${text}, pick a day`} onClick={onOpen}>
      <CalendarIcon />
      {text}
    </button>
  );
}

/**
 * Every active routine, in two clusters, Open (due) and Done (checked within its interval), each grouped by area in rank order: a checkbox that checks and undoes in one tap, its streak, the
 * on-time share over 90 days with a trend arrow, the real rhythm against the aim and a sparkline of
 * intervals. Routines are added, edited and archived here.
 */
export function RoutinesScreen() {
  const { config, checks, checkResult, uncheckResult, addRoutine, updateRoutine, setRoutineArchived } = useStoa();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [pastDay, setPastDay] = useDayUntilReturn();
  const [picking, setPicking] = useState(false);
  const today = localDate(new Date());
  const day = pastDay ?? today;
  const areas = activeGoals(config);
  const areaOf = (r: Result): Goal | undefined => config.goals.find((g) => g.id === r.goal);
  const rank = (r: Result) => areaOf(r)?.rank ?? Infinity;

  const routines = visibleRoutines(config).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const byArea = (items: Result[]) => {
    const groups: { area: Goal | undefined; items: Result[] }[] = [];
    for (const r of items) {
      const area = areaOf(r);
      const last = groups.at(-1);
      if (last && last.area?.id === area?.id) last.items.push(r);
      else groups.push({ area, items: [r] });
    }
    return groups;
  };
  const clusters = [
    { name: "Open", icon: <OpenIcon />, groups: byArea(routines.filter((r) => routineDue(r, checks, day))) },
    { name: "Done", icon: <CheckIcon />, groups: byArea(routines.filter((r) => !routineDue(r, checks, day))) },
  ].filter((c) => c.groups.length);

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
      <Header title="Routines">
        <DayButton pastDay={pastDay} onOpen={() => setPicking(true)} />
      </Header>
      {clusters.map(({ name, icon, groups }) => (
        <section key={name} className={`routine-cluster ${name.toLowerCase()}`} aria-label={name}>
          <h2 className="cluster-head">
            {icon}
            {name}
          </h2>
          {groups.map(({ area, items }) => (
            <section key={area?.id ?? ""} className="routine-group" style={area ? goalStyle(area) : noGoalStyle}>
              <h2 className="routine-area">{area?.name ?? "No area"}</h2>
              <ul className="result-list">
                {items.map((r) => {
                  const stats = routineStats(r, checks, today);
                  const checked = standingChecksOn(checks, r.id, day).length > 0;
                  return (
                    <li key={r.id} className="result routine-card">
                      <div className="routine-head">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={checked ? `Undo ${r.name}` : `Check ${r.name}`}
                            onChange={() => void (checked ? uncheckResult(r.id, day) : checkResult(r.id, pastDay ?? localDate(new Date())))}
                          />
                          <div className="result-body">
                            <span className="result-name">{r.name}</span>
                          </div>
                        </label>
                        <button type="button" className="icon-button" aria-label={`Edit ${r.name}`} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                          <PenIcon />
                        </button>
                      </div>
                      <Stats stats={stats} aim={r.every_days} />
                      {editing === r.id && form(r)}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {!routines.length && editing !== "new" && <p className="muted">No routines yet.</p>}
      {editing === "new" ? form() : (
        <button type="button" className="add-routine" onClick={() => setEditing("new")}>
          Add routine
        </button>
      )}
      {picking && (
        <MonthSheet day={day} today={today} onPick={(picked) => setPastDay(picked === today ? null : picked)} onClose={() => setPicking(false)} />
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
