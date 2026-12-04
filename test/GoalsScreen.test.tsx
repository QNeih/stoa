// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { GoalsScreen } from "../src/screens/Goals";
import { StoaProvider, loadData } from "../src/state";
import type { Config, StoredEntry } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The part of the phone's store the Goals tab uses, in memory. Signed out, so nothing syncs. */
class FakeStore {
  constructor(
    public config: Config,
    public entries: StoredEntry[],
  ) {}
  getConfig = async () => this.config;
  setConfig = async (c: Config) => void (this.config = c);
  isConfigDirty = async () => false;
  allEntries = async () => this.entries;
  allChecks = async () => [];
  getTimer = async () => null;
  getPlan = async () => null;
  isPlanDirty = async () => false;
  getAccount = async () => null;
  getSyncStatus = async () => null;
  dirtyDays = async () => [];
}

// 2026-11-23 is a Monday.
const at = (day: string, time: string) => `${day}T${time}:00+01:00`;
const session = (subGoal: string, day: string, from: string, to: string, i: number): StoredEntry => ({
  type: "session",
  subGoal,
  task: "",
  start: at(day, from),
  end: at(day, to),
  note: "",
  id: i,
  uid: `u${i}`,
  day,
});

const config: Config = {
  goals: [
    { id: "mind", name: "Mind", rank: 1, archived: false, color: "lavender" },
    { id: "craft", name: "Craft", rank: 2, archived: false, color: "sage" },
    { id: "body", name: "Body", rank: 3, archived: false, color: "rose" },
    { id: "old", name: "Old", rank: 4, archived: true, color: "sky" },
  ],
  subGoals: [
    { id: "meditate", goal: "mind", name: "Meditate", archived: false, created: "" },
    { id: "read", goal: "craft", name: "Read", archived: false, created: "" },
    { id: "write", goal: "craft", name: "Write", archived: false, created: "" },
    { id: "draw", goal: "craft", name: "Draw", archived: true, created: "" },
    { id: "walk", goal: "body", name: "Walk", archived: false, created: "" },
  ],
  results: [],
};

const entries = (): StoredEntry[] => [
  session("walk", "2026-11-23", "08:00", "10:00", 1),
  session("read", "2026-11-23", "07:00", "08:00", 2),
  session("read", "2026-11-20", "07:00", "07:45", 3),
  session("draw", "2026-11-22", "07:00", "07:30", 4),
  // Mind: only long ago, so it is neglected and has no time this week.
  session("meditate", "2026-11-01", "07:00", "07:20", 5),
];

