// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/useHashRoute";

describe("routes", () => {
  it.each(["", "#", "#/", "#/today", "#/time", "#/tracker", "#/log", "#/log/new", "#/log/edit/3", "#/results", "#/nonsense"])("%s opens Goals", (hash) => {
    expect(parseRoute(hash)).toMatchObject({ tab: "goals", parts: [] });
  });

  it("keeps the path under Goals, Routines and Settings", () => {
    expect(parseRoute("#/goals")).toEqual({ tab: "goals", parts: [] });
    expect(parseRoute("#/goals/career/job")).toEqual({ tab: "goals", parts: ["career", "job"] });
    expect(parseRoute("#/routines")).toEqual({ tab: "routines", parts: [] });
    expect(parseRoute("#/settings")).toEqual({ tab: "settings", parts: [] });
  });
});
