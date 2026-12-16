// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { App } from "../src/App";
import { StoaProvider, loadData } from "../src/state";
import type { Config, Milestone } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeStore {
  constructor(public config: Config) {}
  getConfig = async () => this.config;
  setConfig = async (c: Config) => void (this.config = c);
  isConfigDirty = async () => false;
  allChecks = async () => [];
  getAccount = async () => null;
  getSyncStatus = async () => null;
  dirtyDays = async () => [];
}

const milestone = (o: Partial<Milestone>): Milestone => ({ name: "M", planned: "", forecast: "", done: "", gate: "", result: "", ...o }) as Milestone;
const goal = (id: string, area: string, name: string, rank: number) =>
  ({ id, goal: area, name, archived: false, created: "", rank, status: "active" });

const config: Config = {
  goals: [
    { id: "career", name: "Career", rank: 1, archived: false, color: "lavender" },
    { id: "empty", name: "Empty", rank: 2, archived: false, color: "sage" },
  ],
  subGoals: [goal("job", "career", "New job", 1), goal("blank", "career", "Blank", 2)],
  results: [],
  milestones: [
    milestone({ id: "m1", subGoal: "job", name: "CV ready", planned: "2026-12-01" }),
    milestone({ id: "m2", subGoal: "job", name: "Applied", planned: "2027-01-01" }),
  ],
  steps: [],
  stepItems: [],
};

describe("Goals before any milestone is reached", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    localStorage.clear();
    location.hash = "#/goals";
    const store = new FakeStore(config);
    const initial = await loadData(store as unknown as Store);
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><App /></StoaProvider>));
    await act(() => vi.advanceTimersByTimeAsync(10));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const rowOf = (name: string) => [...container.querySelectorAll(".list .row")].find((r) => r.textContent!.startsWith(name))!;

  it("lists areas with the small /n behind 0, and none for an area without milestones", () => {
    expect(rowOf("Career").querySelector(".out-of")!.textContent).toBe("/2");
    expect(rowOf("Career").textContent).toBe("Career0/2");
    expect(rowOf("Empty").querySelector(".out-of")).toBeNull();
    expect(rowOf("Empty").textContent).toBe("Empty");
  });

  it("lists goals the same way inside an area", async () => {
    act(() => void rowOf("Career").querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(rowOf("New job").querySelector(".out-of")!.textContent).toBe("/2");
    expect(rowOf("Blank").querySelector(".out-of")).toBeNull();
  });
});
