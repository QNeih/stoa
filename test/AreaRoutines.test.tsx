// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { App } from "../src/App";
import { StoaProvider, loadData } from "../src/state";
import type { Config, Milestone, Result, ResultCheck } from "../src/types";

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
const goal = (id: string, area: string, name: string, rank: number, extra: object = {}) =>
  ({ id, goal: area, name, archived: false, created: "", rank, status: "active", ...extra });

const routine = (id: string, area: string, name: string, every_days = 1): Result =>
  ({ id, subGoal: "", goal: area, name, type: "routine", every_days, archived: false, target: null, due: "" });
const check = (result: string, day: string): ResultCheck => ({ uid: `${result}${day}`, result, day, checked_at: `${day}T08:00:00+01:00`, note: "", removed_at: "" });

const config: Config = {
  goals: [
    { id: "career", name: "Career", rank: 1, archived: false, color: "lavender" },
    { id: "family", name: "Family", rank: 2, archived: false, color: "sage" },
  ],
  subGoals: [goal("job", "career", "New job", 1)],
  results: [routine("gym", "career", "Gym"), routine("call", "family", "Call mum", 7), routine("walk", "family", "Walk")],
  milestones: [milestone({ id: "m1", subGoal: "job", name: "CV ready", planned: "2026-12-01", done: "2026-12-10" })],
  steps: [],
  stepItems: [],
};

const checks: ResultCheck[] = [
  check("gym", "2026-12-13"), check("gym", "2026-12-14"),
  check("call", "2026-12-08"), check("call", "2026-12-15"),
  check("walk", "2026-12-14"), check("walk", "2026-12-15"),
];

class ChecksStore extends FakeStore {
  allChecks = async () => checks;
}

describe("Routines on an area", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mount = async (hash: string) => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    location.hash = hash;
    const store = new ChecksStore(config);
    const initial = await loadData(store as unknown as Store);
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><App /></StoaProvider>));
    await settle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+01:00"));
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const settle = () => act(() => vi.advanceTimersByTimeAsync(10));
  const click = async (el: Element | null | undefined) => {
    act(() => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await settle();
  };
  const routineRows = () => [...container.querySelectorAll(".area-routines li")].map((r) => r.textContent);

  it("adds the routine checks of an area with routines to its row note at the top, and leaves the count", async () => {
    await mount("#/goals");
    const notes = [...container.querySelectorAll(".breakdown .chip-note")].map((n) => n.textContent);
    expect(notes).toEqual(["1/1 reached · 2 routine checks", "0/0 reached · 3 routine checks"]);
    expect(container.querySelector(".time-total strong")!.textContent).toBe("1 in total");
  });

  it("lists the routines under the goals with checks in the range and the streak, and opens the Routines tab on a tap", async () => {
    await mount("#/goals/career");
    expect(container.querySelector(".time-total h2")).toBeNull();
    expect(container.querySelector(".time-total .color-dot")).not.toBeNull();
    expect(routineRows()).toEqual(["Gym2 checks · streak 2"]);
    await click(container.querySelector(".area-routines a"));
    expect(location.hash).toBe("#/routines");
  });

  it("shows a routine-only area's routine checks as its chart, not No goals yet", async () => {
    await mount("#/goals/family");
    expect(container.textContent).not.toContain("No goals yet");
    expect(container.querySelector(".time-total strong")!.textContent).toBe("4 in total");
    expect(container.querySelector(".time-chart")).not.toBeNull();
    expect([...container.querySelectorAll(".breakdown .chip")].map((r) => r.querySelector(".name")!.textContent)).toEqual(["Walk", "Call mum"]);
    expect(container.querySelector(".area-routines")).toBeNull();
    expect(container.querySelector(".time-total")!.textContent).toContain("Routine checks");
    expect([...container.querySelectorAll(".breakdown .chip-note")].map((n) => n.textContent)).toEqual(["streak 2", "streak 2"]);
  });
});
