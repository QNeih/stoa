import { describe, expect, it } from "vitest";
import { eventsInView, intervalSeries, meanInterval, onTimeShare, routineEvents, routineStats, streak, trend } from "../src/routines";
import type { Result, ResultCheck } from "../src/types";

const routine = (every_days: number): Result => ({ id: "r", subGoal: "", goal: "a", name: "R", type: "routine", every_days, archived: false, target: null, due: "" });
const check = (day: string, over: Partial<ResultCheck> = {}): ResultCheck => ({ uid: `c${day}`, result: "r", day, checked_at: `${day}T08:00:00+01:00`, note: "", removed_at: "", ...over });
const days = (...d: string[]) => d.map((x) => check(x));

describe("streak", () => {
  it("counts consecutive on-time checks ending at the latest", () => {
    const checks = days("2026-11-01", "2026-11-08", "2026-11-15");
    expect(streak(routine(7), checks, "2026-11-16")).toBe(3);
  });

  it("restarts at a late check", () => {
    const checks = days("2026-11-01", "2026-11-20", "2026-11-27");
    expect(streak(routine(7), checks, "2026-11-28")).toBe(1);
  });

  it("does not count a late check that restarts a run", () => {
    expect(streak(routine(7), days("2026-11-01", "2026-11-30"), "2026-11-30")).toBe(0);
  });

  it("is 0 once overdue now, and 0 without checks", () => {
    expect(streak(routine(7), days("2026-11-01", "2026-11-08"), "2026-11-16")).toBe(0);
    expect(streak(routine(7), [], "2026-11-16")).toBe(0);
  });

  it("ignores undone checks and other routines", () => {
    const checks = [check("2026-11-01"), check("2026-11-08", { removed_at: "x" }), check("2026-11-05", { result: "other" })];
    expect(streak(routine(7), checks, "2026-11-08")).toBe(1);
  });
});

describe("on-time share", () => {
  it("is the share of days in the window not overdue, from the first check on", () => {
    const checks = days("2026-11-01", "2026-11-05");
    expect(onTimeShare(routine(2), checks, "2026-11-06", 6)).toBeCloseTo(5 / 6);
  });

  it("is 1 when always on time and null without checks in sight", () => {
    expect(onTimeShare(routine(1), days("2026-11-01", "2026-11-02", "2026-11-03"), "2026-11-03", 3)).toBe(1);
    expect(onTimeShare(routine(1), [], "2026-11-03", 3)).toBeNull();
  });
});

describe("trend", () => {
  it("compares the last window with the one before", () => {
    const worse = days("2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10");
    expect(trend(routine(1), worse, "2026-10-20", 10)).toBe("down");
    expect(trend(routine(1), worse, "2026-10-10", 5)).toBe("flat");
    expect(trend(routine(1), [...worse, ...days("2026-10-11", "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19", "2026-10-20")], "2026-10-20", 10)).toBe("flat");
    expect(trend(routine(1), days("2026-10-11", "2026-10-12", "2026-10-13"), "2026-10-13", 3)).toBeNull();
  });

  it("is up when the share rose", () => {
    const checks = days("2026-10-01", "2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10");
    expect(trend(routine(1), checks, "2026-10-10", 5)).toBe("up");
  });
});

describe("rhythm", () => {
  it("is the mean days between checks in the window, with the interval series", () => {
    const checks = days("2026-10-01", "2026-10-08", "2026-10-20", "2026-10-21");
    expect(meanInterval(checks.map((c) => c.day), "2026-10-31", 90)).toBeCloseTo((7 + 12 + 1) / 3);
    expect(intervalSeries(checks.map((c) => c.day), 2)).toEqual([12, 1]);
    expect(meanInterval(["2026-10-01"], "2026-10-31", 90)).toBeNull();
  });

  it("counts a day checked twice once", () => {
    expect(routineStats(routine(7), [check("2026-10-01"), check("2026-10-01", { uid: "b" }), check("2026-10-08")], "2026-10-09").intervals).toEqual([7]);
  });
});

describe("routine checks per area", () => {
  const r = (id: string, goal: string, over: Partial<Result> = {}): Result => ({ ...routine(1), id, goal, ...over });
  const c = (result: string, day: string, over: Partial<ResultCheck> = {}): ResultCheck => ({ ...check(day, over), uid: `${result}${day}`, result });
  const results = [r("gym", "health"), r("read", "health"), r("call", "family"), r("old", "family", { archived: true }), r("kr", "", { type: "manual", target: 5 }), r("loose", "")];
  const checks = [c("gym", "2026-12-14"), c("read", "2026-12-14"), c("call", "2026-12-10"), c("old", "2026-12-10"), c("kr", "2026-12-10"), c("loose", "2026-12-10"), c("gym", "2026-12-13", { removed_at: "x" })];

  it("gives one event per standing check of an active routine, keyed by its area", () => {
    expect(routineEvents(results, checks, "area")).toEqual([
      { day: "2026-12-10", id: "family" },
      { day: "2026-12-14", id: "health" },
      { day: "2026-12-14", id: "health" },
    ]);
  });

  it("keys them by routine when asked", () => {
    expect(routineEvents(results, checks, "routine").map((e) => e.id)).toEqual(["call", "gym", "read"]);
  });

  it("counts the events inside a view", () => {
    const events = routineEvents(results, checks, "area");
    const now = new Date("2026-12-15T10:00:00");
    expect(eventsInView(events, "week", now)).toBe(3);
    expect(eventsInView(events, "day", now)).toBe(0);
    expect(eventsInView([], "week", now)).toBe(0);
  });
});
