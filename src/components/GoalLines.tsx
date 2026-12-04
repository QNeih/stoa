import type { KeyboardEvent } from "react";
import { PALETTE, goalColor } from "../palette";
import type { Bucket, Unit } from "../stats";
import { formatDuration } from "../time";
import { BOTTOM, H, LEFT, TOP, W, axis, bucketLabel, labelEvery, tickLabel, type ChartGoal } from "./TimeChart";

/**
 * Line chart comparing goals like stocks: x is time, y the running total of time on each goal, from
 * nothing at the start of the view through the end of each bucket (`totals`). The axis follows the goals
 * given, so the highest shown line reaches near the top. A bucket is tapped or focused to select it; the
 * selected one gets a crosshair and a dot on every line.
 */
export function GoalLines({
  buckets, totals, goals, range, selected, onSelect, label,
}: {
  buckets: Bucket[];
  totals: Record<string, number[]>;
  goals: ChartGoal[];
  range: Unit;
  selected: number;
  onSelect: (index: number) => void;
  label: string;
}) {
  const at = (g: string, i: number) => totals[g]?.[i] ?? 0;
  const { max, ticks } = axis(Math.max(...goals.map((g) => at(g.id, buckets.length - 1)), 1));
  const plotH = H - TOP - BOTTOM;
  const colW = (W - LEFT) / buckets.length;
  const every = labelEvery(colW);
  const x = (i: number) => LEFT + i * colW + colW / 2;
  const y = (ms: number) => TOP + plotH - (ms / max) * plotH;
  const nearSelected = (i: number) => i !== selected && Math.abs(i - selected) < every;

  return (
    <svg className="time-chart goal-lines" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={LEFT - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)">{tickLabel(t)}</text>
        </g>
      ))}
      <line className="crosshair" x1={x(selected)} x2={x(selected)} y1={TOP} y2={TOP + plotH} stroke="var(--muted)" strokeDasharray="3 3" />
      {goals.map((g) => (
        <polyline key={g.id} className="goal-line" fill="none" stroke={PALETTE[goalColor(g)]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                  points={[`${LEFT},${y(0)}`, ...buckets.map((_, i) => `${x(i)},${y(at(g.id, i))}`)].join(" ")} />
      ))}
      {goals.map((g) => (
        <circle key={g.id} cx={x(selected)} cy={y(at(g.id, selected))} r={3.5} fill={PALETTE[goalColor(g)]} stroke="var(--card)" strokeWidth={1.5} />
      ))}
      {buckets.map((b, i) => {
        const on = i === selected;
        const press = (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(i);
          }
        };
        return (
          <g key={b.start} className="bar" role="button" tabIndex={0} aria-pressed={on}
             aria-label={`${bucketLabel(b.start, range)}, ${formatDuration(goals.reduce((n, g) => n + at(g.id, i), 0))} in total`}
             onClick={() => onSelect(i)} onKeyDown={press}>
            <rect x={LEFT + i * colW} y={TOP} width={colW} height={plotH + BOTTOM} fill="transparent" />
            {(on || ((buckets.length - 1 - i) % every === 0 && !nearSelected(i))) && (
              <text x={Math.min(x(i), W - 15)} y={H - 8} textAnchor="middle" fontSize="10" fontWeight={on ? 700 : 400} fill={on ? "var(--text)" : "var(--muted)"}>
                {bucketLabel(b.start, range)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
