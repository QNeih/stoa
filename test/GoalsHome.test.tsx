// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { GoalsScreen } from "../src/screens/Goals";
import { PALETTE } from "../src/palette";
import { StoaProvider, loadData } from "../src/state";
import type { Config, Milestone, Step, SubGoal } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeStore {
  constructor(public config: Config) {}
  getConfig = async () => this.config;
  setConfig = async () => undefined;
  isConfigDirty = async () => false;
  allChecks = async () => [];
  getAccount = async () => null;
  getSyncStatus = async () => null;
  getGithubToken = async () => "";
  getBuilds = async () => null;
  getBuildOrder = async () => [];
  dirtyDays = async () => [];
}

const goal = (id: string, area: string, name: string, rank: number, extra: Partial<SubGoal> = {}): SubGoal =>
  ({ id, goal: area, name, archived: false, created: "", rank, status: "active", ...extra });
const milestone = (o: Partial<Milestone>): Milestone => ({ id: "m", subGoal: "", name: "M", planned: "", forecast: "", done: "", gate: "", result: "", ...o });
const step = (o: Partial<Step>): Step => ({ id: "s", subGoal: "", milestone: "", order: 1, kind: "next", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "", ...o });

const config: Config = {
  goals: [
    { id: "build", name: "Build", rank: 2, archived: false, color: "sage" },
    { id: "career", name: "Career", rank: 1, archived: false, color: "sky" },
    { id: "health", name: "Health", rank: 3, archived: false, color: "rose" },
    { id: "old", name: "Old", rank: 4, archived: true, color: "coral" },
  ],
  subGoals: [
    goal("app", "build", "Ship app", 1),
    goal("job", "career", "New job", 1),
    goal("talk", "career", "Give a talk", 2),
    goal("park", "career", "Parked one", 3, { status: "parked" }),
    goal("gone", "career", "Archived one", 4, { archived: true }),
    goal("ghost", "old", "In an archived area", 1),
    goal("flat", "health", "New flat", 1),
    goal("visa", "health", "Visa", 2),
  ],
  results: [
    { id: "kr", subGoal: "job", goal: "", name: "Applications", type: "manual", every_days: 0, archived: false, target: 24, due: "" },
    { id: "run", subGoal: "", goal: "health", name: "Run", type: "routine", every_days: 2, archived: false, target: null, due: "" },
  ],
  milestones: [
    milestone({ id: "m1", subGoal: "job", planned: "2027-01-31", forecast: "2027-02-07" }),
    milestone({ id: "m2", subGoal: "talk", planned: "2027-03-01", forecast: "2027-02-20" }),
  ],
  steps: [
    step({ id: "j1", subGoal: "job", milestone: "m1", kind: "done", label: "Write CV", done: "2026-12-01", order: 1 }),
    step({ id: "j2", subGoal: "job", milestone: "m1", kind: "repeat", label: "Applications", target: 24, result: "kr", order: 2 }),
    step({ id: "t1", subGoal: "talk", milestone: "m2", kind: "next", label: "Pick topic", order: 1 }),
    step({ id: "t2", subGoal: "talk", milestone: "m2", kind: "decision", label: "Submit", order: 2, date: "2027-01-01" }),
    step({ id: "a1", subGoal: "app", kind: "fog", label: "Someday", order: 1 }),
    step({ id: "f1", subGoal: "flat", label: "Get keys", order: 1, waitingFor: "Grace" }),
    step({ id: "f2", subGoal: "flat", label: "Order sofa", order: 2 }),
    step({ id: "v1", subGoal: "visa", label: "Signed letter", order: 1, waitingFor: "Frank", waitingSince: "2026-12-10" }),
  ],
  stepItems: [],
};

const checks = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, uid: `c${i}`, result: "kr", day: "2026-12-10", checked_at: "", note: "", removed_at: "" }));

describe("Goals home", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    const store = new FakeStore(config);
    store.allChecks = async () => checks;
    const initial = await loadData(store as unknown as Store);
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><GoalsScreen /></StoaProvider>));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const cards = () => [...container.querySelectorAll<HTMLAnchorElement>(".goal-card")];
  const card = (name: string) => cards().find((c) => c.textContent!.includes(name))!;

  it("shows one card per active goal, by area rank then goal rank, and no area without one", () => {
    expect(cards().map((c) => c.querySelector(".goal-card-name")!.textContent)).toEqual(["New job", "Give a talk", "Ship app", "New flat", "Visa"]);
    expect(container.textContent).not.toContain("Parked one");
    expect(container.textContent).not.toContain("Archived one");
    expect(container.textContent).not.toContain("In an archived area");
    expect(container.querySelector(".time-chart, .range-buttons, .chart-kinds")).toBeNull();
  });

  it("links each card to its goal and colours it in a shade of its area colour", () => {
    expect(card("New job").getAttribute("href")).toBe("#/goals/job");
    expect(card("New job").style.getPropertyValue("--goal")).toBe(PALETTE.sky);
    expect(card("Give a talk").style.getPropertyValue("--goal")).not.toBe(PALETTE.sky);
    expect(card("Ship app").style.getPropertyValue("--goal")).toBe(PALETTE.sage);
    expect(card("New job").querySelector(".dot")).not.toBeNull();
  });

  it("shows the Now step with a repeat step's count", () => {
    expect(card("New job").querySelector(".goal-card-now")!.textContent).toBe("Applications 12/24");
    expect(card("Give a talk").querySelector(".goal-card-now")!.textContent).toBe("Pick topic");
  });

  it("shows the step after a waiting one, with no hourglass", () => {
    const now = card("New flat").querySelector(".goal-card-now")!;
    expect(now.textContent).toBe("Order sofa");
    expect(now.querySelector("svg")).toBeNull();
  });

  it("shows the first step with an hourglass and for whom it waits when every open step waits", () => {
    const now = card("Visa").querySelector(".goal-card-now")!;
    expect(now.textContent).toBe("Signed letter · Waits for Frank");
    expect(now.querySelector("svg")).not.toBeNull();
  });

  it("shows the countdown to the nearest dated step over its label", () => {
    const side = card("Give a talk").querySelector(".goal-card-side")!;
    expect(side.querySelector("strong")!.textContent).toBe("11 d");
    expect(side.textContent).toContain("Submit");
  });

  it("shows a late milestone's delay in red in place of the countdown", () => {
    const side = card("New job").querySelector(".goal-card-side")!;
    expect(side.classList.contains("late")).toBe(true);
    expect(side.textContent).toBe("1 wk late");
    expect(card("Give a talk").querySelector(".late")).toBeNull();
  });

  it("says No next step yet for a goal with only fog left", () => {
    expect(card("Ship app").querySelector(".goal-card-now")!.textContent).toBe("No next step yet");
    expect(card("Ship app").querySelector(".goal-card-side")!.textContent).toBe("");
  });

  it("charts milestones reached against the plan above the cards and names the gap", () => {
    const chart = container.querySelector(".plan-card")!;
    expect(chart.compareDocumentPosition(container.querySelector(".goal-cards")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chart.querySelector(".plan-line.reached")).not.toBeNull();
    expect(chart.querySelector(".plan-line.planned")).not.toBeNull();
    expect(chart.querySelector(".plan-gap")!.textContent).toBe("On plan");
  });
});
