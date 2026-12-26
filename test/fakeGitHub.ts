export interface FakeRepo {
  name: string;
  issues?: { pr?: boolean; draft?: boolean; ready?: boolean; pcOnly?: boolean; title?: string }[];
  conclusion?: string | null;
  otherWorkflows?: { conclusions: string[]; state?: string }[];
  archived?: boolean;
  unlisted?: boolean;
}

export function fakeGitHub(projects: FakeRepo[], owner = "qneih", listReadable = true) {
  const repos: FakeRepo[] = [...projects, { name: "claude-config", unlisted: true }];
  const calls: { url: string; auth: string }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.href, auth: new Headers(init?.headers).get("Authorization") ?? "" });
    if (url.pathname === "/user/repos") {
      return json(url.searchParams.get("page") === "1" ? repos.map((r) => ({ name: r.name, owner: { login: owner }, default_branch: "main", archived: !!r.archived })) : []);
    }
    const [, , , name, kind, , workflow] = url.pathname.split("/");
    const repo = repos.find((r) => r.name === name);
    if (!repo) return json({ message: "Not Found" }, 404);
    if (kind === "contents") {
      return listReadable ? json({ projects: repos.filter((r) => !r.unlisted).map((r) => ({ repo: `QNeih/${r.name}` })) }) : json({ message: "Not Found" }, 404);
    }
    if (kind === "issues") {
      return json(
        (repo.issues ?? []).map((i, n) => ({
          number: n + 1,
          title: i.title ?? `Item ${n + 1}`,
          html_url: `https://github.com/${owner}/${name}/${i.pr ? "pull" : "issues"}/${n + 1}`,
          created_at: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
          labels: [{ name: i.ready ? "ready-for-agent" : "idea" }, ...(i.pcOnly ? [{ name: "pc-only" }] : [])],
          ...(i.pr ? { pull_request: {}, draft: !!i.draft } : {}),
        })),
      );
    }
    if (repo.conclusion === undefined) return json({ message: "Not Found" }, 404);
    const others = repo.otherWorkflows ?? [];
    const workflows = [{ conclusions: repo.conclusion === null ? [] : [repo.conclusion], state: "active" }, ...others];
    if (!workflow) return json({ workflows: workflows.map((w, i) => ({ id: i + 1, state: w.state ?? "active" })) });
    return json({
      workflow_runs: workflows[Number(workflow) - 1].conclusions.map((conclusion, i) => ({
        conclusion,
        html_url: `https://github.com/${owner}/${name}/actions/runs/${workflow}${i ? `-${i}` : ""}`,
      })),
    });
  };
  return { fetcher: fetcher as typeof fetch, calls };
}
