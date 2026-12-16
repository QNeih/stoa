// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { App } from "../src/App";
import { StoaProvider, loadData } from "../src/state";
import type { Config, Milestone, Step } from "../src/types";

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
const step = (o: Partial<Step>): Step => ({ milestone: "", order: 1, kind: "done", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", ...o }) as Step;
const goal = (id: string, area: string, name: string, rank: number, extra: object = {}) =>
  ({ id, goal: area, name, archived: false, created: "", rank, status: "active", ...extra });

const config: Config = {
  goals: [
    { id: "career", name: "Career", rank: 1, archived: false, color: "lavender" },
    { id: "build", name: "Build", rank: 2, archived: false, color: "sage" },
  ],
  subGoals: [
    goal("job", "career", "New job", 1),
    goal("raise", "career", "Raise", 2),
    goal("idea", "career", "Side idea", 3, { status: "parked" }),
    goal("app", "build", "Guardian", 1),
  ],
  results: [],
  milestones: [
    milestone({ id: "m1", subGoal: "job", name: "CV ready", planned: "2026-12-01", done: "2026-12-10" }),
    milestone({ id: "m2", subGoal: "job", name: "Applied", planned: "2027-01-01" }),
    milestone({ id: "m3", subGoal: "raise", name: "Asked", planned: "2026-12-05", done: "2026-12-12" }),
    milestone({ id: "m4", subGoal: "app", name: "Shipped", planned: "2026-12-05", done: "2026-12-12" }),
  ],
  steps: [
    step({ id: "s1", subGoal: "job", milestone: "m1", order: 1, kind: "done", label: "Write CV", done: "2026-12-09" }),
    step({ id: "s2", subGoal: "job", milestone: "m2", order: 2, kind: "repeat", label: "Apply", target: 10 }),
    step({ id: "s3", subGoal: "job", milestone: "m2", order: 3, kind: "next", label: "Call recruiter", date: "2026-12-21" }),
  ],
  stepItems: [
    { id: "i1", step: "s2", day: "2026-12-12", label: "Acme", outcome: "Waiting" },
    { id: "i2", step: "s2", day: "2026-12-13", label: "Beta", outcome: "Rejected" },
  ],
};

describe("Goals zoom", () => {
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
    await settle();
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
  const rows = () => [...container.querySelectorAll(".breakdown .chip")].map((r) => [...r.querySelector(".chip-open")!.children].map((c) => c.textContent).filter(Boolean));
  const title = () => container.querySelector("header.top h1")!.textContent;
  const total = () => container.querySelector(".time-total strong")!.textContent;
  const openRow = (name: string) => click([...container.querySelectorAll(".chip-open")].find((b) => b.textContent!.startsWith(name)));

  it("counts milestones reached per area at the top, in whole numbers", () => {
    expect(total()).toBe("3 in total");
    expect(rows()).toEqual([["Career", "2/3"], ["Build", "1/1"]]);
  });

  it("shows all-time reached out of all milestones on a row, whatever the range, with none in view", async () => {
    const day = [...container.querySelectorAll(".range-buttons button")].find((b) => b.textContent === "Day");
    await click(day);
    expect(rows()[0].slice(0, 2)).toEqual(["Career", "2/3"]);
    expect(container.querySelector(".breakdown .chip .num .out-of")!.textContent).toBe("/3");
  });

  it("shows no /0 for a goal or area without milestones", async () => {
    await openRow("Career");
    expect(container.querySelectorAll(".breakdown .out-of").length).toBe(2);
    expect(container.textContent).not.toContain("/0");
  });

  it("puts the total on the area's name line and the note on a line of its own", async () => {
    await openRow("Career");
    const strong = container.querySelector(".time-total strong")!;
    expect(strong.parentElement!.contains(container.querySelector(".time-total .color-dot"))).toBe(true);
    const row = [...container.querySelectorAll(".chip-open")].find((b) => b.textContent!.startsWith("New job"))!;
    expect(row.querySelector(":scope > .chip-note")!.textContent).toBe("Call recruiter · in 6 days");
    expect(row.querySelector(".name")!.textContent).toBe("New job");
  });

  it("has no Total caption inside the line chart", async () => {
    await click([...container.querySelectorAll(".chart-kinds button")].find((b) => b.getAttribute("aria-label") === "Lines"));
    expect(container.querySelector(".chart-label")).toBeNull();
  });

  it("zooms top, area, goal and back out, each level with its own range", async () => {
    await click([...container.querySelectorAll(".range-buttons button")].find((b) => b.textContent === "Max"));
    await openRow("Career");
    expect(location.hash).toBe("#/goals/career");
    expect(total()).toBe("2 in total");
    expect(container.querySelector(".time-total h2")).toBeNull();
    expect(container.querySelector(".range-buttons .on")!.textContent).toBe("Week");
    const names = rows().map((r) => r[0]);
    expect(names).toEqual(["New job", "Raise"]);
    expect(container.textContent).toContain("Parked");
    expect(container.textContent).toContain("Side idea");

    await openRow("New job");
    expect(location.hash).toBe("#/goals/career/job");
    expect(container.querySelector(".next-card")!.textContent).toContain("Call recruiter");
    expect(container.querySelector(".time-total strong")!.textContent).toBe("3 in total");
    expect(container.querySelectorAll(".time-chart .milestone-dot").length).toBe(0);

    await click([...container.querySelectorAll(".chart-kinds button")].find((b) => b.getAttribute("aria-label") === "Lines"));
    expect(container.querySelectorAll(".time-chart .milestone-dot")).toHaveLength(1);

    expect(container.querySelector("a.back")).toBeNull();
    expect(title()).toBe("New job");
    expect(container.querySelector(".diagram-title")).toBeNull();
    location.hash = "#/goals/career";
    await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await settle();
    expect(container.querySelector("a.back")).toBeNull();
    expect(title()).toBe("Career");
    location.hash = "#/goals";
    await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await settle();
    expect(title()).toBe("Goals");
    expect(container.querySelector(".range-buttons .on")!.textContent).toBe("Max");
  });

  it("hides and shows a line with the eye icon", async () => {
    await click([...container.querySelectorAll(".chart-kinds button")].find((b) => b.getAttribute("aria-label") === "Lines"));
    expect(container.querySelectorAll(".series-lines polyline")).toHaveLength(2);
    await click(container.querySelector("button[aria-label='Show Build in the chart']"));
    expect(container.querySelectorAll(".series-lines polyline")).toHaveLength(1);
    await click(container.querySelector("button[aria-label='Show Build in the chart']"));
    expect(container.querySelectorAll(".series-lines polyline")).toHaveLength(2);
  });
});
