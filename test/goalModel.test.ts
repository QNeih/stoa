import { describe, expect, it } from "vitest";
import { repeatProgress, withReachedMilestones } from "../src/goalModel";
import type { Config, Result, ResultCheck, Step, StepItem } from "../src/types";

const step = (o: Partial<Step>): Step => ({
  id: "s1", subGoal: "job", milestone: "", order: 1, kind: "repeat", label: "Apply", detail: "", done: "", target: 24, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "", ...o,
});
const keyResult: Result = { id: "apps", subGoal: "job", goal: "", name: "Applications", type: "manual", every_days: 0, archived: false, target: 24, due: "" };
const check = (uid: string, day: string, o: Partial<ResultCheck> = {}): ResultCheck => ({ uid, result: "apps", day, checked_at: `${day}T08:00:00+01:00`, note: "", removed_at: "", ...o });

describe("repeatProgress", () => {
  it("counts the standing checks of the linked key result and lists them as items, skipping undone ones", () => {
    const checks = [check("a", "2026-12-01", { note: "Acme" }), check("b", "2026-12-02", { removed_at: "2026-12-02T09:00:00+01:00" }), check("c", "2026-12-03", { note: "Beta" }), check("x", "2026-12-04", { result: "other" })];
    const p = repeatProgress(step({ result: "apps" }), [keyResult], checks, []);
    expect(p.count).toBe(2);
    expect(p.target).toBe(24);
    expect(p.items.map((i) => [i.day, i.label])).toEqual([["2026-12-01", "Acme"], ["2026-12-03", "Beta"]]);
  });

  it("gives a linked check the outcome of the step item that carries its uid", () => {
    const checks = [check("a", "2026-12-01", { note: "Acme" }), check("b", "2026-12-02", { note: "Beta" })];
    const items: StepItem[] = [
      { id: "a", step: "s1", day: "2026-12-01", label: "Acme", outcome: "Rejected" },
      { id: "b", step: "other", day: "2026-12-02", label: "Beta", outcome: "Interview" },
    ];
    const p = repeatProgress(step({ result: "apps" }), [keyResult], checks, items);
    expect(p.count).toBe(2);
    expect(p.items.map((i) => i.outcome)).toEqual(["Rejected", ""]);
  });

  it("counts the step's own items when it has no linked key result", () => {
    const items: StepItem[] = [
      { id: "i1", step: "s1", day: "2026-12-01", label: "Acme", outcome: "Waiting" },
      { id: "i2", step: "s1", day: "2026-12-02", label: "Beta", outcome: "Rejected" },
      { id: "i3", step: "other", day: "2026-12-02", label: "Gamma", outcome: "" },
    ];
    const p = repeatProgress(step({}), [keyResult], [], items);
    expect(p.count).toBe(2);
    expect(p.items.map((i) => i.outcome)).toEqual(["Waiting", "Rejected"]);
  });

  it("falls back to the step's own items when the linked result does not exist", () => {
    expect(repeatProgress(step({ result: "gone" }), [], [check("a", "2026-12-01")], []).count).toBe(0);
  });
});

describe("withReachedMilestones", () => {
  const config = (done = ""): Config => ({
    goals: [],
    subGoals: [],
    results: [{ ...keyResult, target: 2 }],
    milestones: [{ id: "m", subGoal: "job", name: "Two", planned: "", forecast: "", done, gate: "", result: "apps" }],
    steps: [],
    stepItems: [],
  });

  it("marks a milestone done on the day its key result's standing checks reach the target", () => {
    const checks = [check("a", "2026-12-01"), check("b", "2026-12-02", { removed_at: "x" }), check("c", "2026-12-05"), check("d", "2026-12-09")];
    expect(withReachedMilestones(config(), checks).milestones[0].done).toBe("2026-12-05");
  });

  it("leaves a milestone open below the target and keeps a milestone's own done date", () => {
    expect(withReachedMilestones(config(), [check("a", "2026-12-01")]).milestones[0].done).toBe("");
    expect(withReachedMilestones(config("2026-11-01"), [check("a", "2026-12-01"), check("b", "2026-12-02")]).milestones[0].done).toBe("2026-11-01");
  });
});
