// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { dayOf } from "../src/logs";
import { GoalsScreen } from "../src/screens/Goals";
import { StoaProvider, loadData } from "../src/state";
import type { Config, LogEntry, StoredEntry } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeStore {
  constructor(public config: Config, public entries: StoredEntry[]) {}
  getConfig = async () => this.config;
  allEntries = async () => this.entries;
  allChecks = async () => [];
  getTimer = async () => null;
  getPlan = async () => null;
  isPlanDirty = async () => false;
  getAccount = async () => null;
  getSyncStatus = async () => null;
  dirtyDays = async () => [];
  isConfigDirty = async () => false;
}

const config: Config = {
  goals: [
    { id: "craft", name: "Craft", rank: 1, archived: false, color: "sage" },
    { id: "body", name: "Body", rank: 2, archived: false, color: "rose" },
  ],
  subGoals: [
    { id: "read", goal: "craft", name: "Read", archived: false, created: "" },
    { id: "walk", goal: "body", name: "Walk", archived: false, created: "" },
  ],
  results: [],
};

let n = 0;
const session = (subGoal: string, day: string, minutes: number): StoredEntry => {
  const start = `${day}T09:00:00+01:00`;
  const e: LogEntry = { type: "session", subGoal, task: "", start, end: new Date(Date.parse(start) + minutes * 60_000).toISOString(), note: "" };
  return { ...e, id: ++n, uid: `u${n}`, day: dayOf(e) };
};

