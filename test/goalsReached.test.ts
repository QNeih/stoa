import { describe, expect, it } from "vitest";
import { eventBuckets } from "../src/stats";
import { allTimeCounts, finishedStepEvents, milestoneEvents } from "../src/goalsReached";
import type { Config, Milestone, ResultCheck, Step } from "../src/types";

const milestone = (o: Partial<Milestone>): Milestone => ({ id: "m", subGoal: "job", name: "M", planned: "", forecast: "", done: "", gate: "", result: "", ...o });
const step = (o: Partial<Step>): Step => ({ id: "s", subGoal: "job", milestone: "", order: 1, kind: "done", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", ...o });

const config: Config = {
  goals: [
    { id: "career", name: "Career", rank: 1, archived: false, color: "sage" },
    { id: "build", name: "Build", rank: 2, archived: false, color: "rose" },
  ],
  subGoals: [
    { id: "job", goal: "career", name: "Job", archived: false, created: "", rank: 1, status: "active" },
    { id: "raise", goal: "career", name: "Raise", archived: false, created: "", rank: 2, status: "active" },
    { id: "app", goal: "build", name: "App", archived: false, created: "", rank: 1, status: "active" },
  ],
  results: [{ id: "apply", subGoal: "job", goal: "", name: "Apply", type: "manual", every_days: 0, archived: false, target: 10, due: "" }],
  milestones: [
    milestone({ id: "m1", subGoal: "job", done: "2026-12-10" }),
    milestone({ id: "m2", subGoal: "job", done: "" }),
    milestone({ id: "m3", subGoal: "raise", done: "2026-12-12" }),
    milestone({ id: "m4", subGoal: "app", done: "2026-12-12" }),
  ],
  steps: [
    step({ id: "s1", done: "2026-12-11" }),
    step({ id: "s2", kind: "next" }),
    step({ id: "s3", kind: "repeat", target: 5 }),
    step({ id: "s4", kind: "repeat", target: 5, result: "apply" }),
    step({ id: "s5", subGoal: "raise", done: "2026-12-11" }),
  ],
  stepItems: [
    { id: "i1", step: "s3", day: "2026-12-12", label: "Acme", outcome: "Waiting" },
    { id: "i2", step: "s3", day: "2026-12-13", label: "Beta", outcome: "Rejected" },
  ],
};
const check = (uid: string, day: string): ResultCheck => ({ uid, result: "apply", day, checked_at: "", note: "", minutes_since_last: 0, removed_at: "" });

describe("goals reached", () => {
  it("counts reached milestones per area, or per goal", () => {
    expect(milestoneEvents(config, "area")).toEqual([
      { day: "2026-12-10", id: "career" }, { day: "2026-12-12", id: "career" }, { day: "2026-12-12", id: "build" },
    ]);
    expect(milestoneEvents(config, "goal").map((e) => e.id)).toEqual(["job", "raise", "app"]);
  });

  it("counts finished steps of a goal, every repeat item as one, linked repeats from their checks", () => {
    const events = finishedStepEvents(config, [check("c1", "2026-12-14"), check("c2", "2026-12-15")], "job");
    expect(events.map((e) => e.day).sort()).toEqual(["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]);
    expect(new Set(events.map((e) => e.id))).toEqual(new Set(["job"]));
  });

  it("totals events per id", () => {
    expect(allTimeCounts(milestoneEvents(config, "area"))).toEqual({ career: 2, build: 1 });
  });

  it("buckets events on the view machinery: the week by day", () => {
    const now = new Date("2026-12-15T10:00:00+01:00");
    const { size, buckets } = eventBuckets(milestoneEvents(config, "area"), "week", now);
    expect(size).toBe("day");
    expect(buckets.map((b) => b.start)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]);
    expect(buckets[1].byGoal).toEqual({ career: 1 });
    expect(buckets[3].byGoal).toEqual({ career: 1, build: 1 });
    expect(buckets[3].totalMs).toBe(2);
  });

  it("buckets all time from the first event and is empty without events", () => {
    const now = new Date("2026-12-15T10:00:00+01:00");
    expect(eventBuckets([], "max", now).buckets).toEqual([]);
    const max = eventBuckets(milestoneEvents(config, "area"), "max", now);
    expect(max.buckets[0].start).toBe("2026-12-10");
    expect(max.buckets.reduce((n, b) => n + b.totalMs, 0)).toBe(3);
  });
});
