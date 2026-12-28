import { describe, expect, it } from "vitest";
import { monthGrid, shiftMonth } from "../src/month";

const blanks = (month: string) => monthGrid(month).filter((d) => d === null).length;

describe("month grid", () => {
  it("starts weeks on Monday, so a month that starts on a Sunday has six blanks", () => {
    expect(blanks("2026-11")).toBe(6);
    expect(monthGrid("2026-11")[6]).toBe("2026-11-01");
    expect(monthGrid("2026-11").at(-1)).toBe("2026-11-30");
  });

  it("has no blanks for a month that starts on a Monday", () => {
    expect(blanks("2027-02")).toBe(0);
    expect(monthGrid("2027-02")).toHaveLength(28);
  });

  it("has 29 days in a leap February", () => {
    expect(monthGrid("2028-02").at(-1)).toBe("2028-02-29");
  });

  it("holds each day once across a clock change", () => {
    const days = monthGrid("2026-10").filter(Boolean);
    expect(days).toHaveLength(31);
    expect(new Set(days).size).toBe(31);
  });

  it("moves over a year's end both ways", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});
