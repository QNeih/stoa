import { describe, expect, it } from "vitest";
import { daysBetween, isoLocal, localDate, startOfWeek } from "../src/time";

describe("time", () => {
  it("writes ISO times with the local offset", () => {
    expect(isoLocal(new Date("2026-11-22T20:05:00Z"))).toBe("2026-11-22T21:05:00+01:00");
    expect(isoLocal(new Date("2026-07-01T10:00:00Z"))).toBe("2026-07-01T12:00:00+02:00");
  });

  it("starts the week on Monday and counts calendar days", () => {
    expect(localDate(startOfWeek(new Date("2026-11-22T12:00:00+01:00")))).toBe("2026-11-16");
    expect(daysBetween("2026-11-20", "2026-11-22")).toBe(2);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });
});
