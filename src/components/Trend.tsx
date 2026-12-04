import { formatDuration } from "../time";
import { TrendDownIcon, TrendFlatIcon, TrendUpIcon } from "./Icons";

/** Up, down or level against an earlier time (all of last week by default), to the minute. */
export function Trend({ now, before, than = "last week" }: { now: number; before: number; than?: string }) {
  const diff = Math.floor(now / 60_000) - Math.floor(before / 60_000);
  const label =
    diff === 0 ? `Same as ${than}`
    : `${formatDuration(Math.abs(diff) * 60_000)} ${diff > 0 ? "more" : "less"} than ${than}`;
  return (
    <span className={`trend ${diff > 0 ? "up" : diff < 0 ? "down" : "flat"}`} role="img" aria-label={label} title={label}>
      {diff > 0 ? <TrendUpIcon /> : diff < 0 ? <TrendDownIcon /> : <TrendFlatIcon />}
    </span>
  );
}

/** The change from `before` to `now` as a percentage like a stock's: "+12%", "−30%", "new" from nothing, "–" for no time at all. */
export function changeText(now: number, before: number): string {
  const a = Math.floor(now / 60_000);
  const b = Math.floor(before / 60_000);
  if (b === 0) return a > 0 ? "new" : "–";
  const pct = Math.round(((a - b) / b) * 100);
  return pct > 0 ? `+${pct}%` : pct < 0 ? `−${-pct}%` : "0%";
}
