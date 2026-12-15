import { describe, expect, it } from "vitest";
import { outcomeState } from "../src/outcome";

describe("outcomeState", () => {
  it("maps known outcomes to their state", () => {
    expect(outcomeState("Waiting")).toBe("waiting");
    expect(outcomeState("Rejected")).toBe("rejected");
    expect(outcomeState("Success")).toBe("success");
  });

  it("reads success synonyms", () => {
    expect(outcomeState("Interview")).toBe("success");
    expect(outcomeState("Accepted")).toBe("success");
    expect(outcomeState("Offer")).toBe("success");
  });

  it("ignores case and surrounding spaces", () => {
    expect(outcomeState("  waiting ")).toBe("waiting");
    expect(outcomeState("REJECTED")).toBe("rejected");
    expect(outcomeState("oFfEr")).toBe("success");
  });

  it("returns null for unknown and empty outcomes", () => {
    expect(outcomeState("Ghosted")).toBeNull();
    expect(outcomeState("")).toBeNull();
    expect(outcomeState("   ")).toBeNull();
  });
});
