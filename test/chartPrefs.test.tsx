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

  it("read a saved range and hidden goals, and fall back on anything else", () => {
    expect(loadPrefs(store(JSON.stringify({ range: "month", kind: "lines", hidden: ["a", 3] })))).toEqual({ range: "month", kind: "lines", hidden: ["a"] });
    expect(loadPrefs(store(JSON.stringify({ range: "decade", kind: "pie" })))).toEqual({ range: "week", kind: "grouped", hidden: [] });
    expect(loadPrefs(store("{not json"))).toEqual({ range: "week", kind: "grouped", hidden: [] });
    expect(loadPrefs(null)).toEqual({ range: "week", kind: "grouped", hidden: [] });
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
      prefs.setRange("month");
      prefs.setKind("stacked");
      prefs.setHidden(new Set(["family"]));
    });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ range: "month", kind: "stacked", hidden: ["family"] });
    act(() => root.unmount());
    root = mount();
    expect(prefs.range).toBe("month");
    expect(prefs.kind).toBe("stacked");
    expect([...prefs.hidden]).toEqual(["family"]);
    act(() => root.unmount());
  });
});