describe("Goals tab", () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: FakeStore;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(at("2026-11-23", "10:30")));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    location.hash = "";
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function render(goalId?: string): Promise<void> {
    store = new FakeStore(config, entries());
    const initial = await loadData(store as unknown as Store);
    act(() =>
      root.render(
        <StoaProvider store={store as unknown as Store} initial={initial}>
          <GoalsScreen goalId={goalId} />
        </StoaProvider>,
      ),
    );
  }

  const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
  const cards = () => [...container.querySelectorAll(".goal-card")];
  const text = (el: Element, sel: string) => el.querySelector(sel)!.textContent;
  const click = async (el: Element | null) => {
    act(() => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await settle();
  };
  const buttonByText = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === label)!;
  const longPress = async (el: Element) => {
    act(() => void el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    await act(() => vi.advanceTimersByTimeAsync(600));
  };
  const typeName = (name: string) => {
    const input = container.querySelector<HTMLInputElement>("input[aria-label=Name]")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, name);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("lists active goals by their total in the view and marks the ones without time in 7 days as neglected", async () => {
    await render();
    // Week view, the last 7 days: Craft 2h 15m (45m Friday, the archived Draw's 30m, 1h today), Body 2h, Mind nothing.
    expect(cards().map((c) => [text(c, ".goal-title"), text(c, ".goal-week")])).toEqual([
      ["Craft", "2h 15m Last 7 days"],
      ["Body", "2h 00m Last 7 days"],
      ["Mind", "0m Last 7 days"],
    ]);
    expect(cards()[0].textContent).toContain("2h 15m all time");
    expect(cards().map((c) => !!c.querySelector(".neglected"))).toEqual([false, false, true]);
    expect(cards()[2].querySelector(".neglected")!.textContent).toBe("Neglected");
    // The archived goal is not a card but sits in the Archived section.
    expect(container.querySelector("section")!.textContent).toContain("Old");
  });

  it("shows what today added, with the trend against yesterday", async () => {
    await render();
    expect(text(cards()[0], ".step")).toBe("+1h 00m today");
    // Craft: 1h this morning against the archived Draw's 30m yesterday.
    expect(cards()[0].querySelector(".trend.up")!.getAttribute("aria-label")).toBe("30m more than yesterday");
    expect(cards()[1].querySelector(".trend.up")!.getAttribute("aria-label")).toBe("2h 00m more than yesterday");
  });

  it("renames, recolours and archives a goal from the long-press menu", async () => {
    await render();
    await longPress(cards()[0]);
    expect(container.querySelector(".sheet")).not.toBeNull();
    await click(buttonByText("Cancel"));
    // The press that opened the menu does not open the detail.
    await click(cards()[0]);
    expect(location.hash).toBe("");

    await longPress(cards()[0]);
    await click(buttonByText("Rename"));
    typeName("Making");
    await click(buttonByText("Save"));
    expect(store.config.goals.find((g) => g.id === "craft")!.name).toBe("Making");
    expect(container.querySelector(".sheet")).toBeNull();

    await longPress(cards()[0]);
    await click(buttonByText("Change colour"));
    expect(container.querySelectorAll(".swatches .pick")).toHaveLength(8);
    await click(buttonByText("Sky"));
    expect(store.config.goals.find((g) => g.id === "craft")!.color).toBe("sky");

    await longPress(cards()[0]);
    await click(buttonByText("Archive"));
    expect(store.config.goals.find((g) => g.id === "craft")!.archived).toBe(true);
    expect(cards().map((c) => text(c, ".goal-title"))).toEqual(["Body", "Mind"]);
    // Nothing is deleted: the goal keeps its sub-goals and time, and can be restored.
    expect(store.config.subGoals).toHaveLength(5);
    const restore = [...container.querySelectorAll("section button")].find((b) => b.closest("li")!.textContent!.includes("Making"));
    await click(restore!);
    expect(cards()).toHaveLength(3);
  });

  it("compares goals as running totals, sharing the Time tab's controls, and hides goals with their chips", async () => {
    await render();
    const chips = () => [...container.querySelectorAll<HTMLButtonElement>(".goal-chips .chip")];
    const ticks = () => [...container.querySelectorAll("svg > g:not(.bar) > text")].map((t) => t.textContent);
    expect(container.querySelector(".time-total")!.textContent).toContain("4h 35m");
    expect([...container.querySelectorAll(".range-buttons button")].map((b) => b.textContent)).toEqual(["Day", "Week", "Month", "Year", "Max"]);
    expect(container.querySelector(".range-buttons button[aria-pressed=true]")!.textContent).toBe("Week");
    expect(chips().map((c) => c.textContent)).toEqual(["Mind", "Craft", "Body"]);
    expect(container.querySelectorAll(".goal-line")).toHaveLength(3);
    // Each line starts at nothing and climbs: Craft's 2h 15m total tops the axis.
    const craft = container.querySelectorAll(".goal-line")[1].getAttribute("points")!.split(" ");
    // A start point and one per day of the week.
    expect(craft).toHaveLength(8);
    expect(ticks().at(-1)).toBe("3h");
    // Hide Craft and Body: Mind has no time this week, so the axis is at its smallest.
    await click(chips()[1]);
    await click(chips()[2]);
    expect(chips().map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(cards().map((c) => text(c, ".goal-title"))).toEqual(["Mind"]);
    expect(ticks().at(-1)).toBe("15m");
    // The last goal shown stays.
    await click(chips()[0]);
    expect(cards()).toHaveLength(1);
    await click(chips()[1]);
    expect(cards()).toHaveLength(2);
  });

  it("shows the totals up to a tapped point, and the latest again on a second tap", async () => {
    await render();
    const points = () => [...container.querySelectorAll<SVGGElement>("svg .bar")];
    const head = () => container.querySelector(".readout-head")!.textContent;
    expect(head()).toBe("Last 7 daysadded today");
    await click(points().at(-2)!);
    expect(head()).toBe("Last 7 days, up to 22/11added 22/11");
    expect(cards().map((c) => [text(c, ".goal-title"), text(c, ".goal-week")])).toEqual([
      ["Craft", "1h 15m Last 7 days, up to 22/11"],
      ["Mind", "0m Last 7 days, up to 22/11"],
      ["Body", "0m Last 7 days, up to 22/11"],
    ]);
    await click(points().at(-2)!);
    expect(head()).toBe("Last 7 daysadded today");
  });

  it("opens the goal detail on a tap", async () => {
    await render();
    await click(cards()[0]);
    expect(location.hash).toBe("#/goals/craft");
  });

  it("lays out a goal like the Goals tab, over its sub-goals, and restores archived sub-goals", async () => {
    await render("craft");
    const rows = () => cards().map((c) => [text(c, ".goal-title"), text(c, ".goal-week"), text(c, ".goal-meta")]);
    const chips = () => [...container.querySelectorAll<HTMLButtonElement>(".goal-chips .chip")];
    // The goal's all-time total counts the archived Draw's 30m; the list and chips leave Draw out.
    expect(container.querySelector(".time-total")!.textContent).toContain("2h 15m");
    expect(chips().map((c) => c.textContent)).toEqual(["Read", "Write"]);
    expect(rows()).toEqual([
      ["Read", "1h 45m Last 7 days", "1h 45m all time"],
      ["Write", "0m Last 7 days", "0m all time"],
    ]);
    // Running totals, one line per sub-goal, and a back link to the list.
    expect(container.querySelectorAll(".goal-line")).toHaveLength(2);
    expect(container.querySelector("a.back")!.getAttribute("href")).toBe("#/goals");
    expect(container.textContent).toContain("Archived sub-goals");

    // A chip hides its sub-goal's line and row; the last one stays.
    await click(chips()[1]);
    expect(container.querySelectorAll(".goal-line")).toHaveLength(1);
    expect(rows().map((r) => r[0])).toEqual(["Read"]);
    await click(chips()[0]);
    expect(chips()[0].getAttribute("aria-pressed")).toBe("true");
    await click(chips()[1]);

    // A tap on a row opens its menu.
    await click(cards()[1]);
    await click(buttonByText("Rename"));
    typeName("Compose");
    await click(buttonByText("Save"));
    expect(store.config.subGoals.find((h) => h.id === "write")!.name).toBe("Compose");

    await click(cards()[1]);
    await click(buttonByText("Archive"));
    expect(store.config.subGoals.find((h) => h.id === "write")!.archived).toBe(true);
    expect(cards()).toHaveLength(1);

    await click(buttonByText("Restore"));
    expect(cards()).toHaveLength(2);
  });
});
