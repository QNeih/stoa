import { useState, type CSSProperties, type ReactNode } from "react";
import { Header } from "../components/Header";
import { ChevronIcon } from "../components/Icons";
import { activeGoals } from "../format";
import { PALETTE, goalColor } from "../palette";
import { doneResults, inDoneWindow, isKeyResult, keyResultCount, openResults, type DoneResult } from "../results";
import { useStoa } from "../state";
import { weekMs } from "../stats";
import { daysBetween, localDate, parseLocalDate } from "../time";
import { timerSession } from "../today";
import type { Config, Goal, Result } from "../types";

/** Results that show: not archived, on a sub-goal that is not archived, of a goal that is not archived. */
function visibleResults(config: Config): Result[] {
  const goals = new Set(activeGoals(config).map((g) => g.id));
  const subGoals = new Set(config.subGoals.filter((h) => !h.archived && goals.has(h.goal)).map((h) => h.id));
  return config.results.filter((r) => !r.archived && subGoals.has(r.subGoal));
}

const goalStyle = (goal: Goal) => ({ "--goal": PALETTE[goalColor(goal)] }) as CSSProperties;

/** "Today", "Yesterday", or a short date such as "Sat 21 Nov". */
function dayText(day: string, today: string): string {
  const ago = daysBetween(day, today);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return parseLocalDate(day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** Rows in order: goals by rank, then sub-goals in config order. Each row gets its goal's colour and a "Goal · Sub-goal" line. */
function ordered<T>(config: Config, items: T[], subGoalOf: (t: T) => string): { key: string; item: T; goal: Goal; path: string }[] {
  return activeGoals(config).flatMap((goal) =>
    config.subGoals
      .filter((h) => h.goal === goal.id)
      .flatMap((h) =>
        items.filter((t) => subGoalOf(t) === h.id).map((item, i) => ({ key: `${h.id}:${i}`, item, goal, path: `${goal.name} · ${h.name}` })),
      ),
  );
}

/** "Daily" or "Every N days" for a routine. */
const everyText = (days: number) => (days === 1 ? "Daily" : `Every ${days} days`);

/** A key result's progress: "4 / 24", then its window ("in 30 days") and deadline ("by 31 Jan") if any. */
function progressText(r: Result, count: number, today: string): string {
  const parts = [`${count} / ${r.target}`];
  if (r.every_days) parts.push(`in ${r.every_days} days`);
  if (r.due) {
    const due = parseLocalDate(r.due);
    const year = r.due.slice(0, 4) !== today.slice(0, 4);
    parts.push(`by ${due.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) })}`);
  }
  return parts.join(" · ");
}

/** Hours with two decimals, as on Goals: "3.25". */
const hours = (ms: number) => (ms / 3_600_000).toFixed(2);

/**
 * The one place where results are checked and unchecked. Key results come first: each with its count
 * towards its target (a check adds one, with an optional note), and each goal's time this week against
 * its weekly cap. Open results follow: manual ones with a checkbox (checking offers an optional note),
 * routines that are due with a checkbox that checks in one tap. The done list below holds the last 7
 * days of standing checks (manual ones and key results with "Add another").
 */
export function ResultsScreen() {
  const { config, entries, timer, checks, checkResult, uncheckResult } = useStoa();
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [doneOpen, setDoneOpen] = useState(false);
  const now = new Date();
  const today = localDate(now);

  const results = visibleResults(config);
  const byId = new Map(results.map((r) => [r.id, r]));
  const open = openResults(results, checks, today);
  const keyResults = ordered(config, results.filter(isKeyResult), (r) => r.subGoal);
  const capped = activeGoals(config).filter((g) => g.weekly_cap_h != null);
  const weekEntries = timer ? [...entries, timerSession(timer, now)] : entries;
  const shownDone = doneResults(results, checks)
    .filter((d) => inDoneWindow(d.day, today))
    .reverse();

  const startCheck = (id: string) => {
    setNote("");
    setNoteFor(noteFor === id ? null : id);
  };
  const save = (id: string, text: string) => {
    setNoteFor(null);
    void checkResult(id, text);
  };

  /** The inline sheet that saves a check of result `id` with an optional note. */
  const noteForm = (id: string) => (
    <form
      className="note-sheet"
      onSubmit={(e) => {
        e.preventDefault();
        save(id, note);
      }}
    >
      <input aria-label="Note" placeholder="Note (optional)" value={note} autoFocus onChange={(e) => setNote(e.target.value)} />
      <div className="actions">
        <button type="submit" className="primary">
          Save
        </button>
        <button type="button" onClick={() => save(id, "")}>
          Skip note
        </button>
      </div>
    </form>
  );

  const openRow = (r: Result, goal: Goal, path: string) => {
    if (r.type === "routine") {
      return (
        <li key={r.id} className="result routine" style={goalStyle(goal)}>
          <label className="check">
            <input type="checkbox" checked={false} onChange={() => void checkResult(r.id)} />
            <div className="result-body">
              <div className="result-path">{path}</div>
              <span className="result-name">{r.name}</span>
            </div>
          </label>
          <span className="result-every">{everyText(r.every_days)}</span>
        </li>
      );
    }
    const noting = noteFor === r.id;
    return (
      <li key={r.id} className="result" style={goalStyle(goal)}>
        <label className="check">
          <input type="checkbox" checked={noting} onChange={() => startCheck(r.id)} />
          <div className="result-body">
            <div className="result-path">{path}</div>
            <span className="result-name">{r.name}</span>
          </div>
        </label>
        {noting && noteForm(r.id)}
      </li>
    );
  };

  const keyRow = (r: Result, goal: Goal, path: string) => {
    const noting = noteFor === r.id;
    return (
      <li key={r.id} className="result key" style={goalStyle(goal)}>
        <div className="key-row">
          <label className="check">
            <input type="checkbox" checked={noting} aria-label={`Add one to ${r.name}`} onChange={() => startCheck(r.id)} />
            <div className="result-body">
              <div className="result-path">{path}</div>
              <span className="result-name">{r.name}</span>
            </div>
          </label>
          <span className="key-count">{progressText(r, keyResultCount(r, checks, today), today)}</span>
        </div>
        {noting && noteForm(r.id)}
      </li>
    );
  };

  const capRow = (goal: Goal) => {
    const ms = weekMs(config, weekEntries, goal.id, now);
    const over = ms > goal.weekly_cap_h! * 3_600_000;
    return (
      <li key={`cap:${goal.id}`} className="result key cap" style={goalStyle(goal)}>
        <div className="key-row">
          <div className="result-body">
            <div className="result-path">{goal.name}</div>
            <span className="result-name">Time this week</span>
          </div>
          <span className="key-count">
            {hours(ms)} / {goal.weekly_cap_h} h{over && <strong> · Over cap</strong>}
          </span>
        </div>
      </li>
    );
  };

  /** Per goal by rank: its weekly cap, then its key results. */
  const keyBlock = activeGoals(config).flatMap((goal) => [
    ...(goal.weekly_cap_h != null ? [capRow(goal)] : []),
    ...keyResults.filter((k) => k.goal.id === goal.id).map(({ item, path }) => keyRow(item, goal, path)),
  ]);

  /** One done entry: the first of its card in full, the others (`compact`) as a day line. */
  const doneEntry = (d: DoneResult, compact: boolean, path: string) => {
    const r = byId.get(d.result)!;
    const when = dayText(d.day, today);
    return (
      <div key={d.check.uid} className="done-entry">
        <label className="check">
          <input type="checkbox" checked aria-label={`Uncheck ${r.name}`} onChange={() => void uncheckResult(d.check.uid)} />
          <div className="result-body">
            {!compact && <div className="result-path">{path}</div>}
            {!compact && <span className="result-name">{r.name}</span>}
            <div className={compact ? "small" : "muted small"}>{when}</div>
            {!compact && d.check.note && <div className="note small">{d.check.note}</div>}
          </div>
        </label>
        {!compact && d.type === "manual" && (
          <>
            <button type="button" className="link small" onClick={() => startCheck(`copy:${d.check.uid}`)}>
              Add another
            </button>
            {noteFor === `copy:${d.check.uid}` && noteForm(d.result)}
          </>
        )}
      </div>
    );
  };

  return (
    <div>
      <Header title="Results" />
      {keyBlock.length > 0 && (
        <>
          <h2 className="results-label">Key results</h2>
          <ul className="result-list key-list">{keyBlock}</ul>
        </>
      )}
      {!results.length ? (
        !capped.length && <p className="muted">No results yet. The daily check-in adds them to your Stoa sheet; they load on the next sync.</p>
      ) : (
        <>
          {open.length ? (
            <ul className="result-list">
              {ordered(config, open, (r) => r.subGoal).map(({ item, goal, path }) => openRow(item, goal, path))}
            </ul>
          ) : (
            <p className="muted small">Everything is done for today.</p>
          )}
          {shownDone.length > 0 && (
            <>
              <button type="button" className="done-toggle" aria-expanded={doneOpen} onClick={() => setDoneOpen(!doneOpen)}>
                <span>Done this week ({shownDone.length})</span>
                <span className={doneOpen ? "chevron open" : "chevron"}>
                  <ChevronIcon />
                </span>
              </button>
              {doneOpen && (
                <ul className="result-list">
                  {ordered(config, doneGroups(shownDone), (g) => byId.get(g[0].result)!.subGoal).map(({ item, goal, path }) => (
                    <DoneCard key={groupKey(item[0])} entries={item} goal={goal} path={path} render={doneEntry} />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Done entries of the same result and note share a card. */
const groupKey = (d: DoneResult) => `${d.result}\u0000${d.check.note}`;

/** `done` (newest first) grouped by result and note, each group newest first, in the order of its newest entry. */
function doneGroups(done: DoneResult[]): DoneResult[][] {
  const groups = new Map<string, DoneResult[]>();
  for (const d of done) {
    const k = groupKey(d);
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  return [...groups.values()];
}

/** A card of done entries: the newest in full, the others behind the chevron at the top right. */
function DoneCard({
  entries,
  goal,
  path,
  render,
}: {
  entries: DoneResult[];
  goal: Goal;
  path: string;
  render: (d: DoneResult, compact: boolean, path: string) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [first, ...rest] = entries;
  return (
    <li className={["result done", rest.length > 0 && "has-more"].filter(Boolean).join(" ")} style={goalStyle(goal)}>
      {render(first, false, path)}
      {rest.length > 0 && (
        <>
          <button
            type="button"
            className="more-toggle"
            aria-expanded={open}
            aria-label={open ? "Show less" : `Show ${rest.length} more`}
            onClick={() => setOpen(!open)}
          >
            <span className="small">+{rest.length}</span>
            <span className={open ? "chevron open" : "chevron"}>
              <ChevronIcon />
            </span>
          </button>
          {open && <div className="more-entries">{rest.map((d) => render(d, true, path))}</div>}
        </>
      )}
    </li>
  );
}
