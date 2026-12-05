import { useState, type CSSProperties, type ReactNode } from "react";
import { PALETTE, goalColor } from "../palette";
import type { Bucket, Unit } from "../stats";
import { formatHours } from "../time";
import { ChartKindButtons, RANGE_NAMES, RangeButtons, visibleGoals, type ChartKind, type ChartPrefs, VIEW_SPANS } from "./ChartControls";
import { TimeChart, bucketLabel, runningTotals, type ChartGoal } from "./TimeChart";

const minutes = (ms: number) => Math.round(ms / 60_000);

export type SortKey = "name" | "value";
export interface Sort { key: SortKey; desc: boolean }

/** `rows` sorted by name or by value; ties keep the order given (rank order). */
export function sortRows<T extends { name: string; ms: number }>(rows: T[], sort: Sort): T[] {
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => dir * (sort.key === "value" ? a.ms - b.ms : a.name.localeCompare(b.name)));
}

/** Growth from `before` to `after` as "+12%"; "new" from nothing, "–" without any time. */
export function growthText(before: number, after: number): string {
  if (before <= 0) return after > 0 ? "new" : "–";
  const pct = Math.round(((after - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

/** The list's third column per chart type: share of the time shown, growth in the period, or none. */
const EXTRA: Record<ChartKind, string | null> = { grouped: null, stacked: "Share", lines: "Growth" };

/**
 * The range buttons, the time chart with its chart type icons, and the list of series under it, for the
 * Goals tab (goals) and the goal detail (sub-goals). Each list row is the series' chip: a tap hides or
 * shows its marks in the chart (the axis follows the series shown; the last one stays). The columns follow
 * the chart type. Bars side by side: each series' total in the tapped bucket, or in every bucket in view
 * when none is tapped. Stacked bars: that total and its share of the time shown. Lines: the series'
 * all-time total at the end of the tapped bucket (the latest when none is tapped) and its growth since
 * the start of the view. All in hours with two decimals. The list sorts by name or total.
 */
export function TimeBreakdown({
  prefs, series, buckets, size, allTime, hidden, onToggle, noun, rowAction,
}: {
  /** The screen's chart prefs, so its range and this one are the same even without a provider. */
  prefs: ChartPrefs;
  /** Every series that can show, in rank order. */
  series: ChartGoal[];
  buckets: Bucket[];
  size: Unit;
  /** All-time total per series id up to now, for the lines. */
  allTime: Record<string, number>;
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** What a series is called, for the list head and labels: "Goal" or "Sub-goal". */
  noun: string;
  /** A button or link at the end of a series' row. */
  rowAction?: (s: ChartGoal) => ReactNode;
}) {
  const { range: view, setRange, kind, setKind } = prefs;
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>({ key: "value", desc: true });

  const shown = visibleGoals(series, hidden);
  const shownIds = new Set(shown.map((s) => s.id));
  const sel = buckets.findIndex((b) => b.start === selected);
  const inWindow = (id: string) => buckets.reduce((n, b) => n + (b.byGoal[id] ?? 0), 0);
  // The total before the view starts: lines run on from it.
  const base = Object.fromEntries(series.map((s) => [s.id, Math.max(0, (allTime[s.id] ?? 0) - inWindow(s.id))]));
  const totals = runningTotals(buckets, series.map((s) => s.id), base);
  const lines = kind === "lines";
  const at = sel >= 0 ? sel : buckets.length - 1;
  const value = (id: string) =>
    lines ? (totals[id][at] ?? base[id]) : (sel >= 0 ? [buckets[sel]] : buckets).reduce((n, b) => n + (b.byGoal[id] ?? 0), 0);
  const rows = sortRows(series.map((s) => ({ series: s, name: s.name, ms: value(s.id) })), sort);
  const shownMs = rows.reduce((n, r) => n + (shownIds.has(r.series.id) ? r.ms : 0), 0);
  const span = sel < 0 ? VIEW_SPANS[view] : lines ? `${VIEW_SPANS[view]}, up to ${bucketLabel(selected!, size)}` : bucketLabel(selected!, size);
  const extra = EXTRA[kind];
  const sortBy = (key: SortKey) => setSort(sort.key === key ? { key, desc: !sort.desc } : { key, desc: key === "value" });
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? "descending" : "ascending") : "none");
  const arrow = (key: SortKey) => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");
  const totalOf = (b: Bucket) => shown.reduce((n, s) => n + (b.byGoal[s.id] ?? 0), 0);
  const tapHint = sel >= 0
    ? (lines ? "Tap the point again for the latest totals." : "Tap the bar again to see every bar in view.")
    : (lines ? "Tap a point to see the totals up to it." : "Tap a bar to see only its time.");

  return (
    <>
      <RangeButtons range={view} onPick={(r) => { setRange(r); setSelected(null); }} />
      <div className="card">
        {lines && <p className="chart-label">Total</p>}
        <TimeChart
          buckets={buckets} goals={shown} range={size} kind={kind} base={base} selected={selected}
          onSelect={(start) => setSelected(start === selected ? null : start)}
          label={lines
            ? `Total time by ${noun.toLowerCase()}, ${VIEW_SPANS[view].toLowerCase()}: ${shown.map((s) => `${s.name} ${formatHours(value(s.id))}`).join(", ")}`
            : `Time per ${size} by ${noun.toLowerCase()}: ${buckets.map((b) => `${bucketLabel(b.start, size)} ${formatHours(totalOf(b))}`).join(", ")}`}
        />
        <ChartKindButtons kind={kind} onPick={setKind} />
      </div>
      <section className="readout" aria-live="polite">
        <div className="readout-head">
          <strong>{span}</strong>
          <span>{formatHours(shownMs)}</span>
        </div>
        <div className={`breakdown-head${extra ? "" : " no-extra"}${rowAction ? " with-action" : ""}`}>
          <button type="button" aria-sort={ariaSort("name")} onClick={() => sortBy("name")}>{noun}{arrow("name")}</button>
          <button type="button" aria-sort={ariaSort("value")} className="num" onClick={() => sortBy("value")}>Total{arrow("value")}</button>
          {extra && <span className="num">{extra}</span>}
        </div>
        <ul className={`breakdown${extra ? "" : " no-extra"}`} aria-label={`${noun}s in the chart`}>
          {rows.map((r) => {
            const on = shownIds.has(r.series.id);
            const share = kind === "stacked" && on && shownMs ? r.ms / shownMs : 0;
            const third = !on ? "" : kind === "stacked" ? `${Math.round(share * 100)}%` : growthText(base[r.series.id], r.ms);
            return (
              <li key={r.series.id} className={on ? "chip on" : "chip"}
                  style={{ "--goal": PALETTE[goalColor(r.series)], "--share": `${share * 100}%` } as CSSProperties}>
                <button type="button" className="chip-toggle" aria-pressed={on} onClick={() => onToggle(r.series.id)}>
                  <span className="name"><span className="swatch" aria-hidden="true" />{r.name}</span>
                  <span className="num">{formatHours(r.ms)}</span>
                  {extra && <span className="num extra">{third}</span>}
                </button>
                {rowAction?.(r.series)}
              </li>
            );
          })}
        </ul>
        <p className="muted small">Tap a {noun.toLowerCase()} to hide or show it. {tapHint}</p>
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
