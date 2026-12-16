// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { Store } from "../src/db";
import { StoaProvider, loadData } from "../src/state";
import type { Config, StoredCheck } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config: Config = {
  goals: [{ id: "health", name: "Health", rank: 1, archived: false, color: "rose" }],
  subGoals: [],
  results: [{ id: "run", subGoal: "", goal: "health", name: "Run", type: "routine", every_days: 7, archived: false, target: null, due: "" }],
  milestones: [],
  steps: [],
  stepItems: [],
};
const checks: StoredCheck[] = [{ id: 1, uid: "c1", result: "run", day: "2026-12-10", checked_at: "2026-12-10T08:00:00+01:00", note: "", removed_at: "" }];

class FakeStore {
  getConfig = async () => config;
  setConfig = async () => undefined;
  isConfigDirty = async () => false;
  allChecks = async () => checks;
  getAccount = async () => null;
  getSyncStatus = async () => null;
  dirtyDays = async () => [];
}

describe("App shell", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    const store = new FakeStore() as unknown as Store;
    const initial = await loadData(store);
    act(() => root.render(<StoaProvider store={store} initial={initial}><App /></StoaProvider>));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const open = async (hash: string) => {
    location.hash = hash;
    await act(async () => void window.dispatchEvent(new HashChangeEvent("hashchange")));
  };

  it("has Goals, Routines and Settings in the bottom navigation and no gear in the header", () => {
    expect([...container.querySelectorAll("nav.tabs a")].map((a) => a.textContent)).toEqual(["Goals", "Routines", "Settings"]);
    expect(container.querySelector("header.top a[aria-label='Settings']")).toBeNull();
  });

  it("highlights the Settings tab on #/settings", async () => {
    await open("#/settings");
    expect(container.querySelector("nav.tabs a.active")?.textContent).toBe("Settings");
  });

  it.each(["#/today", "#/time", "#/log", "#/results", "#/tracker"])("opens Goals for the retired route %s", async (hash) => {
    await open("#/routines");
    await open(hash);
    expect(container.querySelector("nav.tabs a.active")?.textContent).toBe("Goals");
  });

  it("exports goals, routines and their checks from Settings", async () => {
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), "blob:x");
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await open("#/goals");
    const tab = [...container.querySelectorAll<HTMLAnchorElement>("nav.tabs a")].find((a) => a.textContent === "Settings")!;
    await open(new URL(tab.href).hash);
    await act(async () => void [...container.querySelectorAll("button")].find((b) => b.textContent === "Export")!.click());
    const out = JSON.parse(await blob!.text());
    expect(Object.keys(out).sort()).toEqual(["config", "exported_at", "result_checks"]);
    expect(out.config.results[0].id).toBe("run");
    expect(out.result_checks).toEqual([{ uid: "c1", result: "run", day: "2026-12-10", checked_at: "2026-12-10T08:00:00+01:00", note: "", removed_at: "" }]);
  });
});
