import { describe, expect, it } from "vitest";
import { buildLinks, readIssues, deployOf, fetchBuilds, isCaughtUp, movedOrder, sortedBuilds, type RepoBuild } from "../src/github";
import { fakeGitHub } from "./fakeGitHub";

const repo = (name: string, o: Partial<RepoBuild> = {}): RepoBuild => ({ owner: "qneih", name, deploy: "success", runUrl: "", toVerify: 0, specs: 0, pcSpecs: 0, ideas: 0, ...o });

describe("GitHub builds", () => {
  it("counts ideas, ready specs, ready specs only the PC can build and PRs to verify, leaving drafts out", () => {
    const pr = (draft: boolean) => ({ pull_request: {}, draft, labels: [] });
    const issue = (i: object) => ({ title: "Item", html_url: "", created_at: "2026-12-01T00:00:00Z", ...i });
    expect(readIssues([pr(false), pr(true), { labels: [{ name: "ready-for-agent" }] }, { labels: ["ready-for-agent"] }, { labels: [{ name: "ready-for-agent" }, { name: "pc-only" }] }, { labels: [{ name: "pc-only" }] }, { labels: [{ name: "bug" }] }, { labels: [] }].map(issue))).toMatchObject({
      toVerify: 1,
      specs: 2,
      pcSpecs: 1,
      ideas: 3,
    });
  });

  it("keeps the items under their type, newest first, five at most, while the count stays full", () => {
    const issue = (title: string, day: number, o: { labels?: string[]; pull_request?: object; draft?: boolean } = {}) => ({
      title,
      html_url: `https://github.com/qneih/stoa/issues/${day}`,
      created_at: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`,
      labels: [],
      ...o,
    });
    const out = readIssues([
      ...[3, 7, 1, 6, 2, 5, 4].map((day) => issue(`Idea ${day}`, day)),
      issue("Spec", 8, { labels: ["ready-for-agent"] }),
      issue("PC spec", 9, { labels: ["ready-for-agent", "pc-only"] }),
      issue("Change", 10, { pull_request: {}, draft: false }),
      issue("Draft", 11, { pull_request: {}, draft: true }),
    ]);
    expect(out.ideas).toBe(7);
    expect(out.items.ideas.map((i) => i.title)).toEqual(["Idea 7", "Idea 6", "Idea 5", "Idea 4", "Idea 3"]);
    expect(out.items.ideas[0].url).toBe("https://github.com/qneih/stoa/issues/7");
    expect([out.items.specs, out.items.pcSpecs, out.items.toVerify].map((list) => list.map((i) => i.title))).toEqual([["Spec"], ["PC spec"], ["Change"]]);
  });

  it("reads a green check for success, a red cross for a failure and nothing otherwise", () => {
    expect(deployOf("success")).toBe("success");
    expect(deployOf("failure")).toBe("failure");
    expect(deployOf("timed_out")).toBe("failure");
    expect(deployOf("cancelled")).toBeNull();
    expect(deployOf(undefined)).toBeNull();
  });

  it("sorts by red deploy, then to verify, specs and ideas, with the caught-up repos last by name", () => {
    const out = sortedBuilds([
      repo("quiet"),
      repo("no-runs", { deploy: null }),
      repo("ideas", { ideas: 5 }),
      repo("specs", { specs: 1, ideas: 9 }),
      repo("verify", { toVerify: 1 }),
      repo("red", { deploy: "failure" }),
      repo("verify2", { toVerify: 2 }),
    ]);
    expect(out.map((r) => r.name)).toEqual(["red", "verify2", "verify", "specs", "ideas", "no-runs", "quiet"]);
  });

  it("keeps the order set by hand, with a caught-up repo in its place and a new one last", () => {
    const [a, b, c] = ["a", "b", "c"].map((n) => repo(n, { ideas: 1 }));
    const order = movedOrder([a, b, c], [], "qneih/c", 0);
    expect(order).toEqual(["qneih/c", "qneih/a", "qneih/b"]);
    const moved = movedOrder([repo("a"), b, c], order, "qneih/b", 0);
    expect(moved).toEqual(["qneih/b", "qneih/c", "qneih/a"]);
    expect(sortedBuilds([a, b, c, repo("new", { deploy: "failure" })], moved).map((r) => r.name)).toEqual(["b", "c", "a", "new"]);
    expect(movedOrder([b, c], moved, "qneih/b", 1)).toEqual(["qneih/c", "qneih/b", "qneih/a"]);
  });

  it("reads a waiting repo from a result kept before PC-only specs were counted", () => {
    const { pcSpecs: _, ...kept } = repo("stoa", { ideas: 1 });
    expect(isCaughtUp(kept as RepoBuild)).toBe(false);
    expect(isCaughtUp({ ...kept, ideas: 0 } as RepoBuild)).toBe(true);
  });

  it("calls a repo caught up when nothing waits and its deploy has not failed", () => {
    expect([repo("stoa"), repo("red", { deploy: "failure" }), repo("guardian", { deploy: null }), repo("ideas", { ideas: 1 })].filter(isCaughtUp).map((r) => r.name)).toEqual(["stoa", "guardian"]);
  });

  it("keeps a failed deploy red when another workflow ran green after it, and links to the failed run", async () => {
    const gh = fakeGitHub([{ name: "stoa", conclusion: "success", otherWorkflows: [{ conclusions: ["cancelled", "failure", "success"] }] }]);
    expect(await fetchBuilds("tok", gh.fetcher)).toMatchObject([{ deploy: "failure", runUrl: "https://github.com/qneih/stoa/actions/runs/2-1" }]);
  });

  it("ignores the failures of a disabled workflow and those a later run fixed", async () => {
    const gh = fakeGitHub([{ name: "stoa", conclusion: "success", otherWorkflows: [{ conclusions: ["failure"], state: "disabled_manually" }, { conclusions: ["success", "failure"] }] }]);
    expect(await fetchBuilds("tok", gh.fetcher)).toMatchObject([{ deploy: "success" }]);
  });

  it("links each chip to the filtered GitHub page and the deploy to its run", () => {
    const links = buildLinks(repo("stoa", { runUrl: "https://github.com/qneih/stoa/actions/runs/7" }));
    expect(links.toVerify).toBe("https://github.com/qneih/stoa/pulls?q=is%3Apr%20is%3Aopen%20draft%3Afalse");
    expect(links.specs).toBe("https://github.com/qneih/stoa/issues?q=is%3Aissue%20is%3Aopen%20label%3Aready-for-agent%20-label%3Apc-only");
    expect(links.pcSpecs).toBe("https://github.com/qneih/stoa/issues?q=is%3Aissue%20is%3Aopen%20label%3Aready-for-agent%20label%3Apc-only");
    expect(links.ideas).toBe("https://github.com/qneih/stoa/issues?q=is%3Aissue%20is%3Aopen%20-label%3Aready-for-agent");
    expect(links.deploy).toBe("https://github.com/qneih/stoa/actions/runs/7");
  });

  it("reads the repos the token can see, with the token as bearer", async () => {
    const gh = fakeGitHub([
      { name: "stoa", issues: [{ pr: true }, { ready: true }, {}], conclusion: "failure" },
      { name: "quiet", conclusion: null },
      { name: "attic", archived: true, issues: [{}] },
    ]);
    const out = await fetchBuilds("tok", gh.fetcher);
    const none = { toVerify: [], specs: [], pcSpecs: [], ideas: [] };
    const item = (n: number, kind = "issues") => ({ title: `Item ${n}`, url: `https://github.com/qneih/stoa/${kind}/${n}` });
    expect(out).toEqual([
      { owner: "qneih", name: "stoa", deploy: "failure", runUrl: "https://github.com/qneih/stoa/actions/runs/1", toVerify: 1, specs: 1, pcSpecs: 0, ideas: 1, items: { ...none, toVerify: [item(1, "pull")], specs: [item(2)], ideas: [item(3)] } },
      { owner: "qneih", name: "quiet", deploy: null, runUrl: "", toVerify: 0, specs: 0, pcSpecs: 0, ideas: 0, items: none },
    ]);
    expect(gh.calls.every((c) => c.auth === "Bearer tok")).toBe(true);
    expect(gh.calls.map((c) => c.url)).toContain("https://api.github.com/repos/qneih/stoa/actions/workflows/1/runs?branch=main&per_page=5&status=completed");
    expect(gh.calls.map((c) => c.url)).toContain("https://api.github.com/repos/qneih/stoa/issues?state=open&per_page=100");
  });

  it("skips a repo that is not on the project list and reads nothing of it", async () => {
    const gh = fakeGitHub([{ name: "stoa", conclusion: "success" }, { name: "notes", issues: [{}], unlisted: true }]);
    expect((await fetchBuilds("tok", gh.fetcher)).map((r) => r.name)).toEqual(["stoa"]);
    expect(gh.calls.filter((c) => c.url.includes("/notes/"))).toEqual([]);
    expect(gh.calls.map((c) => c.url)).toContain("https://api.github.com/repos/qneih/claude-config/contents/machines/cloud/nightly-build.json");
  });

  it("says so when the token can't read the project list", async () => {
    const gh = fakeGitHub([{ name: "stoa" }], "qneih", false);
    await expect(fetchBuilds("tok", gh.fetcher)).rejects.toThrow("can't read the project list in claude-config");
  });

  it("fails with a clear message when GitHub rejects the token", async () => {
    const fetcher = (async () => new Response("{}", { status: 401 })) as typeof fetch;
    await expect(fetchBuilds("bad", fetcher)).rejects.toThrow("GitHub rejected the token");
  });
});
