import { describe, expect, it } from "vitest";
import { doneResults, keyResultCount, keyResultMet, lastCheck, lastSubGoalCheck, minutesSince, minutesSinceLastCheck, inDoneWindow, openResults, routineDue, standingCheckByUid, standingChecks } from "../src/results";
import type { SubGoal, LogEntry, Result, ResultCheck } from "../src/types";

const s = (subGoal: string, start: string, end: string): LogEntry => ({
  type: "session",
  subGoal,
  task: "",
  start: `${start}+01:00`,
  end: `${end}+01:00`,
  note: "",
});

const run: SubGoal = { id: "run", goal: "health", name: "Run", archived: false, created: "" };
const entries: LogEntry[] = [
  s("run", "2026-11-20T08:00:00", "2026-11-20T08:20:00"), // 20 min
  s("run", "2026-11-20T18:00:00", "2026-11-20T18:15:00"), // 35 min that day
  s("run", "2026-11-21T23:40:00", "2026-11-22T00:20:00"), // 20 min each side of midnight
  s("run", "2026-11-22T07:00:00", "2026-11-22T07:10:00"), // 30 min on the 22nd
  s("read", "2026-11-22T09:00:00", "2026-11-22T11:00:00"),
];

const manual: Result = { id: "5k", subGoal: "run", name: "Ran 5k", type: "manual", every_days: 1, archived: false };

const water: Result = { id: "water", subGoal: "run", name: "Water plants", type: "routine", every_days: 7, archived: false };
const waterCheck = (uid: string, day: string, removed_at = ""): ResultCheck => ({
  uid,
  result: "water",
  day,
  checked_at: `${day}T08:00:00+01:00`,
  note: "",
  minutes_since_last: 0,
  removed_at,
});

const check = (uid: string, day: string, at: string, removed_at = ""): ResultCheck => ({
  uid,
  result: "5k",
  day,
  checked_at: `${at}+01:00`,
  note: "",
  minutes_since_last: 0,
  removed_at,
});

describe("minutes since the last check", () => {
  const now = new Date("2026-11-22T12:00:00+01:00");

  it("count sub-goal time from a timestamp, cutting a session that straddles it", () => {
    expect(minutesSince(entries, run, "2026-11-20T18:05:00+01:00", now)).toBe(10 + 40 + 10);
  });

  it("count from the sub-goal's created day, or all its sessions without one", () => {
    expect(minutesSince(entries, run, null, now)).toBe(20 + 15 + 40 + 10);
    expect(minutesSince(entries, { ...run, created: "2026-11-21" }, null, now)).toBe(40 + 10);
  });

  it("stop at the given time", () => {
    expect(minutesSince(entries, run, null, new Date("2026-11-22T00:00:00+01:00"))).toBe(20 + 15 + 20);
  });

  it("use the latest standing check of the result before the new one", () => {
    const checks = [
      check("a", "2026-11-20", "2026-11-20T09:00:00"),
      check("b", "2026-11-21", "2026-11-21T12:00:00", "2026-11-21T12:01:00+01:00"),
      check("c", "2026-11-22", "2026-11-22T13:00:00"),
    ];
    expect(lastCheck(checks, "5k", now)?.uid).toBe("a");
    expect(minutesSinceLastCheck([manual], run, checks, entries, now)).toBe(15 + 40 + 10);
    expect(minutesSinceLastCheck([manual], run, [], entries, now)).toBe(20 + 15 + 40 + 10);
  });

  it("count from the last check of any result on the sub-goal, and only that sub-goal", () => {
    const pb: Result = { ...manual, id: "pb", name: "Personal best" };
    const book: Result = { ...manual, id: "book", subGoal: "read", name: "Finished a book" };
    const checks = [
      check("a", "2026-11-20", "2026-11-20T09:00:00"),
      { ...check("p", "2026-11-21", "2026-11-21T08:00:00"), result: "pb" },
      { ...check("b", "2026-11-22", "2026-11-22T06:00:00"), result: "book" },
    ];
    const results = [manual, pb, book];
    expect(lastSubGoalCheck(checks, results, "run", now)?.uid).toBe("p");
    expect(minutesSinceLastCheck(results, run, checks, entries, now)).toBe(40 + 10);
  });
});

