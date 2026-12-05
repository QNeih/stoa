// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ChartPrefsProvider, PREFS_KEY, loadPrefs, toggled, useChartPrefs, visibleGoals, type ChartPrefs } from "../src/components/ChartControls";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const goals = [{ id: "a" }, { id: "b" }, { id: "c" }];
const store = (value: string | null) => ({ getItem: () => value });

describe("chart prefs", () => {
  afterEach(() => localStorage.clear());

  it("read the saved ranges per chart, chart type and hidden goals, and fall back on anything else", () => {
    expect(loadPrefs(store(JSON.stringify({ ranges: { goals: "month", craft: "max", body: "decade" }, kind: "lines", hidden: ["a", 3] }))))
      .toEqual({ ranges: { goals: "month", craft: "max" }, kind: "lines", hidden: ["a"] });
    // A single range saved before charts kept their own is the Goals tab's.
    expect(loadPrefs(store(JSON.stringify({ range: "year", kind: "pie" })))).toEqual({ ranges: { goals: "year" }, kind: "grouped", hidden: [] });
    expect(loadPrefs(store("{not json"))).toEqual({ ranges: {}, kind: "grouped", hidden: [] });
    expect(loadPrefs(null)).toEqual({ ranges: {}, kind: "grouped", hidden: [] });
  });

  it("show every goal when all are hidden, and keep ids of goals another tab has no chip for", () => {
    expect(visibleGoals(goals, new Set(["a", "b", "c"]))).toEqual(goals);
    expect([...toggled(new Set(["a", "b", "c"]), "a", goals)]).toEqual(["a"]);
    expect([...toggled(new Set(["x"]), "b", goals)].sort()).toEqual(["b", "x"]);
    // The last goal shown stays.
    expect([...toggled(new Set(["a", "b"]), "c", goals)].sort()).toEqual(["a", "b"]);
  });

  it("are saved on the phone and restored when the app opens again", () => {
    let prefs!: ChartPrefs;
    const Probe = () => {
      prefs = useChartPrefs();
      return null;
    };
    const mount = () => {
      const root = createRoot(document.createElement("div"));
      act(() => root.render(<ChartPrefsProvider><Probe /></ChartPrefsProvider>));
      return root;
    };
    let root = mount();
    act(() => {
      prefs.setRange("goals", "month");
      prefs.setRange("craft", "max");
      prefs.setKind("stacked");
      prefs.setHidden(new Set(["family"]));
    });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ ranges: { goals: "month", craft: "max" }, kind: "stacked", hidden: ["family"] });
    act(() => root.unmount());
    root = mount();
    expect([prefs.rangeOf("goals"), prefs.rangeOf("craft"), prefs.rangeOf("body")]).toEqual(["month", "max", "week"]);
    expect(prefs.kind).toBe("stacked");
    expect([...prefs.hidden]).toEqual(["family"]);
    act(() => root.unmount());
  });
});
