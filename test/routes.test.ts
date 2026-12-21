// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/useHashRoute";

describe("routes", () => {
  it.each(["", "#", "#/", "#/today", "#/time", "#/tracker", "#/log", "#/log/new", "#/log/edit/3", "#/results", "#/nonsense"])("%s opens Goals", (hash) => {
    expect(parseRoute(hash)).toMatchObject({ tab: "goals", parts: [] });
  });

  it("keeps the path under Goals, Routines, Builds and Settings", () => {
    expect(parseRoute("#/goals")).toEqual({ tab: "goals", parts: [] });
    expect(parseRoute("#/goals/job")).toEqual({ tab: "goals", parts: ["job"] });
    expect(parseRoute("#/goals/career/job")).toEqual({ tab: "goals", parts: ["career", "job"] });
    expect(parseRoute("#/routines")).toEqual({ tab: "routines", parts: [] });
    expect(parseRoute("#/builds")).toEqual({ tab: "builds", parts: [] });
    expect(parseRoute("#/settings")).toEqual({ tab: "settings", parts: [] });
  });

  it("decodes ids with spaces and non-ASCII characters", () => {
    expect(parseRoute("#/goals/raise%20at%20lise/caf%C3%A9")).toEqual({ tab: "goals", parts: ["raise at lise", "café"] });
  });
});