describe("Goals tab chart and list", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-23T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function render(entries: StoredEntry[]) {
    const store = new FakeStore(config, entries);
    const initial = await loadData(store as unknown as Store);
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><GoalsScreen /></StoaProvider>));
  }

  const rangeButtons = () => [...container.querySelectorAll<HTMLButtonElement>(".range-buttons button")];

  it("shows an empty-state message without sessions, and the chart from the first session on", async () => {
    await render([]);
    expect(rangeButtons()).toHaveLength(0);
    expect(container.textContent).toContain("No time logged yet");
    act(() => root.unmount());
    root = createRoot(container);
    await render([session("read", "2026-11-23", 30)]);
    // Week shows the last 7 days, empty ones included.
    expect(container.querySelectorAll(".bar")).toHaveLength(7);
  });

  it("always offers Day, Week, Month, Year and Max, week selected first", async () => {
    await render([session("read", "2026-11-16", 60), session("walk", "2026-11-23", 30)]);
    expect(rangeButtons().map((b) => b.textContent)).toEqual(["Day", "Week", "Month", "Year", "Max"]);
    expect(rangeButtons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false", "false"]);
  });

  it("shows the all-time total and switches range with a single selection; Max shows all time", async () => {
    await render([session("read", "2025-10-05", 60), session("read", "2026-11-16", 60), session("walk", "2026-11-23", 30)]);
    expect(container.querySelector(".time-total")!.textContent).toBe("2.50h in total");
    act(() => rangeButtons()[3].click());
    expect(rangeButtons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "true", "false"]);
    // Year: the last 12 months, one bar group each.
    expect(container.querySelectorAll(".bar")).toHaveLength(12);
    expect(container.querySelector(".readout-head")!.textContent).toContain("Last 12 months");
    // Day: the last 24 hours by hour.
    act(() => rangeButtons()[0].click());
    expect(container.querySelectorAll(".bar")).toHaveLength(24);
    // Max: October 2025 to November 2026 by month, 14 bars.
    act(() => rangeButtons()[4].click());
    expect(container.querySelectorAll(".bar")).toHaveLength(14);
    expect(container.querySelector(".readout-head")!.textContent).toContain("2.50h");
  });

  const click = (el: Element) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const chips = () => [...container.querySelectorAll<HTMLButtonElement>(".breakdown .chip-toggle")];
  const rows = () => chips().map((r) => [...r.children].map((c) => c.textContent));
  const ticks = () => [...container.querySelectorAll("svg > g:not(.bar) > text")].map((t) => t.textContent);

  it("shows a tapped bar's total per goal in the list, and every bar in view when none or the same one is tapped", async () => {
    await render([session("read", "2026-11-18", 60), session("walk", "2026-11-18", 30), session("walk", "2026-11-23", 15)]);
    expect(rows()).toEqual([["Craft", "1.00h"], ["Body", "0.75h"]]);
    // The second day of the week, 18/11.
    const bar = container.querySelectorAll(".bar")[1];
    click(bar);
    expect(container.querySelector(".readout-head")!.textContent).toContain("1.50h");
    expect(rows()).toEqual([["Craft", "1.00h"], ["Body", "0.50h"]]);
    expect(container.querySelector(".sr-only table")).not.toBeNull();
    // One thin bar per goal, side by side: Craft and Body on 18/11.
    expect(bar.querySelectorAll("rect[fill^='#']")).toHaveLength(2);
    expect(container.querySelector("svg")!.getAttribute("aria-label")).toContain("18/11 1.50h");
    click(container.querySelectorAll(".bar")[1]);
    expect(rows()).toHaveLength(2);
    expect(rows()[1][1]).toBe("0.75h");
  });

  it("hides a goal's bars with its row in the list, so the axis shrinks to the goals shown, but never the last goal", async () => {
    await render([session("read", "2026-11-18", 300), session("walk", "2026-11-19", 30)]);
    expect(container.querySelector(".goal-chips")).toBeNull();
    expect(ticks().at(-1)).toBe("6h");
    click(chips()[0]);
    expect(chips().map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(ticks().at(-1)).toBe("30m");
    // A hidden goal keeps its row and time; the readout counts the goals shown.
    expect(rows()).toEqual([["Craft", "5.00h"], ["Body", "0.50h"]]);
    expect(container.querySelector(".readout-head")!.textContent).toContain("0.50h");
    click(chips()[1]);
    expect(chips()[1].getAttribute("aria-pressed")).toBe("true");
    click(chips()[0]);
    expect(ticks().at(-1)).toBe("6h");
  });

  it("lists goals without time in view too, so each can be shown or hidden", async () => {
    await render([session("read", "2026-11-18", 60)]);
    expect(rows()).toEqual([["Craft", "1.00h"], ["Body", "0.00h"]]);
  });

  it("draws side-by-side bars, stacked bars or lines, picked with the icons under the chart", async () => {
    await render([session("read", "2026-11-18", 60), session("walk", "2026-11-18", 60)]);
    const kinds = () => [...container.querySelectorAll<HTMLButtonElement>(".chart-kinds button")];
    expect(kinds().map((b) => b.getAttribute("aria-label"))).toEqual(["Bars side by side", "Stacked bars", "Lines"]);
    expect(kinds().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(ticks().at(-1)).toBe("1h 30m");
    // Stacked: one bar of 2h on 18/11, so the axis grows.
    click(kinds()[1]);
    expect(container.querySelectorAll(".bar")[1].querySelectorAll("rect[fill^='#']")).toHaveLength(2);
    expect(ticks().at(-1)).toBe("3h");
    click(kinds()[2]);
    expect(container.querySelectorAll(".series-lines polyline")).toHaveLength(2);
    expect(container.querySelectorAll(".bar rect[fill^='#']")).toHaveLength(0);
  });

  const head = () => [...container.querySelectorAll(".breakdown-head > *")].map((h) => h.textContent);
  const pickKind = (label: string) => click(container.querySelector(`.chart-kinds button[aria-label='${label}']`)!);

  it("lists each goal's total and share for stacked bars, and only the total for side-by-side bars", async () => {
    await render([session("read", "2026-11-18", 60), session("walk", "2026-11-18", 30), session("walk", "2026-11-23", 15)]);
    expect(head()).toEqual(["Goal", "Total ↓"]);
    pickKind("Stacked bars");
    expect(head()).toEqual(["Goal", "Total ↓", "Share"]);
    expect(rows()).toEqual([["Craft", "1.00h", "57%"], ["Body", "0.75h", "43%"]]);
    // A hidden goal has no share; the shown ones share the time shown.
    click(chips()[1]);
    expect(rows()).toEqual([["Craft", "1.00h", "100%"], ["Body", "0.75h", ""]]);
  });

  it("plots all-time totals as lines, labelled Total, and lists each total with its growth in the view", async () => {
    // Craft has 2h from before the week, Body starts this week.
    await render([session("read", "2026-11-01", 120), session("read", "2026-11-18", 60), session("walk", "2026-11-19", 60)]);
    pickKind("Lines");
    expect(container.querySelector(".chart-label")!.textContent).toBe("Total");
    expect(head()).toEqual(["Goal", "Total ↓", "Growth"]);
    expect(rows()).toEqual([["Craft", "3.00h", "+50%"], ["Body", "1.00h", "new"]]);
    expect(ticks().at(-1)).toBe("3h");
    // Up to 18/11: Body has nothing yet.
    click(container.querySelectorAll(".bar")[1]);
    expect(container.querySelector(".readout-head")!.textContent).toContain("Last 7 days, up to 18/11");
    expect(rows()).toEqual([["Craft", "3.00h", "+50%"], ["Body", "0.00h", "–"]]);
  });

  it("sorts the list by total, most first, and by goal name; a second tap flips the order", async () => {
    await render([session("read", "2026-11-18", 20), session("walk", "2026-11-19", 30)]);
    const names = () => rows().map((r) => r[0]);
    const head = (i: number) => container.querySelectorAll<HTMLButtonElement>(".breakdown-head button")[i];
    expect(names()).toEqual(["Body", "Craft"]);
    click(head(1));
    expect(names()).toEqual(["Craft", "Body"]);
    click(head(0));
    expect(names()).toEqual(["Body", "Craft"]);
    expect(container.querySelector("[aria-sort='ascending']")!.textContent).toContain("Goal");
    click(head(0));
    expect(names()).toEqual(["Craft", "Body"]);
  });
});
