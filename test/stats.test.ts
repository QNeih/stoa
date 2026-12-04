import { describe, expect, it } from "vitest";
import { goalStats, maxSize, timeBuckets, viewBuckets } from "../src/stats";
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

describe("goal stats", () => {
  const cfg: Config = {
    ...config,
    subGoals: [
      ...config.subGoals,
      { id: "cv", goal: "career", name: "CV", archived: true, created: "" },
      { id: "unused", goal: "career", name: "Unused", archived: true, created: "" },
      { id: "old-h", goal: "old", name: "Old subGoal", archived: false, created: "" },
    ],
  };
  const now = new Date("2026-11-25T12:00:00+01:00"); // a Wednesday
  const h = 3600_000;
  const entries: LogEntry[] = [
    s("job-search", "2026-11-24T09:00:00+01:00", "2026-11-24T10:00:00+01:00"),
    s("partner", "2026-11-23T20:00:00+01:00", "2026-11-23T23:00:00+01:00"),
    s("job-search", "2026-11-18T09:00:00+01:00", "2026-11-18T10:00:00+01:00"), // last week
    s("job-search", "2026-11-18T13:00:00+01:00", "2026-11-18T14:00:00+01:00"), // last week, after this time of day: still counts
    s("cv", "2026-11-02T10:00:00+01:00", "2026-11-02T10:30:00+01:00"),
    s("old-h", "2026-11-24T10:00:00+01:00", "2026-11-24T11:00:00+01:00"),
  ];

  it("gives this week, all of last week and all time per active goal, most time this week first", () => {
    const stats = goalStats(cfg, entries, now);
    expect(stats.map((g) => [g.goal, g.weekMs / h, g.lastWeekMs / h, g.allTimeMs / h])).toEqual([
      ["family", 3, 0, 3],
      ["career", 1, 2, 3.5],
    ]);
  });

  it("lists sub-goals with their totals, leaving out archived ones without time", () => {
    const career = goalStats(cfg, entries, now).find((g) => g.goal === "career")!;
    expect(career.subGoals).toEqual([
      { subGoal: "job-search", weekMs: 1 * h, lastWeekMs: 2 * h, allTimeMs: 3 * h },
      { subGoal: "cv", weekMs: 0, lastWeekMs: 0, allTimeMs: 0.5 * h },
    ]);
  });

  it("flags goals without time today or in the 6 days before", () => {
    const flags = (at: string) => Object.fromEntries(goalStats(cfg, entries, new Date(at)).map((g) => [g.goal, g.neglected]));
    expect(flags("2026-11-30T12:00:00+01:00")).toEqual({ career: false, family: true });
    expect(flags("2026-12-01T12:00:00+01:00")).toEqual({ career: true, family: true });
    expect(goalStats(cfg, [], now).map((g) => [g.neglected, g.lastSpentDaysAgo])).toEqual([
      [true, null],
      [true, null],
    ]);
  });
});

describe("time per bucket", () => {
  const now = new Date("2026-11-25T12:00:00+01:00");
  const h = 3600_000;
  const entries: LogEntry[] = [
    s("job-search", "2026-11-02T10:00:00+01:00", "2026-11-02T11:00:00+01:00"),
    s("partner", "2026-11-22T23:00:00+01:00", "2026-11-23T01:00:00+01:00"), // Sunday into Monday
    s("job-search", "2026-11-24T09:00:00+01:00", "2026-11-24T11:00:00+01:00"),
  ];

  it("stacks time by goal per week from the first session's week, with empty weeks, split at midnight", () => {
    expect(timeBuckets(config, entries, "week", now)).toEqual([
      { start: "2026-11-02", byGoal: { career: 1 * h }, totalMs: 1 * h },
      { start: "2026-11-09", byGoal: {}, totalMs: 0 },
      { start: "2026-11-16", byGoal: { family: 1 * h }, totalMs: 1 * h },
      { start: "2026-11-23", byGoal: { family: 1 * h, career: 2 * h }, totalMs: 3 * h },
    ]);
    expect(timeBuckets(config, entries, "week", now, 2).map((b) => b.start)).toEqual(["2026-11-16", "2026-11-23"]);
  });

  it("buckets by day, the last two weeks by default", () => {
    const days = timeBuckets(config, entries, "day", now);
    expect(days).toHaveLength(14);
    expect(days.slice(-4)).toEqual([
      { start: "2026-11-22", byGoal: { family: 1 * h }, totalMs: 1 * h },
      { start: "2026-11-23", byGoal: { family: 1 * h }, totalMs: 1 * h },
      { start: "2026-11-24", byGoal: { career: 2 * h }, totalMs: 2 * h },
      { start: "2026-11-25", byGoal: {}, totalMs: 0 },
    ]);
  });

  it("buckets by month and year too", () => {
    expect(timeBuckets(config, entries, "month", now)).toEqual([{ start: "2026-11-01", byGoal: { career: 3 * h, family: 2 * h }, totalMs: 5 * h }]);
    const older = [s("partner", "2025-12-31T10:00:00+01:00", "2025-12-31T11:00:00+01:00"), ...entries];
    expect(timeBuckets(config, older, "year", now).map((b) => [b.start, b.totalMs / h])).toEqual([
      ["2025-01-01", 1],
      ["2026-01-01", 5],
    ]);
    expect(timeBuckets(config, older, "month", now)).toHaveLength(12);
    expect(timeBuckets(config, [], "week", now)).toEqual([]);
  });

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
    // The week matches the day buckets from the 19th on.
    const days = timeBuckets(config, entries, "day", now, Infinity).filter((b) => b.start >= "2026-11-19");
    expect(sum("week")).toBe(days.reduce((n, b) => n + b.totalMs, 0));
    expect(sum("week")).toBeLessThan(sum("month"));
  });
});
