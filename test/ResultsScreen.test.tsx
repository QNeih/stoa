// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { ResultsScreen } from "../src/screens/Results";
import { StoaProvider, loadData, useStoa, type Stoa, type StoaData } from "../src/state";
import type { Config, ResultCheck, RunningTimer, StoredCheck, StoredEntry } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The part of the phone's store the Results tab uses, in memory. Signed out, so nothing syncs. */
class FakeStore {
  checks: StoredCheck[] = [];
  dirty = new Set<string>();
  constructor(
    public config: Config,
    public entries: StoredEntry[],
    public timer: RunningTimer | null = null,
  ) {}
  getConfig = async () => this.config;
  allEntries = async () => this.entries;
  allChecks = async () => this.checks.map((c) => ({ ...c }));
  getTimer = async () => this.timer;
  getPlan = async () => null;
  isPlanDirty = async () => false;
  getAccount = async () => null;
  getSyncStatus = async () => null;
  dirtyDays = async () => [...this.dirty];
  isConfigDirty = async () => false;
  addCheck = async (c: Omit<ResultCheck, "uid">) => {
    this.checks.push({ ...c, id: this.checks.length + 1, uid: `c${this.checks.length + 1}` });
    this.dirty.add(c.day);
  };
  removeCheck = async (id: number, at: string) => {
    const c = this.checks.find((x) => x.id === id)!;
    c.removed_at = at;
    this.dirty.add(c.day);
  };
}

const at = (day: string, time: string) => `2026-11-${day}T${time}:00+01:00`;
const session = (id: number, subGoal: string, day: string, start: string, end: string): StoredEntry => ({
  type: "session",
  subGoal,
  task: "",
  start: at(day, start),
  end: at(day, end),
  note: "",
  id,
  uid: `s${id}`,
  day: `2026-11-${day}`,
});

const config: Config = {
  goals: [
    { id: "body", name: "Body", rank: 1, archived: false, color: "rose" },
    { id: "old", name: "Old", rank: 2, archived: true, color: "sage" },
  ],
  subGoals: [
    { id: "run", goal: "body", name: "Run", archived: false, created: "2026-11-01" },
    { id: "gym", goal: "body", name: "Gym", archived: false, created: "" },
    { id: "chess", goal: "old", name: "Chess", archived: false, created: "" },
  ],
  results: [
    { id: "5k", subGoal: "run", name: "Ran 5k", type: "manual", every_days: 1, archived: false },
    { id: "pb", subGoal: "run", name: "Personal best", type: "manual", every_days: 1, archived: false },
    { id: "trained", subGoal: "gym", name: "Trained", type: "manual", every_days: 1, archived: false },
    { id: "marathon", subGoal: "run", name: "Marathon", type: "manual", every_days: 1, archived: true },
    { id: "rated", subGoal: "chess", name: "Rated 1500", type: "manual", every_days: 1, archived: false },
  ],
};

/** A store on 23 Nov: Personal best checked on the 21st (done, so not open), Trained not checked yet. */
function seeded(timer: RunningTimer | null = null): FakeStore {
  const s = new FakeStore(
    config,
    [
      session(1, "run", "20", "08:00", "08:30"),
      session(2, "run", "22", "08:00", "08:20"),
      session(3, "gym", "22", "18:00", "18:40"),
      session(4, "gym", "23", "09:30", "09:42"),
    ],
    timer,
  );
  s.checks.push({ id: 1, uid: "c1", result: "pb", day: "2026-11-21", checked_at: at("21", "09:00"), note: "felt easy", minutes_since_last: 30, removed_at: "" });
  return s;
}

