import { useMemo, useState, type CSSProperties } from "react";
import { Header } from "../components/Header";
import { TimeChart, bucketLabel } from "../components/TimeChart";
import { PALETTE, goalColor } from "../palette";
import { RANGES, rangesWithData, timeBuckets, type Range } from "../stats";
import { useStoa } from "../state";
import { formatDuration } from "../time";

const RANGE_NAMES: Record<Range, string> = { day: "Day", week: "Week", month: "Month", year: "Year" };
const minutes = (ms: number) => Math.round(ms / 60_000);

type SortKey = "goal" | "time";
interface Sort { key: SortKey; desc: boolean }

/** `rows` sorted by goal name or by time; ties keep goal rank order. */
export function sortRows<T extends { name: string; ms: number }>(rows: T[], sort: Sort): T[] {
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => dir * (sort.key === "time" ? a.ms - b.ms : a.name.localeCompare(b.name)));
}

/**
 * Time per day, week, month or year, one bar per goal. Goal chips toggle their bars; the axis follows the
 * goals shown, so the tallest shown bar always reaches near the top. Below, a sortable table of time per
 * shown goal for the tapped bar, or for every bar in view when none is tapped.
 */
export function TimeScreen() {
  const { config, entries } = useStoa();
  const available = rangesWithData(entries, new Date());
  const [picked, setPicked] = useState<Range>("week");
  const range = available.includes(picked) ? picked : (available[0] ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<Sort>({ key: "time", desc: true });

  const total = useMemo(
    () => timeBuckets(config, entries, "year", new Date(), Infinity).reduce((n, b) => n + b.totalMs, 0),
    [config, entries],
  );
  const buckets = useMemo(() => (range ? timeBuckets(config, entries, range, new Date()) : []), [config, entries, range]);

  const goals = [...config.goals].sort((a, b) => a.rank - b.rank).filter((g) => buckets.some((b) => b.byGoal[g.id]));
  const shown = goals.filter((g) => !hidden.has(g.id));
  const bucket = buckets.find((b) => b.start === selected) ?? null;

  /** Shows or hides a goal's bars; the last goal shown stays. */
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else if (shown.length > 1) next.add(id);
    setHidden(next);
  };
  const sortBy = (key: SortKey) => setSort(sort.key === key ? { key, desc: !sort.desc } : { key, desc: key === "time" });

  const inView = bucket ? [bucket] : buckets;
  const rows = sortRows(
    shown.map((g) => ({ goal: g, name: g.name, ms: inView.reduce((n, b) => n + (b.byGoal[g.id] ?? 0), 0) })).filter((r) => r.ms > 0),
    sort,
  );
  const rowsMs = rows.reduce((n, r) => n + r.ms, 0);
  const span = range && buckets.length
    ? bucket ? bucketLabel(bucket.start, range) : `${bucketLabel(buckets[0].start, range)} – ${bucketLabel(buckets[buckets.length - 1].start, range)}`
    : "";
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? "descending" : "ascending") : "none");
  const arrow = (key: SortKey) => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");

  return (
    <div>
      <Header title="Time" />
      {!range ? (
        <p className="muted">Not enough time logged yet. A chart appears once your first session is from before today.</p>
      ) : (
        <>
          <p className="time-total"><strong>{formatDuration(total)}</strong> <span className="muted">in total</span></p>
          <div className="range-buttons" role="group" aria-label="Range">
            {RANGES.filter((r) => available.includes(r)).map((r) => (
              <button key={r} type="button" aria-pressed={r === range} className={r === range ? "on" : ""}
                      onClick={() => { setPicked(r); setSelected(null); }}>
                {RANGE_NAMES[r]}
              </button>
            ))}
          </div>
          <div className="card">
            <TimeChart
              buckets={buckets} goals={shown} range={range} selected={selected} onSelect={(start) => setSelected(start === selected ? null : start)}
              label={`Time per ${range} by goal: ${buckets.map((b) => `${bucketLabel(b.start, range)} ${formatDuration(b.totalMs)}`).join(", ")}`}
            />
            <div className="goal-chips" role="group" aria-label="Goals in the chart">
              {goals.map((g) => {
                const on = !hidden.has(g.id);
                return (
                  <button key={g.id} type="button" className={on ? "chip on" : "chip"} aria-pressed={on} onClick={() => toggle(g.id)}
                          style={{ "--goal": PALETTE[goalColor(g)] } as CSSProperties}>
                    <span className="swatch" aria-hidden="true" />{g.name}
                  </button>
                );
              })}
            </div>
          </div>
          <section className="readout" aria-live="polite">
            <div className="readout-head">
              <strong>{span}</strong>
              <span>{formatDuration(rowsMs)}</span>
            </div>
            {rows.length ? (
              <table className="breakdown">
                <thead>
                  <tr>
                    <th aria-sort={ariaSort("goal")}><button type="button" onClick={() => sortBy("goal")}>Goal{arrow("goal")}</button></th>
                    <th aria-sort={ariaSort("time")} className="num"><button type="button" onClick={() => sortBy("time")}>Time{arrow("time")}</button></th>
                    <th className="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const share = rowsMs ? r.ms / rowsMs : 0;
                    return (
                      <tr key={r.goal.id} style={{ "--goal": PALETTE[goalColor(r.goal)], "--share": `${share * 100}%` } as CSSProperties}>
                        <th scope="row"><span className="swatch" aria-hidden="true" />{r.name}</th>
                        <td className="num">{formatDuration(r.ms)}</td>
                        <td className="num muted">{Math.round(share * 100)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="muted small">No time on the goals shown.</p>
            )}
            <p className="muted small">{bucket ? "Tap the bar again to see every bar in view." : "Tap a bar to see only its time."}</p>
          </section>
          <div className="sr-only">
          <table>
            <caption>Minutes per goal by {range}</caption>
            <thead>
              <tr><th>{RANGE_NAMES[range]}</th>{shown.map((g) => <th key={g.id}>{g.name}</th>)}<th>Total</th></tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.start}>
                  <th>{bucketLabel(b.start, range)}</th>
                  {shown.map((g) => <td key={g.id}>{minutes(b.byGoal[g.id] ?? 0)}</td>)}
                  <td>{minutes(b.totalMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
