import { describe, expect, it } from "vitest";
import { routineDue, standingCheckByUid, standingChecks } from "../src/results";
import type { Result, ResultCheck } from "../src/types";

const water: Result = { id: "water", subGoal: "", goal: "home", name: "Water plants", type: "routine", every_days: 7, archived: false, target: null, due: "" };
const waterCheck = (uid: string, day: string, removed_at = ""): ResultCheck => ({
  uid,
  result: "water",
  day,
  checked_at: `${day}T08:00:00+01:00`,
  note: "",
  removed_at,
});

describe("standing checks", () => {
  const checks = [waterCheck("x", "2026-11-22"), waterCheck("y", "2026-11-21", "2026-11-21T20:05:00+01:00"), { ...waterCheck("w", "2026-11-21"), result: "other" }];

  it("find the standing check to undo by its uid", () => {
    expect(standingCheckByUid(checks, "x")?.uid).toBe("x");
    expect(standingCheckByUid(checks, "y")).toBeNull();
  });

  it("list a result's checks that were not undone", () => {
    expect(standingChecks(checks, "water").map((c) => c.uid)).toEqual(["x"]);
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
});
