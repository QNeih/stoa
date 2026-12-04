// The controls the Time and Goals tabs share, in the same place on both: the all-time total, the range
// buttons and the goal chips under the chart. The picked range and the hidden goals are shared too, so
// switching tabs keeps them, and saved on the phone, so reopening the app keeps them
// (`ChartPrefsProvider` in App; without it each screen keeps its own, unsaved).
import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { PALETTE, goalColor } from "../palette";
import { VIEWS, type View } from "../stats";
import { formatDuration } from "../time";
import type { Goal } from "../types";

export const RANGE_NAMES: Record<View, string> = { day: "Day", week: "Week", month: "Month", year: "Year", max: "Max" };

/** What each range button shows, for headings. */
export const VIEW_SPANS: Record<View, string> = {
  day: "Last 24 hours", week: "Last 7 days", month: "Last 30 days", year: "Last 12 months", max: "All time",
};

export interface ChartPrefs {
  range: View;
  setRange: (r: View) => void;
  hidden: ReadonlySet<string>;
  setHidden: (h: ReadonlySet<string>) => void;
}

/** Where the range and hidden goals are saved on the phone (no personal data: a range and goal ids). */
export const PREFS_KEY = "stoa.chartPrefs";

/** The saved range and hidden goals; the defaults when nothing usable is saved. */
export function loadPrefs(storage: Pick<Storage, "getItem"> | null): { range: View; hidden: string[] } {
  try {
    const saved = JSON.parse(storage?.getItem(PREFS_KEY) ?? "null") as { range?: unknown; hidden?: unknown } | null;
    return {
      range: VIEWS.find((r) => r === saved?.range) ?? "week",
      hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter((h): h is string => typeof h === "string") : [],
    };
  } catch {
    return { range: "week", hidden: [] };
  }
}

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

function usePrefsState(persist: boolean): ChartPrefs {
  const [initial] = useState(() => (persist ? loadPrefs(storage()) : { range: "week" as View, hidden: [] }));
  const [range, setRange] = useState<View>(initial.range);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set(initial.hidden));
  useEffect(() => {
    if (!persist) return;
    try {
      storage()?.setItem(PREFS_KEY, JSON.stringify({ range, hidden: [...hidden] }));
    } catch {
      // Storage full or blocked: the choice still holds until the app closes.
    }
  }, [persist, range, hidden]);
  return useMemo(() => ({ range, setRange, hidden, setHidden }), [range, hidden]);
}

const PrefsContext = createContext<ChartPrefs | null>(null);

export function ChartPrefsProvider({ children }: { children: ReactNode }) {
  return <PrefsContext.Provider value={usePrefsState(true)}>{children}</PrefsContext.Provider>;
}

/** The shared range and hidden goals, or this screen's own without a provider. */
export function useChartPrefs(): ChartPrefs {
  const own = usePrefsState(false);
  return useContext(PrefsContext) ?? own;
}

/** The goals not hidden; all of them when every one is hidden (a saved choice can outlive the goals shown). */
export function visibleGoals<G extends { id: string }>(goals: G[], hidden: ReadonlySet<string>): G[] {
  const shown = goals.filter((g) => !hidden.has(g.id));
  return shown.length ? shown : goals;
}

/**
 * `hidden` with goal `id` of `goals` shown or hidden; the last goal shown stays. Ids of goals not in
 * `goals` stay as they are, so a goal hidden on one tab stays hidden where it has no chip.
 */
export function toggled(hidden: ReadonlySet<string>, id: string, goals: { id: string }[]): ReadonlySet<string> {
  const shown = new Set(visibleGoals(goals, hidden).map((g) => g.id));
  const next = new Set(hidden);
  for (const g of goals) if (shown.has(g.id)) next.delete(g.id);
  if (shown.has(id)) {
    if (shown.size > 1) next.add(id);
  } else next.delete(id);
  return next;
}

export function TotalLine({ ms }: { ms: number }) {
  return (
    <p className="time-total">
      <strong>{formatDuration(ms)}</strong> <span className="muted">in total</span>
    </p>
  );
}

/** Day, Week, Month, Year and Max, always all five and equally wide. */
export function RangeButtons({ range, onPick }: { range: View; onPick: (r: View) => void }) {
  return (
    <div className="range-buttons" role="group" aria-label="Range">
      {VIEWS.map((r) => (
        <button key={r} type="button" aria-pressed={r === range} className={r === range ? "on" : ""} onClick={() => onPick(r)}>
          {RANGE_NAMES[r]}
        </button>
      ))}
    </div>
  );
}

export function GoalChips({ goals, hidden, onToggle }: { goals: Goal[]; hidden: ReadonlySet<string>; onToggle: (id: string) => void }) {
  const shown = new Set(visibleGoals(goals, hidden).map((g) => g.id));
  return (
    <div className="goal-chips" role="group" aria-label="Goals in the chart">
      {goals.map((g) => {
        const on = shown.has(g.id);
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