describe("done results", () => {
  const checks = [
    check("x", "2026-11-22", "2026-11-22T20:00:00"),
    check("y", "2026-11-21", "2026-11-21T20:00:00", "2026-11-21T20:05:00+01:00"),
    { ...check("w", "2026-11-21", "2026-11-21T20:00:00"), result: "unknown" },
  ];

  it("list standing checks of manual results and routines by day and result order, without unknown results", () => {
    const done = doneResults([manual, water], [...checks, waterCheck("v", "2026-11-21")]);
    expect(done.map((d) => [d.day, d.result, d.type])).toEqual([
      ["2026-11-21", "water", "routine"],
      ["2026-11-22", "5k", "manual"],
    ]);
  });

  it("list several checks of one result on a day in the order they were made", () => {
    const more = [check("m2", "2026-11-22", "2026-11-22T21:00:00"), check("m1", "2026-11-22", "2026-11-22T19:00:00")];
    const done = doneResults([manual], more);
    expect(done.map((d) => d.check.uid)).toEqual(["m1", "m2"]);
  });

  it("find the standing check to undo by its uid", () => {
    expect(standingCheckByUid(checks, "x")?.uid).toBe("x");
    expect(standingCheckByUid(checks, "y")).toBeNull();
    expect(standingChecks(checks, "5k").map((c) => c.uid)).toEqual(["x"]);
  });
});

describe("open results", () => {
  const today = "2026-11-23";

  it("keep a manual result open until it has a standing check, whatever the day", () => {
    expect(openResults([manual], [], today)).toEqual([manual]);
    expect(openResults([manual], [check("x", "2026-10-01", "2026-10-01T20:00:00")], today)).toEqual([]);
    expect(openResults([manual], [check("x", "2026-11-22", "2026-11-22T20:00:00", "2026-11-23T08:00:00+01:00")], today)).toEqual([manual]);
  });

  it("keep a routine open while it is due", () => {
    expect(openResults([water], [], today)).toEqual([water]);
    expect(openResults([water], [waterCheck("w", "2026-11-20")], today)).toEqual([]);
  });
});

describe("routines", () => {
  it("are due before their first check", () => {
    expect(routineDue(water, [], "2026-11-23")).toBe(true);
  });

  it("are due again every_days after the latest standing check, so a late tick moves the next due day", () => {
    const checks = [waterCheck("a", "2026-11-10"), waterCheck("b", "2026-11-18")];
    expect(routineDue(water, checks, "2026-11-24")).toBe(false);
    expect(routineDue(water, checks, "2026-11-25")).toBe(true);
  });

  it("count daily ones as done for today only, and ignore undone checks", () => {
    const daily = { ...water, every_days: 1 };
    expect(routineDue(daily, [waterCheck("a", "2026-11-23")], "2026-11-23")).toBe(false);
    expect(routineDue(daily, [waterCheck("a", "2026-11-23")], "2026-11-24")).toBe(true);
    expect(routineDue(daily, [waterCheck("a", "2026-11-23", "2026-11-23T09:00:00+01:00")], "2026-11-23")).toBe(true);
  });

  it("list their standing checks as done entries", () => {
    expect(doneResults([water], [waterCheck("a", "2026-11-20")], entries)).toEqual([
      { type: "routine", result: "water", day: "2026-11-20", check: waterCheck("a", "2026-11-20") },
    ]);
  });
});

describe("done window", () => {
  it("lists entries up to 7 days after their day", () => {
    expect(inDoneWindow("2026-11-16", "2026-11-23")).toBe(true);
    expect(inDoneWindow("2026-11-15", "2026-11-23")).toBe(false);
  });
});

describe("key results", () => {
  const apps: Result = { id: "apps", subGoal: "job-search", name: "Applications", type: "manual", every_days: 0, archived: false, target: 3, due: "2027-01-31" };
  const c = (uid: string, day: string, removed_at = ""): ResultCheck => ({ uid, result: "apps", day, checked_at: `${day}T08:00:00+01:00`, note: "", minutes_since_last: 0, removed_at });
  const checks = [c("a", "2026-10-01"), c("b", "2026-11-10"), c("x", "2026-11-20", "2026-11-20T09:00:00+01:00"), c("d", "2026-11-23")];

  it("count every standing check, or only those in the last every_days days", () => {
    expect(keyResultCount(apps, checks, "2026-11-23")).toBe(3);
    expect(keyResultCount({ ...apps, every_days: 30 }, checks, "2026-11-23")).toBe(2);
    expect(keyResultCount({ ...apps, every_days: 14 }, checks, "2026-11-23")).toBe(2);
    expect(keyResultCount({ ...apps, every_days: 13 }, checks, "2026-11-23")).toBe(1);
  });

  it("are met for good only without a window, once the count reaches the target", () => {
    expect(keyResultMet(apps, checks)).toBe(true);
    expect(keyResultMet({ ...apps, target: 4 }, checks)).toBe(false);
    expect(keyResultMet({ ...apps, every_days: 30 }, checks)).toBe(false);
  });

  it("are never on the open list, checked or not", () => {
    expect(openResults([apps], [], "2026-11-23")).toEqual([]);
    expect(openResults([apps], checks, "2026-11-23")).toEqual([]);
  });
});
