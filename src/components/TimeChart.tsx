import type { KeyboardEvent } from "react";
import { PALETTE, goalColor } from "../palette";
import type { ChartKind } from "./ChartControls";
import type { Bucket, Unit } from "../stats";
import { parseLocalDate } from "../time";

export interface ChartGoal {
  id: string;
  name: string;
  color: Parameters<typeof goalColor>[0]["color"];
}

export const W = 340;
export const H = 190;
export const LEFT = 44;
export const TOP = 8;
export const BOTTOM = 24;

/** All-time total of each id at the end of each bucket: `base[id]` plus buckets 0..i. */
export function runningTotals(buckets: Bucket[], ids: string[], base: Record<string, number> = {}): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const id of ids) {
    let sum = base[id] ?? 0;
    out[id] = buckets.map((b) => (sum += b.byGoal[id] ?? 0));
  }
  return out;
}

/** The short x-axis label of a bucket: hour, day/month of a day or week, month name, or year. */
export function bucketLabel(start: string, range: Unit): string {
  if (range === "hour") return `${Number(start.slice(11, 13))}:00`;
  const d = parseLocalDate(start);
  if (range === "year") return String(d.getFullYear());
  if (range === "month") return d.toLocaleDateString("en-GB", { month: "short" });
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** How a chart's values read: its axis, tick labels, spoken text and table cells. */
export interface Scale {
  axis: (peak: number) => { max: number; ticks: number[] };
  tick: (v: number) => string;
  text: (v: number) => string;
  cell: (v: number) => number;
  /** What the chart counts, lowercase, for labels. */
  what: string;
  /** The unit of the table cells, capitalised. */
  cells: string;
}

/** Label every n-th column so labels about 30 units wide never overlap; the newest is always labelled. */
export const labelEvery = (colW: number) => Math.max(1, Math.ceil(30 / colW));

/** Goals reached: whole counts, a round axis maximum of three equal steps. */
export const COUNT_SCALE: Scale = {
  axis: (peak) => {
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => s * 3 >= peak) ?? Math.ceil(peak / 3);
    return { max: step * 3, ticks: [0, step, step * 2, step * 3] };
  },
  tick: String,
  text: String,
  cell: (n) => n,
  what: "goals reached",
  cells: "Reached",
};

export const STEP_SCALE: Scale = { ...COUNT_SCALE, what: "steps finished" };

/**
 * Counts per bucket in one of three kinds: `grouped`, one thin bar per series side by side, each series in
 * the same slot in every bucket (the order of `goals`); `stacked`, one bar per bucket with the series
 * stacked in that order from the bottom; `lines`, one line per series through its all-time total at the
 * end of each bucket (`base`, the total before the first bucket, plus the buckets so far). The axis
 * follows the series given. A bucket is tapped or focused to select it. `scale` says how the values read
 * (whole counts by default); `dots` marks buckets per series id, such as finished milestones.
 */
