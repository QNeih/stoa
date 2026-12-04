import { useState, type CSSProperties } from "react";
import { PALETTE, goalColor } from "../palette";
import type { Bucket, Unit } from "../stats";
import { formatDuration } from "../time";
import { ChartKindButtons, RANGE_NAMES, RangeButtons, visibleGoals, type ChartPrefs, VIEW_SPANS } from "./ChartControls";
import { TimeChart, bucketLabel, type ChartGoal } from "./TimeChart";

const minutes = (ms: number) => Math.round(ms / 60_000);

export type SortKey = "name" | "time";
export interface Sort { key: SortKey; desc: boolean }

/** `rows` sorted by name or by time; ties keep the order given (rank order). */
export function sortRows<T extends { name: string; ms: number }>(rows: T[], sort: Sort): T[] {
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => dir * (sort.key === "time" ? a.ms - b.ms : a.name.localeCompare(b.name)));
}

/**
 * The range buttons, the time chart with its chart type icons, and the list of series under it, for the
 * Time tab. Each list row is the series' chip: a tap hides or
 * shows its marks in the chart (the axis follows the series shown; the last one stays). A row shows the
 * series' time in the tapped bucket, or in every bucket in view when none is tapped, and its share of the
 * time shown. The list sorts by name or time.
 */
export function TimeBreakdown({
  prefs, series, buckets, size, hidden, onToggle, noun,
}: {
  /** The screen's chart prefs, so its range and this one are the same even without a provider. */
  prefs: ChartPrefs;
  /** Every series that can show, in rank order. */
  series: ChartGoal[];
  buckets: Bucket[];
  size: Unit;
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** What a series is called, for the list head and labels: "Goal" or "Sub-goal". */
  noun: string;
}) {
  const { range: view, setRange, kind, setKind } = prefs;
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>({ key: "time", desc: true });

  const shown = visibleGoals(series, hidden);
  const shownIds = new Set(shown.map((s) => s.id));
  const bucket = buckets.find((b) => b.start === selected) ?? null;
  const inView = bucket ? [bucket] : buckets;
  const rows = sortRows(series.map((s) => ({ series: s, name: s.name, ms: inView.reduce((n, b) => n + (b.byGoal[s.id] ?? 0), 0) })), sort);
  const shownMs = rows.reduce((n, r) => n + (shownIds.has(r.series.id) ? r.ms : 0), 0);
  const span = bucket ? bucketLabel(bucket.start, size) : VIEW_SPANS[view];
  const sortBy = (key: SortKey) => setSort(sort.key === key ? { key, desc: !sort.desc } : { key, desc: key === "time" });
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? "descending" : "ascending") : "none");
  const arrow = (key: SortKey) => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");
  const totalOf = (b: Bucket) => shown.reduce((n, s) => n + (b.byGoal[s.id] ?? 0), 0);

  return (
    <>
      <RangeButtons range={view} onPick={(r) => { setRange(r); setSelected(null); }} />
      <div className="card">
        <TimeChart
          buckets={buckets} goals={shown} range={size} kind={kind} selected={selected}
          onSelect={(start) => setSelected(start === selected ? null : start)}
          label={`Time per ${size} by ${noun.toLowerCase()}: ${buckets.map((b) => `${bucketLabel(b.start, size)} ${formatDuration(totalOf(b))}`).join(", ")}`}
        />
        <ChartKindButtons kind={kind} onPick={setKind} />
      </div>
      <section className="readout" aria-live="polite">
        <div className="readout-head">
          <strong>{span}</strong>
          <span>{formatDuration(shownMs)}</span>
        </div>
        <div className="breakdown-head">
          <button type="button" aria-sort={ariaSort("name")} onClick={() => sortBy("name")}>{noun}{arrow("name")}</button>
          <button type="button" aria-sort={ariaSort("time")} className="num" onClick={() => sortBy("time")}>Time{arrow("time")}</button>
          <span className="num">Share</span>
        </div>
        <ul className="breakdown" aria-label={`${noun}s in the chart`}>
          {rows.map((r) => {
            const on = shownIds.has(r.series.id);
            const share = on && shownMs ? r.ms / shownMs : 0;
            return (
              <li key={r.series.id} className={on ? "chip on" : "chip"}
                  style={{ "--goal": PALETTE[goalColor(r.series)], "--share": `${share * 100}%` } as CSSProperties}>
                <button type="button" className="chip-toggle" aria-pressed={on} onClick={() => onToggle(r.series.id)}>
                  <span className="name"><span className="swatch" aria-hidden="true" />{r.name}</span>
                  <span className="num">{formatDuration(r.ms)}</span>
                  <span className="num share">{on ? `${Math.round(share * 100)}%` : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted small">
          Tap a {noun.toLowerCase()} to hide or show it. {bucket ? "Tap the bar again to see every bar in view." : "Tap a bar to see only its time."}
        </p>
      </section>
      <div className="sr-only">
        <table>
          <caption>Minutes per {noun.toLowerCase()} by {size} ({RANGE_NAMES[view]})</caption>
          <thead>
            <tr><th>{size[0].toUpperCase() + size.slice(1)}</th>{shown.map((s) => <th key={s.id}>{s.name}</th>)}<th>Total</th></tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.start}>
                <th>{bucketLabel(b.start, size)}</th>
                {shown.map((s) => <td key={s.id}>{minutes(b.byGoal[s.id] ?? 0)}</td>)}
                <td>{minutes(totalOf(b))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
