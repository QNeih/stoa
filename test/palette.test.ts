import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHART_BACKGROUND, PALETTE, PALETTE_KEYS, TEXT, contrastRatio, goalColor, nextColor, resolveColor, shades, textOn } from "../src/palette";

describe("goal palette", () => {
  it("has sixteen distinct colours", () => {
    expect(PALETTE_KEYS).toHaveLength(16);
    expect(new Set(Object.values(PALETTE)).size).toBe(16);
    for (const hex of Object.values(PALETTE)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#777777")).toBe(1);
  });

  it("labels every colour in dark text at 4.5:1 or more, since white is too faint", () => {
    for (const k of PALETTE_KEYS) {
      expect(textOn(k)).toBe(TEXT.dark);
      expect(contrastRatio(PALETTE[k], TEXT.dark)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(PALETTE[k], TEXT.white)).toBeLessThan(4.5);
    }
  });

  it("stands out at 3:1 on the dark chart surface", () => {
    for (const k of PALETTE_KEYS) expect(contrastRatio(PALETTE[k], CHART_BACKGROUND.dark)).toBeGreaterThanOrEqual(3);
  });

  it("stays visible on the light chart surface, below 3:1 so charts must name the goals", () => {
    for (const k of PALETTE_KEYS) {
      const c = contrastRatio(PALETTE[k], CHART_BACKGROUND.light);
      expect(c).toBeGreaterThanOrEqual(1.4);
      expect(c).toBeLessThan(3);
    }
  });

  it("gives a goal without a colour a stable one from its id", () => {
    expect(goalColor({ id: "career", color: "sky" })).toBe("sky");
    const pick = goalColor({ id: "career", color: "" });
    // From the first eight, as before the palette grew.
    expect(PALETTE_KEYS.slice(0, 8)).toContain(pick);
    expect(goalColor({ id: "career", color: "" })).toBe(pick);
  });

  it("gives a new goal the first colour no active goal uses", () => {
    expect(nextColor([])).toBe("rose");
    expect(nextColor([{ color: "rose", archived: false }, { color: "lime", archived: true }])).toBe("lime");
    const all = PALETTE_KEYS.map((color) => ({ color, archived: false }));
    expect(nextColor([...all, { color: "rose", archived: false }])).toBe("lime");
  });

  it("keeps the dark chart surface equal to the dark card colour in the stylesheet", () => {
    const css = readFileSync("src/style.css", "utf8");
    const dark = css.slice(css.indexOf("prefers-color-scheme: dark"));
    expect(dark.match(/--card:\s*(#[0-9a-f]{6})/)?.[1]).toBe(CHART_BACKGROUND.dark);
  });
});

describe("shades", () => {
  it("starts with the colour itself and keeps every shade distinct", () => {
    const out = shades(PALETTE.sky, 7);
    expect(out[0]).toBe(PALETTE.sky);
    expect(new Set(out).size).toBe(7);
    for (const hex of out) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("gives 1 to 10 valid, distinct shades with 3:1 on the dark chart surface for every colour", () => {
    for (const key of PALETTE_KEYS) {
      for (let n = 1; n <= 10; n++) {
        const out = shades(PALETTE[key], n);
        expect(out[0]).toBe(PALETTE[key]);
        expect(new Set(out).size).toBe(n);
        for (const hex of out) {
          expect(hex).toMatch(/^#[0-9a-f]{6}$/);
          expect(contrastRatio(hex, CHART_BACKGROUND.dark)).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("alternates lighter and darker than the colour", () => {
    const [base, light, dark] = shades("#808080", 3);
    expect(base).toBe("#808080");
    expect(light > base).toBe(true);
    expect(dark < base).toBe(true);
  });

  it("resolves a series colour from a key or a hex value", () => {
    expect(resolveColor({ id: "a", color: "sky" })).toBe(PALETTE.sky);
    expect(resolveColor({ id: "a", color: "#123456" })).toBe("#123456");
  });
});

describe("goalSeries", () => {
  it("gives the first goal the area colour and the others distinct shades", async () => {
    const { goalSeries } = await import("../src/screens/AreaView");
    const area = { id: "career", name: "Career", rank: 1, archived: false, color: "sky" as const };
    const goal = (id: string, rank: number) => ({ id, name: id, goal: "career", rank }) as never;
    const out = goalSeries(area, [goal("a", 1), goal("b", 2), goal("c", 3)]);
    expect(out[0].color).toBe(PALETTE.sky);
    expect(new Set(out.map((s) => s.color)).size).toBe(3);
  });
});
