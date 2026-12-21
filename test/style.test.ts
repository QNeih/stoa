import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/style.css", "utf8").toLowerCase();

describe("stylesheet", () => {
  it("no longer has the yellow stone accent", () => {
    for (const yellow of ["#b9a57f", "#d9c9a3", "--stone", "--accent"]) expect(css).not.toContain(yellow);
  });

  it("marks the active tab in the text colour", () => {
    expect(css).toMatch(/nav\.tabs a\.active \{[^}]*color: var\(--text\)[^}]*inset 0 3px 0 var\(--text\)/);
  });
});
