import { describe, expect, it } from "vitest";
import { countdown, diagramModel } from "../src/goalDiagram";
import type { Config, Step } from "../src/types";

const step = (o: Partial<Step>): Step => ({
  id: "s", subGoal: "job", milestone: "", order: 1, kind: "current", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", ...o,
});
const config = (steps: Step[]): Config => ({
  goals: [], subGoals: [], results: [], stepItems: [], steps,
  milestones: [
    { id: "m2", subGoal: "job", name: "Offer", planned: "2027-02-01", forecast: "", done: "", gate: "", result: "" },
    { id: "m1", subGoal: "job", name: "Applied", planned: "2027-01-01", forecast: "2027-01-10", done: "", gate: "", result: "" },
  ],
});

describe("countdown", () => {
  it("words a future date and says nothing for a past or empty one", () => {
    expect(countdown("2026-12-21", "2026-12-15")).toBe("in 6 days");
    expect(countdown("2026-12-16", "2026-12-15")).toBe("tomorrow");
    expect(countdown("2026-12-15", "2026-12-15")).toBe("today");
    expect(countdown("2026-12-10", "2026-12-15")).toBe("");
    expect(countdown("", "2026-12-15")).toBe("");
  });
});

describe("diagramModel", () => {
  const steps = [
    step({ id: "a", order: 2, kind: "next", milestone: "m1", label: "Send CV" }),
    step({ id: "b", order: 1, kind: "done", milestone: "m1", label: "Write CV" }),
    step({ id: "c", order: 3, kind: "decision", milestone: "m2", label: "Accept?", date: "2026-12-25" }),
    step({ id: "d", order: 4, kind: "fog", milestone: "m2", label: "Later", date: "2026-12-20" }),
    step({ id: "x", subGoal: "other", order: 1, kind: "next" }),
  ];

  it("orders steps, groups them by milestone in planned order and picks the Next step", () => {
    const m = diagramModel(config(steps), [], "job", "2026-12-15");
    expect(m.groups.map((g) => [g.milestone?.name, g.steps.map((s) => s.step.id)])).toEqual([["Applied", ["b", "a"]], ["Offer", ["c", "d"]]]);
    expect(m.next?.id).toBe("a");
  });

  it("names the nearest upcoming dated step with its countdown", () => {
    const m = diagramModel(config(steps), [], "job", "2026-12-15");
    expect(m.upcoming).toEqual({ step: expect.objectContaining({ id: "d" }), when: "in 5 days" });
  });

  it("counts a repeat step against its target", () => {
    const m = diagramModel(config([step({ id: "r", kind: "repeat", target: 24, order: 1 })]), [], "job", "2026-12-15");
    expect(m.groups[0].steps[0].count).toBe(0);
    expect(m.groups[0].steps[0].target).toBe(24);
  });

  it("skips a next step that is already done", () => {
    const m = diagramModel(config([step({ id: "x", kind: "next", done: "2026-12-01", order: 1 }), step({ id: "y", kind: "current", order: 2 })]), [], "job", "2026-12-15");
    expect(m.next?.id).toBe("y");
  });
});
