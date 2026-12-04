// The controls the Time and Goals tabs and the goal detail share: the all-time total, the range buttons,
// the chips under the Goals and goal detail charts and the chart type icons under the time chart. The picked range,
// chart type and hidden goals are shared too, so switching tabs keeps them, and saved on the phone, so
// reopening the app keeps them (`ChartPrefsProvider` in App; without it each screen keeps its own, unsaved).
import { GroupedBarsIcon, LinesIcon, StackedBarsIcon } from "./Icons";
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

/** How the time chart draws its series: bars side by side, bars stacked, or one line per series. */
export type ChartKind = "grouped" | "stacked" | "lines";
export const CHART_KINDS: ChartKind[] = ["grouped", "stacked", "lines"];
export const KIND_NAMES: Record<ChartKind, string> = { grouped: "Bars side by side", stacked: "Stacked bars", lines: "Lines" };

export interface ChartPrefs {
  range: View;
  setRange: (r: View) => void;
  kind: ChartKind;
  setKind: (k: ChartKind) => void;
  hidden: ReadonlySet<string>;
  setHidden: (h: ReadonlySet<string>) => void;
}

/** Where the range, chart type and hidden goals are saved on the phone (no personal data: names and goal ids). */
export const PREFS_KEY = "stoa.chartPrefs";

interface SavedPrefs { range: View; kind: ChartKind; hidden: string[] }
const DEFAULTS: SavedPrefs = { range: "week", kind: "grouped", hidden: [] };

/** The saved range, chart type and hidden goals; the defaults for whatever is not usable. */
export function loadPrefs(storage: Pick<Storage, "getItem"> | null): SavedPrefs {
  try {
    const saved = JSON.parse(storage?.getItem(PREFS_KEY) ?? "null") as { range?: unknown; kind?: unknown; hidden?: unknown } | null;
    return {
      range: VIEWS.find((r) => r === saved?.range) ?? DEFAULTS.range,
      kind: CHART_KINDS.find((k) => k === saved?.kind) ?? DEFAULTS.kind,
      hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter((h): h is string => typeof h === "string") : [],
    };
  } catch {
    return { ...DEFAULTS };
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
  const [initial] = useState(() => (persist ? loadPrefs(storage()) : DEFAULTS));
  const [range, setRange] = useState<View>(initial.range);
  const [kind, setKind] = useState<ChartKind>(initial.kind);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set(initial.hidden));
  useEffect(() => {
    if (!persist) return;
    try {
      storage()?.setItem(PREFS_KEY, JSON.stringify({ range, kind, hidden: [...hidden] }));
    } catch {
      // Storage full or blocked: the choice still holds until the app closes.
    }
  }, [persist, range, kind, hidden]);
  return useMemo(() => ({ range, setRange, kind, setKind, hidden, setHidden }), [range, kind, hidden]);
}

const PrefsContext = createContext<ChartPrefs | null>(null);

export function ChartPrefsProvider({ children }: { children: ReactNode }) {
  return <PrefsContext.Provider value={usePrefsState(true)}>{children}</PrefsContext.Provider>;
}

/** The shared range, chart type and hidden goals, or this screen's own without a provider. */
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

export function GoalChips({ goals, hidden, onToggle }: { goals: Pick<Goal, "id" | "name" | "color">[]; hidden: ReadonlySet<string>; onToggle: (id: string) => void }) {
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

const KIND_ICONS: Record<ChartKind, () => ReactNode> = { grouped: GroupedBarsIcon, stacked: StackedBarsIcon, lines: LinesIcon };

/** The chart type icons, right under the time chart. */
export function ChartKindButtons({ kind, onPick }: { kind: ChartKind; onPick: (k: ChartKind) => void }) {
  return (
    <div className="chart-kinds" role="group" aria-label="Chart type">
      {CHART_KINDS.map((k) => {
        const KindIcon = KIND_ICONS[k];
        return (
          <button key={k} type="button" className={k === kind ? "icon on" : "icon"} aria-pressed={k === kind} aria-label={KIND_NAMES[k]} title={KIND_NAMES[k]} onClick={() => onPick(k)}>
            <KindIcon />
          </button>
        );
      })}
    </div>
  );
}
