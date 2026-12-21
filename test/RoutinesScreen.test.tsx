// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { RoutinesScreen } from "../src/screens/Routines";
import { StoaProvider, loadData, type StoaData } from "../src/state";
import type { Config, ResultCheck, StoredCheck } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeStore {
  checks: StoredCheck[] = [];
  dirty = new Set<string>();
  configDirty = false;
  constructor(public config: Config) {}
  getConfig = async () => this.config;
  setConfig = async (c: Config, dirty: boolean) => {
    this.config = c;
    this.configDirty = dirty;
  };
  allChecks = async () => this.checks.map((c) => ({ ...c }));
  getAccount = async () => null;
  getSyncStatus = async () => null;
  getGithubToken = async () => "";
  getBuilds = async () => null;
  dirtyDays = async () => [...this.dirty];
  isConfigDirty = async () => this.configDirty;
  addCheck = async (c: Omit<ResultCheck, "uid">) => {
    this.checks.push({ ...c, id: this.checks.length + 1, uid: `c${this.checks.length + 1}` });
    this.dirty.add(c.day);
  };
  removeCheck = async (id: number, at: string) => {
    this.checks.find((x) => x.id === id)!.removed_at = at;
  };
}

const routine = (id: string, name: string, goal: string, every_days: number) => ({ id, subGoal: "", goal, name, type: "routine" as const, every_days, archived: false, target: null, due: "" });
const config: Config = {
  goals: [
    { id: "health", name: "Health", rank: 1, archived: false, color: "rose" },
    { id: "build", name: "Build", rank: 2, archived: false, color: "sage" },
  ],
  subGoals: [],
  results: [routine("run", "Run", "health", 7), routine("water", "Water plants", "build", 3), { ...routine("old", "Old one", "build", 1), archived: true }],
  milestones: [],
  steps: [],
  stepItems: [],
} as unknown as Config;

const check = (id: number, result: string, day: string): StoredCheck => ({ id, uid: `c${id}`, result, day, checked_at: `${day}T08:00:00+01:00`, note: "", removed_at: "" });

describe("Routines", () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: FakeStore;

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

  async function render(): Promise<void> {
    store = new FakeStore(config);
    store.checks.push(check(1, "run", "2026-11-09"), check(2, "run", "2026-11-16"), check(3, "water", "2026-11-18"));
    const initial: StoaData = await loadData(store as unknown as Store);
    act(() =>
      root.render(
        <StoaProvider store={store as unknown as Store} initial={initial}>
          <RoutinesScreen />
        </StoaProvider>,
      ),
    );
  }
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
  const tap = async (el: Element | null) => {
    act(() => (el as HTMLElement).click());
    await settle();
  };
  const type = (input: HTMLInputElement | HTMLSelectElement, value: string) =>
    act(() => {
      const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
  const names = () => [...container.querySelectorAll(".routine-card .result-name")].map((e) => e.textContent);
  const card = (name: string) => [...container.querySelectorAll(".routine-card")].find((c) => c.querySelector(".result-name")!.textContent === name)!;
  const byLabel = (label: string) => container.querySelector(`[aria-label="${label}"]`);

  it("groups routines under a heading per area in area order, with no area line on each card", async () => {
    await render();
    expect([...container.querySelectorAll(".routine-area")].map((h) => h.textContent)).toEqual(["Health", "Build"]);
    expect(container.querySelector(".result-path")).toBeNull();
    expect(container.querySelector(".routine-group:nth-of-type(2) .result-name")!.textContent).toBe("Water plants");
  });

  it("lists active routines with the due ones first", async () => {
    await render();
    expect(names()).toEqual(["Run", "Water plants"]);
    await tap(byLabel("Check Water plants"));
    await tap(byLabel("Undo Water plants"));
    expect(names()).toEqual(["Run", "Water plants"]);
  });

  it("shows streak, on-time share with trend, rhythm against the aim and a sparkline", async () => {
    await render();
    const run = card("Run");
    expect(run.querySelector(".streak")!.textContent).toBe("Streak 2");
    expect(run.querySelector(".ontime")!.textContent).toMatch(/^\d+% on time/);
    expect(run.querySelector(".rhythm")!.textContent).toBe("every 7 d, aim 7");
    expect(card("Water plants").querySelector(".streak")!.textContent).toBe("Streak 0");
  });

  it("checks in one tap and undoes it, moving the streak", async () => {
    await render();
    await tap(byLabel("Check Run"));
    expect(card("Run").querySelector(".streak")!.textContent).toBe("Streak 3");
    expect(store.checks.at(-1)).toMatchObject({ result: "run", day: "2026-11-23", removed_at: "" });
    await tap(byLabel("Undo Run"));
    expect(card("Run").querySelector(".streak")!.textContent).toBe("Streak 2");
    expect(store.checks.at(-1)!.removed_at).not.toBe("");
  });

  it("adds a routine with name, interval and area, marked for the sheet", async () => {
    await render();
    await tap([...container.querySelectorAll("button")].find((b) => b.textContent === "Add routine")!);
    type(container.querySelector(".routine-form input:not([type])")!, "Stretch");
    type(container.querySelector('input[type="number"]')!, "2");
    type(container.querySelector("select")!, "build");
    await tap([...container.querySelectorAll("button")].find((b) => b.textContent === "Save")!);
    expect(names()).toContain("Stretch");
    expect(store.config.results.find((r) => r.name === "Stretch")).toMatchObject({ type: "routine", every_days: 2, goal: "build" });
    expect(store.configDirty).toBe(true);
  });

  it("renames, re-times and moves a routine to another area", async () => {
    await render();
    await tap(byLabel("Edit Run"));
    type(container.querySelector(".routine-form input:not([type])") as HTMLInputElement, "Run far");
    type(container.querySelector('input[type="number"]')!, "10");
    type(container.querySelector("select")!, "build");
    await tap([...container.querySelectorAll("button")].find((b) => b.textContent === "Save")!);
    expect(store.config.results.find((r) => r.id === "run")).toMatchObject({ name: "Run far", every_days: 10, goal: "build" });
    expect(card("Run far").closest(".routine-group")!.querySelector(".routine-area")!.textContent).toBe("Build");
  });

  it("archives a routine", async () => {
    await render();
    await tap(byLabel("Edit Run"));
    await tap([...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Archive"))!);
    expect(names()).toEqual(["Water plants"]);
    expect(store.config.results.find((r) => r.id === "run")!.archived).toBe(true);
  });
});
