import { describe, expect, it } from "vitest";
import { countdown, daysLeft, diagramModel, delayText, nowText, timeBarShare } from "../src/goalDiagram";
import type { Config, Step } from "../src/types";

const step = (o: Partial<Step>): Step => ({
  id: "s", subGoal: "job", milestone: "", order: 1, kind: "current", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "", ...o,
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
    step({ id: "b", order: 1, kind: "done", milestone: "m1", label: "Write CV", done: "2026-12-01" }),
    step({ id: "c", order: 3, kind: "decision", milestone: "m2", label: "Accept?", date: "2026-12-25" }),
    step({ id: "d", order: 4, kind: "fog", milestone: "m2", label: "Later", date: "2026-12-20" }),
    step({ id: "x", subGoal: "other", order: 1, kind: "next" }),
  ];

  it("orders steps, groups them by milestone in planned order and picks the first open step as Now", () => {
    const m = diagramModel(config(steps), [], "job", "2026-12-15");
    expect(m.groups.map((g) => [g.milestone?.name, g.steps.map((s) => s.step.id)])).toEqual([["Applied", ["b", "a"]], ["Offer", ["c", "d"]]]);
    expect(m.now?.step.id).toBe("a");
  });

  const ids = (steps: Step[]) => diagramModel(config(steps), [], "job", "2026-12-15").groups.map((g) => g.steps.map((n) => n.step.id));

  it("puts a milestone's done steps before its open ones, oldest done date first, whatever their order numbers", () => {
    expect(
      ids([
        step({ id: "fog", order: 1, kind: "fog", milestone: "m1" }),
        step({ id: "open", order: 2, kind: "next", milestone: "m1" }),
        step({ id: "newer", order: 3, kind: "next", done: "2026-12-10", milestone: "m1" }),
        step({ id: "tie2", order: 6, kind: "done", done: "2026-12-05", milestone: "m1" }),
        step({ id: "tie1", order: 5, kind: "done", done: "2026-12-05", milestone: "m1" }),
        step({ id: "older", order: 9, kind: "done", done: "2026-12-01", milestone: "m1" }),
        step({ id: "undated", order: 10, kind: "done", milestone: "m1" }),
      ]),
    ).toEqual([["undated", "older", "tie1", "tie2", "newer", "fog", "open"]]);
  });

  it("keeps open steps in the sheet's order, also when a later one has an earlier date", () => {
    expect(
      ids([
        step({ id: "third", order: 3, kind: "decision", milestone: "m1", date: "2026-12-16" }),
        step({ id: "first", order: 1, kind: "fog", milestone: "m1", date: "2026-12-30" }),
        step({ id: "second", order: 2, kind: "next", milestone: "m1", date: "2026-12-20" }),
      ]),
    ).toEqual([["first", "second", "third"]]);
  });

  it("keeps a done step in its own milestone, also when an earlier milestone is still open", () => {
    expect(
      ids([
        step({ id: "open1", order: 1, kind: "next", milestone: "m1" }),
        step({ id: "open2", order: 2, kind: "next", milestone: "m2" }),
        step({ id: "done2", order: 3, kind: "done", done: "2026-12-01", milestone: "m2" }),
      ]),
    ).toEqual([["open1"], ["done2", "open2"]]);
  });

  it("keeps the first open step in the sheet's order as Now when done steps move above it", () => {
    const mixed = [
      step({ id: "fog", order: 1, kind: "fog", milestone: "m1" }),
      step({ id: "now", order: 2, kind: "next", milestone: "m1", date: "2026-12-30" }),
      step({ id: "after", order: 3, kind: "current", milestone: "m1", date: "2026-12-16" }),
      step({ id: "done", order: 4, kind: "done", done: "2026-12-01", milestone: "m1" }),
    ];
    expect(diagramModel(config(mixed), [], "job", "2026-12-15").now?.step.id).toBe("now");
  });

  it("takes Now in path order, so a step of an earlier milestone comes first whatever its order number", () => {
    const m = diagramModel(config([step({ id: "late", order: 1, kind: "next", milestone: "m2" }), step({ id: "early", order: 9, kind: "repeat", milestone: "m1" })]), [], "job", "2026-12-15");
    expect(m.now?.step.id).toBe("early");
  });

  it("skips done and fog steps for Now, and has none when only those are left", () => {
    expect(diagramModel(config([step({ id: "x", kind: "next", done: "2026-12-01", order: 1 }), step({ id: "f", kind: "fog", order: 2 }), step({ id: "y", kind: "current", order: 3 })]), [], "job", "2026-12-15").now?.step.id).toBe("y");
    expect(diagramModel(config([step({ id: "x", kind: "done", order: 1 }), step({ id: "f", kind: "fog", order: 2 })]), [], "job", "2026-12-15").now).toBeNull();
  });

  const nowOf = (list: Step[]) => diagramModel(config(list), [], "job", "2026-12-15").now?.step.id ?? null;
  const waits = { waitingFor: "Frank" };

  it("skips a waiting step for Now, and two in a row", () => {
    expect(nowOf([step({ id: "w", order: 1, ...waits }), step({ id: "n", order: 2 })])).toBe("n");
    expect(nowOf([step({ id: "w", order: 1, ...waits }), step({ id: "v", order: 2, waitingFor: "Grace" }), step({ id: "n", order: 3 })])).toBe("n");
  });

  it("takes the first waiting step as Now when every open step waits, also with fog left before it", () => {
    expect(nowOf([step({ id: "w", order: 1, ...waits }), step({ id: "v", order: 2, ...waits })])).toBe("w");
    expect(nowOf([step({ id: "f", order: 1, kind: "fog" }), step({ id: "w", order: 2, ...waits }), step({ id: "g", order: 3, kind: "fog" })])).toBe("w");
  });

  it("never takes a done step for Now, whatever its waiting_for says", () => {
    expect(nowOf([step({ id: "d", order: 1, done: "2026-12-01", ...waits }), step({ id: "w", order: 2, ...waits })])).toBe("w");
    expect(nowOf([step({ id: "d", order: 1, kind: "done", ...waits })])).toBeNull();
  });

  it("keeps a waiting step's date as the countdown when it is the nearest", () => {
    const m = diagramModel(config([step({ id: "w", order: 1, date: "2026-12-20", ...waits }), step({ id: "n", order: 2, date: "2026-12-30" })]), [], "job", "2026-12-15");
    expect(m.now?.step.id).toBe("n");
    expect(m.upcoming).toEqual({ step: expect.objectContaining({ id: "w" }), when: "in 5 days", days: 5 });
  });

  it("names the nearest upcoming unfinished dated step with its countdown", () => {
    const m = diagramModel(config([...steps, step({ id: "e", kind: "done", done: "2026-12-16", date: "2026-12-16", order: 5 })]), [], "job", "2026-12-15");
    expect(m.upcoming).toEqual({ step: expect.objectContaining({ id: "d" }), when: "in 5 days", days: 5 });
  });

  it("gives the delay of the first open milestone whose forecast is after its plan", () => {
    expect(diagramModel(config(steps), [], "job", "2026-12-15").lateDays).toBe(9);
    const done = config(steps);
    done.milestones = done.milestones.map((m) => ({ ...m, done: m.id === "m1" ? "2027-01-09" : "" }));
    expect(diagramModel(done, [], "job", "2026-12-15").lateDays).toBe(0);
  });

  it("counts a repeat step against its target", () => {
    const m = diagramModel(config([step({ id: "r", kind: "repeat", target: 24, order: 1 })]), [], "job", "2026-12-15");
    expect(m.groups[0].steps[0].count).toBe(0);
    expect(m.groups[0].steps[0].target).toBe(24);
  });
});

describe("card texts", () => {
  it("words a delay in days under a week and in weeks from then on", () => {
    expect(delayText(3)).toBe("3 d");
    expect(delayText(7)).toBe("1 wk");
    expect(delayText(10)).toBe("1 wk");
    expect(delayText(15)).toBe("2 wk");
  });

  it("gives the days left, and adds a repeat step's count to its label", () => {
    expect(daysLeft(11)).toBe("11 d");
    expect(daysLeft(0)).toBe("today");
    const node = { step: step({ kind: "repeat", label: "Applications" }), count: 12, target: 24, when: "" };
    expect(nowText(node)).toBe("Applications 12/24");
    expect(nowText({ ...node, step: step({ kind: "next", label: "Call" }) })).toBe("Call");
  });
});

describe("time bar", () => {
  it.each([
    ["2026-12-15", 0],
    ["2026-12-24", 0.3],
    ["2027-01-14", 1],
    ["2027-01-15", null],
    ["2026-12-14", null],
    ["", null],
  ])("for %s, seen on 15 December, is %s of 30 days", (date, share) => {
    expect(timeBarShare(date, "2026-12-15")).toBe(share);
  });
});