describe("Results", () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: FakeStore;
  let stoa: Stoa;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at("23", "10:00")));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  /** Exposes the app state to the test, so actions can be called directly. */
  function Capture() {
    stoa = useStoa();
    return null;
  }

  async function render(s: FakeStore): Promise<void> {
    store = s;
    const initial: StoaData = await loadData(s as unknown as Store);
    act(() =>
      root.render(
        <StoaProvider store={s as unknown as Store} initial={initial}>
          <Capture />
          <ResultsScreen />
        </StoaProvider>,
      ),
    );
  }

  /** Lets the store calls of an action finish. */
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
  const tap = async (el: Element) => {
    act(() => (el as HTMLElement).click());
    await settle();
  };
  const type = (input: HTMLInputElement, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const text = (els: Iterable<Element>) => [...els].map((e) => e.textContent);
  const openRows = () => [...container.querySelectorAll(".result:not(.done)")];
  const doneRows = () => {
    const toggle = container.querySelector<HTMLButtonElement>(".done-toggle");
    if (toggle && toggle.getAttribute("aria-expanded") === "false") act(() => toggle.click());
    return [...container.querySelectorAll(".result.done")];
  };
  const openRow = (name: string) => openRows().find((r) => r.querySelector(".result-name")!.textContent === name)!;
  const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === label)!;

  describe("actions", () => {
    it("check a manual result today with the note and the sub-goal time since the last check of any of its results", async () => {
      await render(seeded());
      await act(() => stoa.checkResult("5k", "  sub 30  "));
      expect(store.checks.at(-1)).toEqual({
        id: 2,
        uid: "c2",
        result: "5k",
        day: "2026-11-23",
        checked_at: at("23", "10:00"),
        note: "sub 30",
        // Run time since Personal best was checked on the 21st: the session on the 22nd.
        minutes_since_last: 20,
        removed_at: "",
      });
      expect(store.dirty).toEqual(new Set(["2026-11-23"]));
    });

    it("count the running timer up to now, and the sub-goal's time since it was created for the first check", async () => {
      const s = seeded({ subGoal: "run", task: "", start: at("23", "09:50") });
      s.checks = [];
      await render(s);
      await act(() => stoa.checkResult("5k"));
      expect(store.checks[0]).toMatchObject({ note: "", minutes_since_last: 30 + 20 + 10 });
    });

    it("add a further check of a result already checked", async () => {
      await render(seeded());
      await act(() => stoa.checkResult("5k"));
      vi.setSystemTime(new Date(at("23", "10:30")));
      await act(() => stoa.checkResult("5k", "again"));
      expect(store.checks.map((c) => c.result)).toEqual(["pb", "5k", "5k"]);
      // Counted from the previous check on the sub-goal, not from Personal best.
      expect(store.checks.at(-1)).toMatchObject({ note: "again", minutes_since_last: 0 });
    });

    it("uncheck by setting removed_at and keeping the row", async () => {
      await render(seeded());
      await act(() => stoa.uncheckResult("c1"));
      expect(store.checks).toHaveLength(1);
      expect(store.checks[0].removed_at).toBe(at("23", "10:00"));
      expect(store.dirty).toEqual(new Set(["2026-11-21"]));
    });
  });

  describe("routines", () => {
    const withRoutines = (): FakeStore => {
      const s = seeded();
      s.config = {
        ...config,
        results: [
          ...config.results,
          { id: "pills", subGoal: "gym", name: "Supplements", type: "routine", every_days: 1, archived: false },
          { id: "water", subGoal: "run", name: "Water plants", type: "routine", every_days: 7, archived: false },
        ],
      };
      s.checks.push({ id: 2, uid: "c2", result: "water", day: "2026-11-20", checked_at: at("20", "08:00"), note: "", minutes_since_last: 0, removed_at: "" });
      return s;
    };

    it("show a due routine with its interval and check it in one tap, without a note", async () => {
      await render(withRoutines());
      const row = openRow("Supplements");
      expect(row.textContent).toContain("Daily");
      expect(openRows().some((r) => r.textContent?.includes("Water plants"))).toBe(false);
      await tap(row.querySelector("input")!);
      expect(store.checks.at(-1)).toMatchObject({ result: "pills", day: "2026-11-23", note: "", removed_at: "" });
      expect(openRows().some((r) => r.textContent?.includes("Supplements"))).toBe(false);
      expect(text(doneRows().map((r) => r.querySelector(".result-name")!))).toContain("Supplements");
    });

    it("come back once their interval has passed, and reopen when the last check is undone", async () => {
      vi.setSystemTime(new Date(at("27", "10:00")));
      await render(withRoutines());
      expect(openRow("Water plants").textContent).toContain("Every 7 days");
      await act(() => stoa.checkResult("water"));
      expect(openRows().some((r) => r.textContent?.includes("Water plants"))).toBe(false);
      await act(() => stoa.uncheckResult(store.checks.at(-1)!.uid));
      expect(openRow("Water plants")).toBeTruthy();
    });

    it("offer no Add another on their done entries", async () => {
      await render(withRoutines());
      const done = doneRows().find((r) => r.querySelector(".result-name")?.textContent === "Water plants")!;
      expect(done.textContent).not.toContain("Add another");
    });
  });

  describe("screen", () => {
    it("groups open and done results by goal and sub-goal and hides archived ones", async () => {
      await render(seeded());
      expect(container.querySelector(".goal-headline, .divider, h2")).toBeNull();
      expect(text(container.querySelectorAll(".result-path"))).toEqual(["Body · Run", "Body · Gym"]);
      expect(container.querySelector(".done-toggle")!.textContent).toBe("Done this week (1)");
      expect(doneRows()).toHaveLength(1);
      expect(text(container.querySelectorAll(".result-path"))).toEqual(["Body · Run", "Body · Gym", "Body · Run"]);
      expect(text(openRows().map((r) => r.querySelector(".result-name")!))).toEqual(["Ran 5k", "Trained"]);
      expect(container.textContent).not.toContain("Marathon");
      expect(container.textContent).not.toContain("Rated 1500");
    });

    it("keeps the done list collapsed until the row is tapped", async () => {
      await render(seeded());
      expect(container.querySelectorAll(".result.done")).toHaveLength(0);
      await tap(container.querySelector(".done-toggle")!);
      expect(container.querySelectorAll(".result.done")).toHaveLength(1);
    });

    it("keeps a manual result done and off the open list on later days", async () => {
      const s = seeded();
      s.checks.push({ id: 2, uid: "c2", result: "5k", day: "2026-11-01", checked_at: at("01", "09:00"), note: "", minutes_since_last: 0, removed_at: "" });
      await render(s);
      expect(openRow("Ran 5k")).toBeUndefined();
      expect(openRow("Personal best")).toBeUndefined();
      // The check of the 1st is past the 7-day window: not listed, still done.
      expect(text(doneRows().map((r) => r.querySelector(".result-name")!))).toEqual(["Personal best"]);
    });

    it("drops entries 8 days after their day, and shares a card between checks with the same note", async () => {
      const s = seeded();
      const pb = (id: number, day: string) =>
        s.checks.push({ id, uid: `c${id}`, result: "pb", day: `2026-11-${day}`, checked_at: at(day, "09:00"), note: "felt easy", minutes_since_last: 0, removed_at: "" });
      pb(2, "14");
      pb(3, "16");
      await render(s);
      // The 16th and the 21st share one card; the 14th is past the window.
      const rows = doneRows();
      expect(rows).toHaveLength(1);
      const more = rows[0].querySelector<HTMLButtonElement>(".more-toggle")!;
      expect(more.getAttribute("aria-label")).toBe("Show 1 more");
      await tap(more);
      expect(more.getAttribute("aria-expanded")).toBe("true");
      expect(rows[0].querySelectorAll(".done-entry")).toHaveLength(2);
    });

    it("lists done entries with their day, the note and a checkbox", async () => {
      await render(seeded());
      const [pb] = doneRows();
      expect(pb.textContent).toContain("Personal best");
      expect(pb.textContent).toContain("21");
      expect(pb.querySelector(".note")!.textContent).toBe("felt easy");
      expect(pb.querySelector<HTMLInputElement>("input")!.checked).toBe(true);
    });

    it("checks a result with a note from the inline sheet, which moves it to the done list", async () => {
      await render(seeded());
      await tap(openRow("Ran 5k").querySelector("input")!);
      type(container.querySelector<HTMLInputElement>('input[aria-label="Note"]')!, "sub 30");
      await tap(button("Save"));
      expect(store.checks.at(-1)).toMatchObject({ result: "5k", note: "sub 30" });
      expect(openRow("Ran 5k")).toBeUndefined();
      expect(doneRows()[0].textContent).toContain("Body · RunRan 5kTodaysub 30");
      expect(container.querySelector(".note-sheet")).toBeNull();
    });

    it("checks without a note in one tap on Skip note", async () => {
      await render(seeded());
      await tap(openRow("Ran 5k").querySelector("input")!);
      await tap(button("Skip note"));
      expect(store.checks.at(-1)).toMatchObject({ result: "5k", day: "2026-11-23", note: "" });
    });

    it("closes the sheet without checking when the box is tapped again", async () => {
      await render(seeded());
      const box = openRow("Ran 5k").querySelector("input")!;
      await tap(box);
      expect(box.checked).toBe(true);
      await tap(box);
      expect(container.querySelector(".note-sheet")).toBeNull();
      expect(store.checks).toHaveLength(1);
    });

    it("adds another check of a done result with its own note, and unchecks each on its own", async () => {
      await render(seeded());
      doneRows();
      await tap(button("Add another"));
      type(container.querySelector<HTMLInputElement>('input[aria-label="Note"]')!, "X");
      await tap(button("Save"));
      expect(store.checks.at(-1)).toMatchObject({ result: "pb", day: "2026-11-23", note: "X" });
      expect(doneRows().filter((r) => r.textContent!.includes("Personal best"))).toHaveLength(2);
      await tap(container.querySelectorAll('input[aria-label="Uncheck Personal best"]')[0]);
      expect(store.checks.map((c) => c.removed_at !== "")).toEqual([false, true]);
      expect(openRow("Personal best")).toBeUndefined();
    });

    it("unchecking the only check returns a result to the open list", async () => {
      await render(seeded());
      await act(() => stoa.checkResult("5k"));
      doneRows();
      await tap(container.querySelector('input[aria-label="Uncheck Ran 5k"]')!);
      expect(store.checks.at(-1)!.removed_at).toBe(at("23", "10:00"));
      expect(openRow("Ran 5k")).toBeDefined();
    });
  });
  describe("key results", () => {
    const withKeyResults = (cap: number | null): FakeStore => {
      const s = seeded();
      s.config = {
        ...config,
        goals: config.goals.map((g) => (g.id === "body" ? { ...g, weekly_cap_h: cap } : g)),
        results: [
          ...config.results,
          { id: "apps", subGoal: "run", name: "Applications", type: "manual", every_days: 30, archived: false, target: 24, due: "2027-01-31" },
        ],
      };
      const check = (uid: string, day: string, removed_at = "") =>
        s.checks.push({ id: s.checks.length + 1, uid, result: "apps", day, checked_at: `${day}T08:00:00+01:00`, note: "", minutes_since_last: 0, removed_at });
      check("k1", "2026-11-23");
      check("k2", "2026-10-01");
      check("k3", "2026-11-22", at("22", "09:00"));
      return s;
    };
    const keyRows = () => [...container.querySelectorAll(".key-list .result")];

    it("show their count in the window against the target and the deadline, above the open results and off the open list", async () => {
      await render(withKeyResults(null));
      expect(container.querySelector(".results-label")!.textContent).toBe("Key results");
      expect(keyRows()).toHaveLength(1);
      expect(keyRows()[0].querySelector(".result-path")!.textContent).toBe("Body · Run");
      const count = keyRows()[0].querySelector(".key-count")!.textContent!;
      expect(count).toMatch(/^1 \/ 24 · in 30 days · by .*2027/);
      expect(text(container.querySelectorAll(".result-list:not(.key-list) .result:not(.done) .result-name"))).not.toContain("Applications");
    });

    it("are checked by hand with a note, adding one to the count", async () => {
      await render(withKeyResults(null));
      await tap(container.querySelector('input[aria-label="Add one to Applications"]')!);
      type(container.querySelector<HTMLInputElement>('input[aria-label="Note"]')!, "Acme");
      await tap(button("Save"));
      expect(store.checks.at(-1)).toMatchObject({ result: "apps", day: "2026-11-23", note: "Acme" });
      expect(keyRows()[0].querySelector(".key-count")!.textContent).toMatch(/^2 \/ 24/);
    });

    it("show a goal's time this week against its weekly cap, and say when it is passed", async () => {
      await render(withKeyResults(1));
      expect(keyRows()[0].querySelector(".result-name")!.textContent).toBe("Time this week");
      // Monday the 23rd: only the 12 minutes of gym that morning count.
      expect(keyRows()[0].querySelector(".key-count")!.textContent).toBe("0.20 / 1 h");
      act(() => root.unmount());
      root = createRoot(container);
      await render(withKeyResults(0.1));
      expect(keyRows()[0].querySelector(".key-count")!.textContent).toBe("0.20 / 0.1 h · Over cap");
    });
  });
});
