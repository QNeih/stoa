import { useState, type CSSProperties } from "react";
import { resolveColor } from "../palette";
import type { Bucket, Unit } from "../stats";
import { ChartKindButtons, RANGE_NAMES, RangeButtons, visibleGoals, type ChartKind, type ChartPrefs, VIEW_SPANS } from "./ChartControls";
import { OutOfCount } from "./OutOfCount";
import { EyeIcon, EyeOffIcon } from "./Icons";
import { TimeChart, COUNT_SCALE, bucketLabel, runningTotals, type ChartGoal, type Scale } from "./TimeChart";

export type SortKey = "name" | "value";
export interface Sort { key: SortKey; desc: boolean }

/** `rows` sorted by name or by value; ties keep the order given (rank order). */
export function sortRows<T extends { name: string; n: number }>(rows: T[], sort: Sort): T[] {
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => dir * (sort.key === "value" ? a.n - b.n : a.name.localeCompare(b.name)));
}

/** Growth from `before` to `after` as "+12%"; "new" from nothing, "–" without any time. */
export function growthText(before: number, after: number): string {
  if (before <= 0) return after > 0 ? "new" : "–";
  const pct = Math.round(((after - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

const NONE_HIDDEN: ReadonlySet<string> = new Set();
const noop = () => {};

/** The list's third column per chart type: share of the count shown, growth in the period, or none. */
const EXTRA: Record<ChartKind, string | null> = { grouped: null, stacked: "Share", lines: "Growth" };

/**
 * The time chart with its chart type icons in a column at its right, the range buttons under it (each chart keeps its own range,
 * `chart`), and the list of series, for the Goals tab (areas), an area (goals) and a goal (steps). Each list row
 * is the series' chip: a tap opens it (`onOpen`), the eye at its end hides or shows its marks in the chart
 * (the axis follows the series shown; the last one stays). The columns follow
 * the chart type. Bars side by side: each series' total in the tapped bucket, or in every bucket in view
 * when none is tapped. Stacked bars: that total and its share of the count shown. Lines: the series'
 * all-time total at the end of the tapped bucket (the latest when none is tapped) and its growth since
 * the start of the view. Values read by `scale`: whole counts. The list sorts by name or total.
 */
export function TimeBreakdown({
  prefs, chart, series, buckets, size, allTime, hidden = NONE_HIDDEN, onToggle = noop, onOpen = noop, noun, scale = COUNT_SCALE, dots, notes = {}, outOf = {}, list = true,
}: {
  /** The screen's chart prefs, so its range and this one are the same even without a provider. */
  prefs: ChartPrefs;
  /** Which chart's saved range to use: "goals", or the goal id on its page. */
  chart: string;
  /** Every series that can show, in rank order. */
  series: ChartGoal[];
  buckets: Bucket[];
  size: Unit;
  /** All-time total per series id up to now, for the lines. */
  allTime: Record<string, number>;
  hidden?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  /** What a series is called, for the list head and labels: "Area" or "Goal". */
  noun: string;
  /** What a tap on a series' row does: open the area or the goal. */
  onOpen?: (s: ChartGoal) => void;
  /** What the values are: counts (default). */
  scale?: Scale;
  /** Per series id, buckets to mark with a dot on its line. */
  dots?: Record<string, string[]>;
  /** Per series id, a muted line under its name in the list. */
  notes?: Record<string, string>;
  /** Per series id, all milestones to reach; a row with one shows its all-time reached count and a small "/<all>", whatever the range. */
  outOf?: Record<string, number>;
  /** Whether the list of series under the range buttons shows; a single series has no use for it. */
  list?: boolean;
}) {
  const { kind, setKind } = prefs;
  const view = prefs.rangeOf(chart);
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
  const reachedOf = (id: string) => (outOf[id] > 0 ? (allTime[id] ?? 0) : value(id));
  const rows = sortRows(series.map((s) => ({ series: s, name: s.name, n: reachedOf(s.id), inRange: value(s.id) })), sort);
  const shownCount = rows.reduce((n, r) => n + (shownIds.has(r.series.id) ? r.inRange : 0), 0);
  const extra = EXTRA[kind];
  const sortBy = (key: SortKey) => setSort(sort.key === key ? { key, desc: !sort.desc } : { key, desc: key === "value" });
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? "descending" : "ascending") : "none");
  const arrow = (key: SortKey) => (sort.key === key ? (sort.desc ? " ↓" : " ↑") : "");
  const totalOf = (b: Bucket) => shown.reduce((n, s) => n + (b.byGoal[s.id] ?? 0), 0);

  return (
    <>
      <div className="card chart-card">
        <div className="chart-row">
          <div className="chart-main">
            <TimeChart
              buckets={buckets} goals={shown} range={size} kind={kind} base={base} selected={selected} scale={scale} dots={dots}
              onSelect={(start) => setSelected(start === selected ? null : start)}
              label={lines
                ? `Total ${scale.what} by ${noun.toLowerCase()}, ${VIEW_SPANS[view].toLowerCase()}: ${shown.map((s) => `${s.name} ${scale.text(value(s.id))}`).join(", ")}`
                : `${scale.what[0].toUpperCase() + scale.what.slice(1)} per ${size} by ${noun.toLowerCase()}: ${buckets.map((b) => `${bucketLabel(b.start, size)} ${scale.text(totalOf(b))}`).join(", ")}`}
            />
          </div>
          <ChartKindButtons kind={kind} onPick={setKind} />
        </div>
      </div>
      <RangeButtons range={view} onPick={(r) => { prefs.setRange(chart, r); setSelected(null); }} />
      {list && <section className="readout" aria-live="polite">
        <div className={`breakdown-head${extra ? "" : " no-extra"}`}>
          <button type="button" aria-sort={ariaSort("name")} onClick={() => sortBy("name")}>{noun}{arrow("name")}</button>
          <button type="button" aria-sort={ariaSort("value")} className="num" onClick={() => sortBy("value")}>Total{arrow("value")}</button>
          {extra && <span className="num">{extra}</span>}
        </div>
        <ul className={`breakdown${extra ? "" : " no-extra"}`} aria-label={`${noun}s in the chart`}>
          {rows.map((r) => {
            const on = shownIds.has(r.series.id);
            const share = kind === "stacked" && on && shownCount ? r.inRange / shownCount : 0;
            const third = !on ? "" : kind === "stacked" ? `${Math.round(share * 100)}%` : growthText(base[r.series.id], r.inRange);
            return (
              <li key={r.series.id} className={on ? "chip on" : "chip"}
                  style={{ "--goal": resolveColor(r.series), "--share": `${share * 100}%` } as CSSProperties}>
                <button type="button" className="chip-open" onClick={() => onOpen(r.series)}>
                  <span className="name"><span className="swatch" aria-hidden="true" /><span className="chip-text">{r.name}</span></span>
                  <span className="num"><OutOfCount count={scale.text(r.n)} outOf={outOf[r.series.id] ?? 0} /></span>
                  {extra && <span className="num extra">{third}</span>}
                  {notes[r.series.id] && <span className="chip-note">{notes[r.series.id]}</span>}
                </button>
                <button type="button" className="row-action" aria-pressed={on} aria-label={`Show ${r.name} in the chart`} onClick={() => onToggle(r.series.id)}>
                  {on ? <EyeIcon /> : <EyeOffIcon />}
                </button>
              </li>
            );
          })}
        </ul>
      </section>}
      <div className="sr-only">
        <table>
          <caption>{scale.cells} per {noun.toLowerCase()} by {size} ({RANGE_NAMES[view]})</caption>
          <thead>
            <tr><th>{size[0].toUpperCase() + size.slice(1)}</th>{shown.map((s) => <th key={s.id}>{s.name}</th>)}<th>Total</th></tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.start}>
                <th>{bucketLabel(b.start, size)}</th>
                {shown.map((s) => <td key={s.id}>{scale.cell(b.byGoal[s.id] ?? 0)}</td>)}
                <td>{scale.cell(totalOf(b))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
