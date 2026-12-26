// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import type { BuildsSnapshot } from "../src/github";
import { BuildsScreen } from "../src/screens/Builds";
import { StoaProvider, loadData, useStoa } from "../src/state";
import type { Config } from "../src/types";
import { fakeGitHub, type FakeRepo } from "./fakeGitHub";

function RefreshButton() {
  const { refreshBuilds } = useStoa();
  return (
    <button type="button" className="refresh" onClick={() => void refreshBuilds()}>
      Refresh
    </button>
  );
}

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
    await act(async () => root.render(<StoaProvider store={store as unknown as Store} initial={initial}><BuildsScreen /><RefreshButton /></StoaProvider>));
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

  const card = (name: string) => cards().find((c) => c.querySelector(".build-name")!.textContent === name)!;
  const chip = (name: string, label: string) => card(name).querySelector<HTMLButtonElement>(`.chip[aria-label="${label}"]`)!;
  const click = (el: Element) => act(async () => (el as HTMLElement).click());
  const lists = () => [...container.querySelectorAll(".build-items")];
  const rows = () => [...container.querySelectorAll<HTMLAnchorElement>(".build-items a")];
  const titles = () => rows().map((a) => a.textContent);
  const expanded = () => [...container.querySelectorAll('.chip[aria-expanded="true"]')].map((c) => c.getAttribute("aria-label"));
  const issues = (count: number) => Array.from({ length: count }, (_, i) => ({ title: `Idea ${i + 1}` }));
  const key = (label: string, pressed: string) =>
    act(async () => void container.querySelector(`[aria-label="${label}"]`)!.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true })));

  it("opens a list from a chip, switches it, closes it, and keeps only one open on the tab", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    expect(lists()).toEqual([]);
    await click(chip("stoa", "1 idea"));
    expect(titles()).toEqual(["Item 5"]);
    expect(expanded()).toEqual(["1 idea"]);
    expect(card("stoa").querySelector(".chips + .build-items")).not.toBeNull();
    await click(chip("stoa", "2 specs ready"));
    expect(titles()).toEqual(["Item 4", "Item 3"]);
    expect(expanded()).toEqual(["2 specs ready"]);
    expect(chip("stoa", "1 idea").getAttribute("aria-expanded")).toBe("false");
    await click(chip("katz", "1 spec for the PC"));
    expect(lists()).toHaveLength(1);
    expect(card("katz").querySelector(".build-items")).not.toBeNull();
    expect(expanded()).toEqual(["1 spec for the PC"]);
    await click(chip("katz", "1 spec for the PC"));
    expect(lists()).toEqual([]);
    expect(expanded()).toEqual([]);
  });

  it("links each row to its item in a new tab, under the chip's icon", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    await click(chip("stoa", "1 to verify"));
    const [row] = rows();
    expect(row.href).toBe("https://github.com/qneih/stoa/pull/1");
    expect(row.target).toBe("_blank");
    expect(row.rel).toBe("noopener noreferrer");
    expect(row.querySelector("svg")!.innerHTML).toBe(chip("stoa", "1 to verify").querySelector("svg")!.innerHTML);
  });

  it("adds a row to the filtered GitHub list above five items, and not at five", async () => {
    vi.stubGlobal("fetch", fakeGitHub([{ name: "five", issues: issues(5) }, { name: "twelve", issues: issues(12) }]).fetcher);
    await render(new FakeStore("tok"));
    await click(chip("five", "5 ideas"));
    expect(titles()).toEqual(["Idea 5", "Idea 4", "Idea 3", "Idea 2", "Idea 1"]);
    await click(chip("twelve", "12 ideas"));
    expect(titles()).toEqual(["Idea 12", "Idea 11", "Idea 10", "Idea 9", "Idea 8", "All 12 on GitHub"]);
    expect(rows()[5].href).toBe("https://github.com/qneih/twelve/issues?q=is%3Aissue%20is%3Aopen%20-label%3Aready-for-agent");
    expect(rows()[5].target).toBe("_blank");
  });

  it("opens only the row to GitHub for a result kept before items were stored", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    const old = { owner: "qneih", name: "stoa", deploy: null, runUrl: "", toVerify: 0, specs: 0, pcSpecs: 0, ideas: 2 };
    await render(new FakeStore("tok", { at: "2026-12-21T09:00:00+01:00", repos: [old] }));
    await click(chip("stoa", "2 ideas"));
    expect(titles()).toEqual(["All 2 on GitHub"]);
  });

  it("keeps the list open through a refresh while its type has items, and forgets it once there are none", async () => {
    const repos: FakeRepo[] = [{ name: "stoa", issues: issues(1) }];
    vi.stubGlobal("fetch", fakeGitHub(repos).fetcher);
    await render(new FakeStore("tok"));
    await click(chip("stoa", "1 idea"));
    const refresh = () => click(container.querySelector(".refresh")!);
    repos[0].issues = issues(2);
    await refresh();
    expect(titles()).toEqual(["Idea 2", "Idea 1"]);
    repos[0].issues = [];
    await refresh();
    expect(lists()).toEqual([]);
    repos[0].issues = issues(1);
    await refresh();
    expect(chips("stoa")).toEqual(["1 idea"]);
    expect(lists()).toEqual([]);
  });

  it("closes the open list on an arrow key move, and the order still comes out right", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    await click(chip("stoa", "1 idea"));
    await key("Move broken", "ArrowDown");
    expect(lists()).toEqual([]);
    expect(names()).toEqual(["stoa", "broken", "katz", "vault", "quiet", "silent"]);
  });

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

  it("shows the deploy as a check or a cross linking to the run", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    const broken = cards()[0].querySelector<HTMLAnchorElement>(".deploy")!;
    expect(broken.getAttribute("aria-label")).toBe("Deploy failed");
    expect(broken.href).toBe("https://github.com/qneih/broken/actions/runs/1");
    expect(cards()[1].querySelector(".deploy")!.getAttribute("aria-label")).toBe("Deploy passed");
    expect(cards()[2].querySelector(".deploy")).toBeNull();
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
    await click(chip("stoa", "2 specs ready"));
    expect([...container.querySelectorAll(".build-items a")].map((a) => a.textContent)).toEqual(["Item 4", "Item 3"]);
    act(() => root.unmount());
    root = createRoot(container);

    await render(new FakeStore("tok", { ...kept, at: "2026-12-18T09:00:00+01:00" }));
    expect(container.querySelector(".as-of")!.textContent).toBe("as of 2026-12-18");
  });

  it("moves a card by dragging its grip, shifts the others meanwhile, and keeps the order for the next open", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    const offset = vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      const pitch = container.querySelector(".build-items") ? 250 : 100;
      return [...(this.parentElement?.children ?? [])].indexOf(this) * pitch;
    });
    const top = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, container.querySelector(".build-items") ? 400 : 310, 0, 0));
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
    await render(new FakeStore("tok"));
    expect(names()).toEqual(["broken", "stoa", "katz", "vault", "quiet", "silent"]);
    const pointer = (type: string, y: number) =>
      act(async () => void container.querySelector('[aria-label="Move vault"]')!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y })));
    await click(chip("stoa", "1 idea"));
    await pointer("pointerdown", 350);
    expect(lists()).toEqual([]);
    expect(scrollBy.mock.calls).toEqual([[0, -90]]);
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
    top.mockRestore();
    scrollBy.mockRestore();
  });

  it("moves a card with the arrow keys on its grip", async () => {
    vi.stubGlobal("fetch", fakeGitHub(REPOS).fetcher);
    await render(new FakeStore("tok"));
    await act(async () => void container.querySelector('[aria-label="Move broken"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
    expect(names()).toEqual(["stoa", "broken", "katz", "vault", "quiet", "silent"]);
  });
});
