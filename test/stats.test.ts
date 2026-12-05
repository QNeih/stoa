import { describe, expect, it } from "vitest";
import { allTimeBy, maxSize, viewBuckets } from "../src/stats";
import type { Config, LogEntry } from "../src/types";

const config: Config = {
  goals: [
    { id: "career", name: "Career", rank: 1, archived: false, color: "sky" },
    { id: "family", name: "Family", rank: 2, archived: false, color: "rose" },
    { id: "old", name: "Old", rank: 3, archived: true, color: "" },
  ],
  subGoals: [
    { id: "job-search", goal: "career", name: "Job search", archived: false, created: "" },
    { id: "partner", goal: "family", name: "Time together", archived: false, created: "" },
  ],
  results: [],
};

const s = (subGoal: string, start: string, end: string): LogEntry => ({
  type: "session",
  subGoal,
  task: "",
  start,
  end,
  note: "",
});

describe("time per bucket", () => {
  const now = new Date("2026-11-25T12:00:00+01:00");
  const h = 3600_000;
  const entries: LogEntry[] = [
    s("job-search", "2026-11-02T10:00:00+01:00", "2026-11-02T11:00:00+01:00"),
    s("partner", "2026-11-22T23:00:00+01:00", "2026-11-23T01:00:00+01:00"), // Sunday into Monday
    s("job-search", "2026-11-24T09:00:00+01:00", "2026-11-24T11:00:00+01:00"),
  ];

  it("shows all time in Max at a bucket size that fits the span", () => {
    expect(maxSize("2026-11-01", "2026-11-30")).toBe("day");
    expect(maxSize("2026-09-01", "2026-11-30")).toBe("week");
    expect(maxSize("2024-12-01", "2026-11-30")).toBe("month");
    expect(maxSize("2020-01-01", "2026-11-30")).toBe("year");
    const older = [s("partner", "2025-12-31T10:00:00+01:00", "2025-12-31T11:00:00+01:00"), ...entries];
    const max = viewBuckets(config, older, "max", now);
    expect(max.size).toBe("month");
    expect(max.buckets[0].start).toBe("2025-12-01");
    expect(max.buckets.reduce((n, b) => n + b.totalMs, 0)).toBe(6 * h);
  });

  it("shows windows ending now: a day by hour, a week or month by day, a year by month", () => {
    const day = viewBuckets(config, entries, "day", now);
    expect(day.size).toBe("hour");
    expect(day.buckets).toHaveLength(24);
    expect([day.buckets[0].start, day.buckets.at(-1)!.start]).toEqual(["2026-11-24T13:00", "2026-11-25T12:00"]);
    const week = viewBuckets(config, entries, "week", now);
    expect(week.size).toBe("day");
    expect(week.buckets.map((b) => b.start)).toEqual(["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"]);
    expect(viewBuckets(config, entries, "month", now).buckets).toHaveLength(30);
    const year = viewBuckets(config, entries, "year", now);
    expect([year.size, year.buckets.length, year.buckets[0].start]).toEqual(["month", 12, "2025-12-01"]);
    // The same time in every window that covers it.
    const sum = (v: "week" | "month" | "year" | "max") => viewBuckets(config, entries, v, now).buckets.reduce((n, b) => n + b.totalMs, 0);
    expect(new Set([sum("month"), sum("year"), sum("max")]).size).toBe(1);
    // A session over midnight is cut at the day's edge.
    expect(week.buckets.slice(3, 6).map((b) => b.byGoal)).toEqual([{ family: h }, { family: h }, { career: 2 * h }]);
    expect(sum("week")).toBe(4 * h);
    expect(sum("month")).toBe(5 * h);
  });

  it("groups by sub-goal on request, and sums all time per goal or sub-goal", () => {
    expect(viewBuckets(config, entries, "week", now, "subGoal").buckets.at(-2)!.byGoal).toEqual({ "job-search": 2 * h });
    expect(allTimeBy(config, entries, now)).toEqual({ career: 3 * h, family: 2 * h });
    expect(allTimeBy(config, entries, now, "subGoal")).toEqual({ "job-search": 3 * h, partner: 2 * h });
  });
});
