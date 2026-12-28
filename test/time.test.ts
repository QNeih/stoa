import { describe, expect, it } from "vitest";
import { daysBetween, isoLocal, msUntilTomorrow } from "../src/time";

describe("time", () => {
  it("writes ISO times with the local offset", () => {
    expect(isoLocal(new Date("2026-11-22T20:05:00Z"))).toBe("2026-11-22T21:05:00+01:00");
    expect(isoLocal(new Date("2026-07-01T10:00:00Z"))).toBe("2026-07-01T12:00:00+02:00");
  });

  it("counts the time to the next local midnight, also on a day with a clock change", () => {
    expect(msUntilTomorrow(new Date("2026-11-22T23:59:00+01:00"))).toBe(60_000);
    expect(msUntilTomorrow(new Date("2026-10-25T00:00:00+02:00"))).toBe(25 * 3_600_000);
  });

  it("counts calendar days", () => {
    expect(daysBetween("2026-11-20", "2026-11-22")).toBe(2);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });
});
