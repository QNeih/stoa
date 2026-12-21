import { shortDate } from "../format";
import { gapText, span, stepPath, type PlanChart as Chart } from "../planChart";
import { daysBetween } from "../time";

const W = 340;
const H = 150;
const PAD = { left: 24, right: 8, top: 10, bottom: 22 };

export function PlanChart({ chart }: { chart: Chart }) {
  const days = span(chart);
  const x = (day: string) => +(PAD.left + (daysBetween(chart.from, day) / days) * (W - PAD.left - PAD.right)).toFixed(1);
  const y = (count: number) => +(H - PAD.bottom - (count / chart.max) * (H - PAD.top - PAD.bottom)).toFixed(1);
  const gap = gapText(chart.gap);
  const reachedNow = chart.reached.filter((p) => p.day <= chart.today).length;
  return (
    <section className="card plan-card">
      <div className="plan-head">
        <span className="muted small">Milestones</span>
        <strong className={chart.gap < 0 ? "plan-gap late" : "plan-gap"}>{gap}</strong>
      </div>
      <svg
        className="plan-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Milestones reached ${reachedNow}, planned by today ${reachedNow - chart.gap}: ${gap}`}
      >
        <line className="plan-axis" x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        <text className="plan-tick" x={PAD.left - 6} y={y(chart.max) + 4} textAnchor="end">{chart.max}</text>
        <text className="plan-tick" x={PAD.left - 6} y={y(0) + 4} textAnchor="end">0</text>
        <path className="plan-line planned" d={stepPath(chart.planned, chart.from, chart.to, x, y)} />
        <path className="plan-line reached" d={stepPath(chart.reached, chart.from, chart.today, x, y)} />
        <line className="plan-today" x1={x(chart.today)} x2={x(chart.today)} y1={PAD.top} y2={y(0)} />
        <text className="plan-tick" x={PAD.left} y={H - 6}>{shortDate(chart.from)}</text>
        <text className="plan-tick" x={W - PAD.right} y={H - 6} textAnchor="end">{shortDate(chart.to)}</text>
      </svg>
      <div className="plan-legend small muted">
        <span><i className="key reached" /> Reached</span>
        <span><i className="key planned" /> Plan</span>
      </div>
    </section>
  );
}