export function TimeChart({
  buckets, goals, range, selected, onSelect, label, kind = "grouped", base = {}, scale = COUNT_SCALE, dots = {},
}: {
  buckets: Bucket[];
  goals: ChartGoal[];
  range: Unit;
  selected: string | null;
  onSelect: (start: string) => void;
  label: string;
  kind?: ChartKind;
  base?: Record<string, number>;
  scale?: Scale;
  dots?: Record<string, string[]>;
}) {
  const at = (b: Bucket, id: string) => b.byGoal[id] ?? 0;
  const totals = runningTotals(buckets, goals.map((g) => g.id), base);
  const peak = kind === "stacked"
    ? Math.max(...buckets.map((b) => goals.reduce((n, g) => n + at(b, g.id), 0)), 1)
    : kind === "lines"
      ? Math.max(...goals.map((g) => totals[g.id].at(-1) ?? 0), 1)
      : Math.max(...buckets.flatMap((b) => goals.map((g) => at(b, g.id))), 1);
  const { max, ticks } = scale.axis(peak);
  const plotH = H - TOP - BOTTOM;
  const colW = (W - LEFT) / buckets.length;
  // Day and week labels are too wide for every column on a phone: label every second one, the newest included.
  const every = labelEvery(colW);
  const gap = 1;
  const barW = Math.max(1.5, Math.min(6, (colW * 0.75 - gap * (goals.length - 1)) / Math.max(goals.length, 1)));
  const groupW = goals.length * barW + (goals.length - 1) * gap;
  const stackW = Math.max(2, Math.min(14, colW * 0.6));
  const y = (n: number) => TOP + plotH - (n / max) * plotH;
  const cx = (i: number) => LEFT + i * colW + colW / 2;
  // A selected bar's label always shows; labels too close to it give way so labels never overlap.
  const sel = buckets.findIndex((b) => b.start === selected);
  const nearSelected = (i: number) => sel >= 0 && i !== sel && Math.abs(i - sel) < every;

  const marks = (b: Bucket, i: number) => {
    if (kind === "grouped") {
      const x0 = LEFT + i * colW + (colW - groupW) / 2;
      return goals.map((g, k) => {
        const n = at(b, g.id);
        if (n <= 0) return null;
        const top = Math.min(y(n), y(0) - 1.5);
        return <rect key={g.id} x={x0 + k * (barW + gap)} y={top} width={barW} height={y(0) - top} rx={Math.min(1.5, barW / 2)} fill={PALETTE[goalColor(g)]} />;
      });
    }
    if (kind === "stacked") {
      let sum = 0;
      return goals.map((g) => {
        const n = at(b, g.id);
        if (n <= 0) return null;
        const bottom = y(sum);
        sum += n;
        const top = Math.min(y(sum), bottom - 1.5);
        return <rect key={g.id} x={cx(i) - stackW / 2} y={top} width={stackW} height={bottom - top} fill={PALETTE[goalColor(g)]} />;
      });
    }
    return null;
  };

  return (
    <svg className="time-chart" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={LEFT - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)">{scale.tick(t)}</text>
        </g>
      ))}
      {buckets.map((b, i) => {
        const on = b.start === selected;
        const press = (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(b.start);
          }
        };
        return (
          <g key={b.start} className="bar" role="button" tabIndex={0} aria-pressed={on}
             aria-label={`${bucketLabel(b.start, range)}, ${scale.text(goals.reduce((n, g) => n + at(b, g.id), 0))}`}
             onClick={() => onSelect(b.start)} onKeyDown={press}>
            <rect x={LEFT + i * colW} y={TOP} width={colW} height={plotH + BOTTOM} fill={on ? "var(--line)" : "transparent"} opacity={0.6} />
            {marks(b, i)}
            {(on || ((buckets.length - 1 - i) % every === 0 && !nearSelected(i))) && (
              <text x={Math.min(cx(i), W - 15)} y={H - 8} textAnchor="middle" fontSize="10" fontWeight={on ? 700 : 400} fill={on ? "var(--text)" : "var(--muted)"}>
                {bucketLabel(b.start, range)}
              </text>
            )}
          </g>
        );
      })}
      {kind === "lines" && (
        <g className="series-lines" pointerEvents="none">
          {goals.map((g) => (
            <polyline key={g.id} fill="none" stroke={PALETTE[goalColor(g)]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                      points={buckets.map((_, i) => `${cx(i)},${y(totals[g.id][i])}`).join(" ")} />
          ))}
          {goals.flatMap((g) =>
            (dots[g.id] ?? []).map((start) => {
              const i = buckets.findIndex((b) => b.start === start);
              return i < 0 ? null : <circle key={`${g.id}/${start}`} className="milestone-dot" cx={cx(i)} cy={y(totals[g.id][i])} r={4} fill="var(--card)" stroke={PALETTE[goalColor(g)]} strokeWidth={2} />;
            }),
          )}
          {sel >= 0 && goals.map((g) => (
            <circle key={g.id} cx={cx(sel)} cy={y(totals[g.id][sel])} r={3.5} fill={PALETTE[goalColor(g)]} stroke="var(--card)" strokeWidth={1.5} />
          ))}
        </g>
      )}
    </svg>
  );
}
