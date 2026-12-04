// The controls the Time and Goals tabs share, in the same place on both: the all-time total, the range
// buttons and the goal chips under the chart. The picked range and the hidden goals are shared too, so
// switching tabs keeps them (`ChartPrefsProvider` in App; without it each screen keeps its own).
import { createContext, useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { PALETTE, goalColor } from "../palette";
import { RANGES, type Range } from "../stats";
import { formatDuration } from "../time";
import type { Goal } from "../types";

export const RANGE_NAMES: Record<Range, string> = { day: "Day", week: "Week", month: "Month", year: "Year" };

export interface ChartPrefs {
  range: Range;
  setRange: (r: Range) => void;
  hidden: ReadonlySet<string>;
  setHidden: (h: ReadonlySet<string>) => void;
}

function usePrefsState(): ChartPrefs {
  const [range, setRange] = useState<Range>("week");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  return useMemo(() => ({ range, setRange, hidden, setHidden }), [range, hidden]);
}

const PrefsContext = createContext<ChartPrefs | null>(null);

export function ChartPrefsProvider({ children }: { children: ReactNode }) {
  return <PrefsContext.Provider value={usePrefsState()}>{children}</PrefsContext.Provider>;
}

/** The shared range and hidden goals, or this screen's own without a provider. */
export function useChartPrefs(): ChartPrefs {
  const own = usePrefsState();
  return useContext(PrefsContext) ?? own;
}

/** `hidden` with goal `id` shown or hidden; the last of `shown` stays. */
export function toggled(hidden: ReadonlySet<string>, id: string, shown: number): ReadonlySet<string> {
  const next = new Set(hidden);
  if (next.has(id)) next.delete(id);
  else if (shown > 1) next.add(id);
  return next;
}

export function TotalLine({ ms }: { ms: number }) {
  return (
    <p className="time-total">
      <strong>{formatDuration(ms)}</strong> <span className="muted">in total</span>
    </p>
  );
}

export function RangeButtons({ available, range, onPick }: { available: Range[]; range: Range; onPick: (r: Range) => void }) {
  return (
    <div className="range-buttons" role="group" aria-label="Range">
      {RANGES.filter((r) => available.includes(r)).map((r) => (
        <button key={r} type="button" aria-pressed={r === range} className={r === range ? "on" : ""} onClick={() => onPick(r)}>
          {RANGE_NAMES[r]}
        </button>
      ))}
    </div>
  );
}

export function GoalChips({ goals, hidden, onToggle }: { goals: Goal[]; hidden: ReadonlySet<string>; onToggle: (id: string) => void }) {
  return (
    <div className="goal-chips" role="group" aria-label="Goals in the chart">
      {goals.map((g) => {
        const on = !hidden.has(g.id);
        return (
          <button key={g.id} type="button" className={on ? "chip on" : "chip"} aria-pressed={on} onClick={() => onToggle(g.id)}
                  style={{ "--goal": PALETTE[goalColor(g)] } as CSSProperties}>
            <span className="swatch" aria-hidden="true" />{g.name}
          </button>
        );
      })}
    </div>
  );
}
