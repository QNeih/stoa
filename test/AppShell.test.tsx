// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type { Account, Store } from "../src/db";
import { StoaProvider, loadData } from "../src/state";
import type { Config, StoredCheck } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOKEN = "github_pat_secret123";

const config: Config = {
  goals: [
    { id: "health", name: "Health", rank: 2, archived: false, color: "rose" },
    { id: "career", name: "Career", rank: 1, archived: false, color: "lavender" },
    { id: "attic", name: "Attic", rank: 3, archived: true, color: "" },
  ],
  subGoals: [
    { id: "job", goal: "career", name: "New job", archived: false, created: "", rank: 1, status: "active" },
    { id: "talk", goal: "career", name: "Give a talk", archived: false, created: "", rank: 2, status: "parked" },
    { id: "move", goal: "career", name: "Move abroad", archived: true, created: "", rank: 3, status: "active" },
  ],
  results: [{ id: "run", subGoal: "", goal: "health", name: "Run", type: "routine", every_days: 7, archived: false, target: null, due: "" }],
  milestones: [],
  steps: [{ id: "s1", subGoal: "job", milestone: "", order: 1, kind: "next", label: "Call recruiter", detail: "", done: "", target: null, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "" }],
  stepItems: [],
};
const checks: StoredCheck[] = [{ id: 1, uid: "c1", result: "run", day: "2026-12-10", checked_at: "2026-12-10T08:00:00+01:00", note: "", removed_at: "" }];

class FakeStore {
  token = TOKEN;
  config = config;
  account: Account | null = null;
  getConfig = async () => this.config;
  setConfig = async (c: Config) => void (this.config = c);
  isConfigDirty = async () => false;
  allChecks = async () => checks;
  getAccount = async () => this.account;
  getSyncStatus = async () => null;
  getGithubToken = async () => this.token;
  setGithubToken = async (t: string) => void (this.token = t);
  getBuilds = async () => ({ at: new Date().toISOString(), repos: [] });
  setBuilds = async () => undefined;
  getBuildOrder = async () => [];
  dirtyDays = async () => [];
}

describe("App shell", () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: FakeStore;

  const start = async (s = new FakeStore()) => {
    store = s;
    const initial = await loadData(store as unknown as Store);
    act(() => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><App /></StoaProvider>));
  };

  beforeEach(async () => {
    Element.prototype.scrollIntoView = () => undefined;
    vi.stubGlobal("fetch", async () => new Response("[]", { status: 200 }));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    location.hash = "";
    await start();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = async (hash: string) => {
    location.hash = hash;
    await act(async () => void window.dispatchEvent(new HashChangeEvent("hashchange")));
  };
  const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === text)!;
  const title = () => container.querySelector("header.top h1")!.textContent;

  it("has Goals, Routines and Builds in the bottom navigation, and no Settings tab", async () => {
    expect([...container.querySelectorAll("nav.tabs a")].map((a) => a.textContent)).toEqual(["Goals", "Routines", "Builds"]);
    await open("#/builds");
    expect(container.querySelector("nav.tabs a.active")?.textContent).toBe("Builds");
    expect(title()).toBe("Builds");
  });

  it("opens Settings from the cloud icon, signed out and signed in", async () => {
    const cloud = () => container.querySelector<HTMLAnchorElement>("header.top a.sync-badge")!;
    expect(cloud().getAttribute("href")).toBe("#/settings");
    expect(cloud().getAttribute("aria-label")).toBe("Settings, Not signed in");
    act(() => root.unmount());
    root = createRoot(container);
    const signedIn = new FakeStore();
    signedIn.account = { email: "me@example.com" };
    await start(signedIn);
    expect(cloud().getAttribute("href")).toBe("#/settings");
    await open(new URL(cloud().href).hash);
    expect(title()).toBe("Settings");
    expect(container.querySelector("nav.tabs a.active")).toBeNull();
  });

  it.each(["#/today", "#/time", "#/log", "#/results", "#/tracker", "#/goals/career"])("opens the Goals home for the retired route %s", async (hash) => {
    await open("#/routines");
    await open(hash);
    expect(container.querySelector("nav.tabs a.active")?.textContent).toBe("Goals");
    expect(title()).toBe("Goals");
    expect(container.querySelector(".goal-card")).not.toBeNull();
  });

  it.each(["#/goals/job", "#/goals/career/job"])("opens the goal for %s", async (hash) => {
    await open(hash);
    expect(title()).toBe("New job");
    expect(container.querySelector(".node.now")!.textContent).toContain("Call recruiter");
  });

  it("returns the Routines day to today after a tab change", async () => {
    await open("#/routines");
    const dayButton = () => container.querySelector<HTMLButtonElement>(".day-button")!;
    await act(async () => dayButton().click());
    await act(async () => container.querySelector<HTMLButtonElement>("[aria-label='Previous month']")!.click());
    await act(async () => container.querySelector<HTMLButtonElement>(".month-day")!.click());
    await act(() => new Promise<void>((r) => setTimeout(r, 20)));
    expect(dayButton().textContent).not.toBe("Today");
    await open("#/goals");
    await open("#/routines");
    expect(dayButton().textContent).toBe("Today");
  });

  it("lists area colours, parked goals and archived areas and goals with Restore in Settings", async () => {
    await open("#/settings");
    const colors = [...container.querySelectorAll(".area-color")].map((b) => b.textContent);
    expect(colors).toEqual(["Career", "Health"]);
    await act(async () => void (container.querySelector(".area-color") as HTMLButtonElement).click());
    expect(container.querySelector("[role=dialog]")!.getAttribute("aria-label")).toBe("Colour of Career");
    expect(container.textContent).toContain("Give a talk");
    await act(async () => void [...container.querySelectorAll("li")].find((l) => l.textContent!.startsWith("Move abroad"))!.querySelector("button")!.click());
    expect(store.config.subGoals.find((h) => h.id === "move")!.archived).toBe(false);
    await act(async () => void [...container.querySelectorAll("li")].find((l) => l.textContent!.startsWith("Attic"))!.querySelector("button")!.click());
    expect(store.config.goals.find((g) => g.id === "attic")!.archived).toBe(false);
  });

  it("saves a pasted GitHub token on the phone and removes it again", async () => {
    store.token = "";
    act(() => root.unmount());
    root = createRoot(container);
    await start(store);
    await open("#/settings");
    const input = container.querySelector<HTMLInputElement>("input[aria-label='GitHub token']")!;
    expect(input.type).toBe("password");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, " new_token ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => void button("Save token").click());
    expect(store.token).toBe("new_token");
    await act(async () => void button("Remove").click());
    expect(store.token).toBe("");
  });

  it("exports goals, routines and their checks from Settings, without the GitHub token", async () => {
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), "blob:x");
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await open("#/settings");
    await act(async () => void button("Export").click());
    const text = await blob!.text();
    const out = JSON.parse(text);
    expect(Object.keys(out).sort()).toEqual(["config", "exported_at", "result_checks"]);
    expect(out.config.results[0].id).toBe("run");
    expect(out.result_checks).toEqual([{ uid: "c1", result: "run", day: "2026-12-10", checked_at: "2026-12-10T08:00:00+01:00", note: "", removed_at: "" }]);
    expect(text).not.toContain(TOKEN);
  });
});
