import { describe, expect, it } from "vitest";
import { gapText, planChart, stepPath } from "../src/planChart";
import type { Config, Milestone } from "../src/types";

const ms = (id: string, subGoal: string, planned: string, done = ""): Milestone => ({ id, subGoal, name: id, planned, forecast: "", done, gate: "", result: "" });
const config = (milestones: Milestone[]): Config => ({
  goals: [{ id: "career", name: "Career", rank: 1, archived: false, color: "sky" }],
  subGoals: [
    { id: "job", goal: "career", name: "Job", archived: false, created: "", rank: 1, status: "active" },
    { id: "park", goal: "career", name: "Parked", archived: false, created: "", rank: 2, status: "parked" },
  ],
  results: [], steps: [], stepItems: [], milestones,
});

describe("planChart", () => {
  it("counts milestones planned and reached by date, over active goals only", () => {
    const c = planChart(config([ms("a", "job", "2026-11-01", "2026-10-28"), ms("b", "job", "2026-12-01"), ms("c", "job", "2027-02-01"), ms("p", "park", "2026-11-15", "2026-11-15")]), "2026-12-21")!;
    expect(c.planned.map((p) => [p.day, p.count])).toEqual([["2026-11-01", 1], ["2026-12-01", 2], ["2027-02-01", 3]]);
    expect(c.reached.map((p) => [p.day, p.count])).toEqual([["2026-10-28", 1]]);
    expect([c.from, c.to, c.max]).toEqual(["2026-10-23", "2027-02-01", 3]);
    expect(c.gap).toBe(-1);
  });

  it("is ahead when more were reached than planned by today, and ends at today when the plan is over", () => {
    const c = planChart(config([ms("a", "job", "2026-12-30", "2026-12-10"), ms("b", "job", "2026-11-01", "2026-11-01")]), "2026-12-21")!;
    expect(c.gap).toBe(1);
    expect(c.to).toBe("2026-12-30");
    expect(planChart(config([ms("a", "job", "2026-11-01", "2026-11-01")]), "2026-12-21")!.to).toBe("2026-12-21");
  });

  it("has no chart without planned milestones", () => {
    expect(planChart(config([]), "2026-12-21")).toBeNull();
  });

  it("words the gap", () => {
    expect(gapText(0)).toBe("On plan");
    expect(gapText(2)).toBe("2 ahead of plan");
    expect(gapText(-1)).toBe("1 behind plan");
  });

  it("draws a step line that rises on each day and stops at the end given", () => {
    const x = (d: string) => Number(d.slice(8));
    const y = (n: number) => 10 - n;
    expect(stepPath([{ day: "2026-12-03", count: 1 }, { day: "2026-12-09", count: 2 }], "2026-12-01", "2026-12-05", x, y)).toBe("M1,10 H3 V9 H5 V9");
  });
});
