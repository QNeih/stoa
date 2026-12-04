// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { dayOf } from "../src/logs";
import { TimeScreen } from "../src/screens/Time";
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

describe("Time screen", () => {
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
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><TimeScreen /></StoaProvider>));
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
    expect(container.querySelector(".time-total")!.textContent).toContain("2h 30m");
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
    expect(container.querySelector(".readout-head")!.textContent).toContain("2h 30m");
  });

  const click = (el: Element) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const chips = () => [...container.querySelectorAll<HTMLButtonElement>(".goal-chips .chip")];
  const rows = () => [...container.querySelectorAll(".breakdown tbody tr")].map((r) => [...r.children].map((c) => c.textContent));
  const ticks = () => [...container.querySelectorAll("svg > g:not(.bar) > text")].map((t) => t.textContent);

  it("shows a tapped bar's time per goal in the table, and every bar in view when none or the same one is tapped", async () => {
    await render([session("read", "2026-11-18", 60), session("walk", "2026-11-18", 30), session("walk", "2026-11-23", 15)]);
    expect(chips().map((c) => c.textContent)).toEqual(["Craft", "Body"]);
    expect(rows()).toEqual([["Craft", "1h 00m", "57%"], ["Body", "45m", "43%"]]);
    // The second day of the week, 18/11.
    const bar = container.querySelectorAll(".bar")[1];
    click(bar);
    expect(container.querySelector(".readout-head")!.textContent).toContain("1h 30m");
    expect(rows()).toEqual([["Craft", "1h 00m", "67%"], ["Body", "30m", "33%"]]);
    expect(container.querySelector(".sr-only table")).not.toBeNull();
    // One thin bar per goal, side by side: Craft and Body on 18/11.
    expect(bar.querySelectorAll("rect[fill^='#']")).toHaveLength(2);
    expect(container.querySelector("svg")!.getAttribute("aria-label")).toContain("1h 30m");
    click(container.querySelectorAll(".bar")[1]);
    expect(rows()).toHaveLength(2);
    expect(rows()[1][1]).toBe("45m");
  });

  it("hides a goal's bars with its chip, so the axis shrinks to the goals shown, but never the last goal", async () => {
    await render([session("read", "2026-11-18", 300), session("walk", "2026-11-19", 30)]);
    expect(ticks().at(-1)).toBe("6h");
    click(chips()[0]);
    expect(chips().map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(ticks().at(-1)).toBe("30m");
    expect(rows()).toEqual([["Body", "30m", "100%"]]);
    click(chips()[1]);
    expect(chips()[1].getAttribute("aria-pressed")).toBe("true");
    click(chips()[0]);
    expect(ticks().at(-1)).toBe("6h");
  });

  it("sorts the table by time, most first, and by goal name; a second tap flips the order", async () => {
    await render([session("read", "2026-11-18", 20), session("walk", "2026-11-19", 30)]);
    const names = () => rows().map((r) => r[0]);
    const head = (i: number) => container.querySelectorAll<HTMLButtonElement>(".breakdown thead button")[i];
    expect(names()).toEqual(["Body", "Craft"]);
    click(head(1));
    expect(names()).toEqual(["Craft", "Body"]);
    click(head(0));
    expect(names()).toEqual(["Body", "Craft"]);
    expect(container.querySelector("th[aria-sort='ascending']")!.textContent).toContain("Goal");
    click(head(0));
    expect(names()).toEqual(["Craft", "Body"]);
  });
});
