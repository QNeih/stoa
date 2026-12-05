// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { ChartPrefsProvider } from "../src/components/ChartControls";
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
  const click = async (el: Element | null) => {
    act(() => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await settle();
  };
  const buttonByText = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === label)!;
  const typeName = (name: string) => {
    const input = container.querySelector<HTMLInputElement>("input[aria-label=Name]")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, name);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  const rows = () => [...container.querySelectorAll(".breakdown .chip")].map((r) => [...r.querySelector(".chip-open")!.children].map((c) => c.textContent));

  it("lists active goals by their total in the view, opens a goal with a tap on its row, and lists archived goals below", async () => {
    await render();
    // Week view, the last 7 days: Craft 2.25h (45m Friday, the archived Draw's 30m, 1h today), Body 2h, Mind nothing.
    expect(rows()).toEqual([["Craft", "2.25h"], ["Body", "2.00h"], ["Mind", "0.00h"]]);
    expect(container.querySelector(".time-total strong")!.textContent).toBe("4.58h in total");
    await click(container.querySelector(".chip-open"));
    expect(location.hash).toBe("#/goals/craft");
    // The archived goal is not in the list but sits in the Archived section, and can be restored.
    expect(container.querySelector("section:not(.readout)")!.textContent).toContain("Old");
    await click(buttonByText("Restore"));
    expect(store.config.goals.find((g) => g.id === "old")!.archived).toBe(false);
  });

  it("shows the goal's name and colour dot left of its total under a Goals top bar, and picks the colour with the dot", async () => {
    await render("craft");
    expect(container.querySelector("header.top h1")!.textContent).toBe("Goals");
    expect(container.querySelector(".time-total h2")!.textContent).toBe("Craft");
    expect(container.querySelector("button[aria-label='Goal menu']")).toBeNull();
    expect(container.querySelector("a.back")).toBeNull();
    await click(container.querySelector(".time-total button[aria-label='Colour of Craft']"));
    expect(container.querySelectorAll(".swatches .pick")).toHaveLength(16);
    await click(buttonByText("Sky"));
    expect(store.config.goals.find((g) => g.id === "craft")!.color).toBe("sky");
    expect(container.querySelector(".sheet")).toBeNull();
  });

  it("lays out a goal like the Goals tab, over its sub-goals, and restores archived sub-goals", async () => {
    await render("craft");
    // The goal's all-time total counts the archived Draw's 30m; Draw has time in view, so it is listed too.
    expect(container.querySelector(".time-total strong")!.textContent).toBe("2.25h in total");
    expect(rows()).toEqual([["Read", "1.75h"], ["Draw", "0.50h"], ["Write", "0.00h"]]);
    expect(container.textContent).toContain("Archived sub-goals");

    // The eye hides its sub-goal; a tap on the row opens its menu.
    const toggles = () => [...container.querySelectorAll<HTMLButtonElement>(".breakdown .row-action")];
    await click(toggles()[0]);
    expect(toggles().map((t) => t.getAttribute("aria-pressed"))).toEqual(["false", "true", "true"]);

    const openRow = (name: string) => click([...container.querySelectorAll(".chip-open")].find((r) => r.textContent!.startsWith(name))!);
    await openRow("Write");
    await click(buttonByText("Rename"));
    typeName("Compose");
    await click(buttonByText("Save"));
    expect(store.config.subGoals.find((h) => h.id === "write")!.name).toBe("Compose");

    await openRow("Compose");
    await click(buttonByText("Archive"));
    expect(store.config.subGoals.find((h) => h.id === "write")!.archived).toBe(true);
    expect(rows().map((r) => r[0])).toEqual(["Read", "Draw"]);

    const restore = [...container.querySelectorAll("li.row")].find((li) => li.textContent!.includes("Compose"))!.querySelector("button");
    await click(restore);
    expect(rows()).toHaveLength(3);
  });

  it("keeps each chart's range: the Goals tab's and each goal page's", async () => {
    store = new FakeStore(config, entries());
    const initial = await loadData(store as unknown as Store);
    const show = (goalId?: string) =>
      act(() => root.render(
        <StoaProvider store={store as unknown as Store} initial={initial}>
          <ChartPrefsProvider><GoalsScreen goalId={goalId} /></ChartPrefsProvider>
        </StoaProvider>,
      ));
    const pick = (label: string) => click([...container.querySelectorAll(".range-buttons button")].find((b) => b.textContent === label)!);
    const picked = () => container.querySelector(".range-buttons button[aria-pressed='true']")!.textContent;
    show();
    await pick("Month");
    show("craft");
    expect(picked()).toBe("Week");
    await pick("Max");
    show();
    expect(picked()).toBe("Month");
    show("craft");
    expect(picked()).toBe("Max");
    localStorage.clear();
  });
});
