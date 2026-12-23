// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import type { BuildsSnapshot } from "../src/github";
import { BuildsScreen } from "../src/screens/Builds";
import { StoaProvider, loadData } from "../src/state";
import type { Config } from "../src/types";
import { fakeGitHub, type FakeRepo } from "./fakeGitHub";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config: Config = { goals: [], subGoals: [], results: [], milestones: [], steps: [], stepItems: [] };

class FakeStore {
  constructor(public token: string, public builds: BuildsSnapshot | null = null) {}
  getConfig = async () => config;
  setConfig = async () => undefined;
  isConfigDirty = async () => false;
  allChecks = async () => [];
  getAccount = async () => null;
  getSyncStatus = async () => null;
  getGithubToken = async () => this.token;
  setGithubToken = async (t: string) => void (this.token = t);
  getBuilds = async () => this.builds;
  setBuilds = async (b: BuildsSnapshot | null) => void (this.builds = b);
  order: string[] = [];
  getBuildOrder = async () => this.order;
  setBuildOrder = async (o: string[]) => void (this.order = o);
  dirtyDays = async () => [];
}

const REPOS: FakeRepo[] = [
  { name: "quiet", conclusion: "success" },
  { name: "notes", issues: [{}], conclusion: "failure", unlisted: true },
  { name: "silent", conclusion: null },
  { name: "vault", issues: [{}, {}, {}], conclusion: "success" },
  { name: "stoa", issues: [{ pr: true }, { pr: true, draft: true }, { ready: true }, { ready: true }, {}], conclusion: "success" },
  { name: "broken", conclusion: "failure" },
  { name: "katz", issues: [{ ready: true }, { ready: true, pcOnly: true }], conclusion: null },
];

describe("Builds", () => {
  let container: HTMLDivElement;
  let root: Root;
  let store: FakeStore;

  const render = async (s: FakeStore) => {
    store = s;
    const initial = await loadData(store as unknown as Store);
    await act(async () => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><BuildsScreen /></StoaProvider>));
    await act(async () => undefined);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const cards = () => [...container.querySelectorAll(".build-card")];
  const names = () => cards().map((c) => c.querySelector(".build-name")!.textContent);
  const chips = (name: string) => [...cards().find((c) => c.querySelector(".build-name")!.textContent === name)!.querySelectorAll(".chip")].map((c) => c.getAttribute("aria-label"));

  it("asks for a token in Settings when there is none, and calls nothing", async () => {
    const gh = fakeGitHub(REPOS);
    vi.stubGlobal("fetch", gh.fetcher);
    await render(new FakeStore(""));
    const link = [...container.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === "Add a GitHub token in Settings")!;
    expect(link.getAttribute("href")).toBe("#/settings");
    expect(cards()).toEqual([]);
    expect(gh.calls).toEqual([]);
  });

  it("reads GitHub on open: one card per repo, sorted, without the owner, chips for non-zero counts only", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    expect(names()).toEqual(["broken", "stoa", "katz", "vault", "quiet", "silent"]);
    expect(chips("stoa")).toEqual(["1 idea", "2 specs ready", "1 to verify"]);
    expect(container.textContent).not.toContain("notes");
    expect(chips("katz")).toEqual(["1 spec ready", "1 spec for the PC"]);
    expect(chips("vault")).toEqual(["3 ideas"]);
    expect(chips("broken")).toEqual([]);
    expect(cards().map((c) => c.querySelector(".caught-up")?.textContent ?? null)).toEqual([null, null, null, null, "All caught up", "All caught up"]);
    expect(container.querySelector(".chip.strong")!.getAttribute("aria-label")).toBe("1 to verify");
    expect([...container.querySelectorAll(".chip")].every((c) => c.querySelector("svg") && /^\d+$/.test(c.textContent!))).toBe(true);
    expect(container.textContent).not.toContain("qneih");
    expect(container.querySelector(".as-of")).toBeNull();
  });

  it("shows the deploy as a check or a cross linking to the run, and opens chips on GitHub in a new tab", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    const broken = cards()[0].querySelector<HTMLAnchorElement>(".deploy")!;
    expect(broken.getAttribute("aria-label")).toBe("Deploy failed");
    expect(broken.href).toBe("https://github.com/qneih/broken/actions/runs/1");
    expect(cards()[1].querySelector(".deploy")!.getAttribute("aria-label")).toBe("Deploy passed");
    expect(cards()[2].querySelector(".deploy")).toBeNull();
    const verify = cards()[1].querySelector<HTMLAnchorElement>(".chip.strong")!;
    expect(verify.target).toBe("_blank");
    expect(verify.href).toBe("https://github.com/qneih/stoa/pulls?q=is%3Apr%20is%3Aopen%20draft%3Afalse");
  });

  it("keeps the result on the phone and shows the last one offline, with its day once it is over two days old", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    const kept = store.builds!;
    expect(kept.repos).toHaveLength(6);
    act(() => root.unmount());
    root = createRoot(container);

    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    await render(new FakeStore("tok", { ...kept, at: "2026-12-19T09:00:00+01:00" }));
    expect(names()).toEqual(["broken", "stoa", "katz", "vault", "quiet", "silent"]);
    expect(container.textContent).not.toContain("as of");
    act(() => root.unmount());
    root = createRoot(container);

    await render(new FakeStore("tok", { ...kept, at: "2026-12-18T09:00:00+01:00" }));
    expect(container.querySelector(".as-of")!.textContent).toBe("as of 2026-12-18");
  });

  it("moves a card by dragging its grip, shifts the others meanwhile, and keeps the order for the next open", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    const offset = vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return [...(this.parentElement?.children ?? [])].indexOf(this) * 100;
    });
    await render(new FakeStore("tok"));
    expect(names()).toEqual(["broken", "stoa", "katz", "vault", "quiet", "silent"]);
    const pointer = (type: string, y: number) =>
      act(async () => void container.querySelector('[aria-label="Move vault"]')!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y })));
    await pointer("pointerdown", 350);
    await pointer("pointermove", 140);
    expect(cards().map((c) => (c as HTMLElement).style.transform)).toEqual(["", "translateY(100px)", "translateY(100px)", "translateY(-210px)", "", ""]);
    await pointer("pointerup", 140);
    expect(names()).toEqual(["broken", "vault", "stoa", "katz", "quiet", "silent"]);
    const kept = store.order;
    act(() => root.unmount());
    root = createRoot(container);
    const again = new FakeStore("tok");
    again.order = kept;
    await render(again);
    expect(names()).toEqual(["broken", "vault", "stoa", "katz", "quiet", "silent"]);
    offset.mockRestore();
  });

  it("moves a card with the arrow keys on its grip", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    await act(async () => void container.querySelector('[aria-label="Move broken"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
    expect(names()).toEqual(["stoa", "broken", "katz", "vault", "quiet", "silent"]);
  });
});
