import { describe, expect, it } from "vitest";
import { eventBuckets, maxSize, type GoalEvent } from "../src/stats";

const e = (day: string, id: string): GoalEvent => ({ day, id });

describe("buckets of dated events", () => {
  const now = new Date("2026-11-25T12:00:00+01:00");
  const events = [e("2026-11-02", "career"), e("2026-11-23", "family"), e("2026-11-23", "career"), e("2026-11-24", "career"), e("2026-11-30", "career")];

  it("shows all time in Max at a bucket size that fits the span", () => {
    expect(maxSize("2026-11-01", "2026-11-30")).toBe("day");
    expect(maxSize("2026-09-01", "2026-11-30")).toBe("week");
    expect(maxSize("2024-12-01", "2026-11-30")).toBe("month");
    expect(maxSize("2020-01-01", "2026-11-30")).toBe("year");
    const max = eventBuckets([e("2025-12-31", "family"), ...events], "max", now);
    expect(max.size).toBe("month");
    expect(max.buckets[0].start).toBe("2025-12-01");
    expect(max.buckets.reduce((n, b) => n + b.total, 0)).toBe(5);
  });

  it("shows windows ending now: a day by hour, a week or month by day, a year by month", () => {
    const day = eventBuckets(events, "day", now);
    expect(day.size).toBe("hour");
    expect(day.buckets).toHaveLength(24);
    expect([day.buckets[0].start, day.buckets.at(-1)!.start]).toEqual(["2026-11-24T13:00", "2026-11-25T12:00"]);
    const week = eventBuckets(events, "week", now);
    expect(week.size).toBe("day");
    expect(week.buckets.map((b) => b.start)).toEqual(["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"]);
    expect(eventBuckets(events, "month", now).buckets).toHaveLength(30);
    const year = eventBuckets(events, "year", now);
    expect([year.size, year.buckets.length, year.buckets[0].start]).toEqual(["month", 12, "2025-12-01"]);
  });

  it("counts events per series in the day's bucket, and none after now", () => {
    const week = eventBuckets(events, "week", now);
    expect(week.buckets.slice(4, 6).map((b) => b.byGoal)).toEqual([{ family: 1, career: 1 }, { career: 1 }]);
    const sum = (v: "week" | "month" | "year" | "max") => eventBuckets(events, v, now).buckets.reduce((n, b) => n + b.total, 0);
    expect([sum("week"), sum("month"), sum("year"), sum("max")]).toEqual([3, 4, 4, 4]);
  });
});

describe("eventBuckets with an event without a day", () => {
  it("skips it", () => {
    const { buckets } = eventBuckets([{ day: "", id: "a" }, { day: "2026-12-10", id: "a" }], "week", new Date(2026, 11, 14));
    expect(buckets.reduce((n, b) => n + b.total, 0)).toBe(1);
  });
});
