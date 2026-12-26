export const READY_LABEL = "ready-for-agent";
export const PC_LABEL = "pc-only";
export const CONFIG_REPO = "claude-config";
export const PROJECTS_FILE = "machines/cloud/nightly-build.json";
const API = "https://api.github.com";
const REPOS_PER_PAGE = 100;
const MAX_REPO_PAGES = 10;
const RUNS_PER_WORKFLOW = 5;
export const ITEMS_PER_TYPE = 5;

export type Deploy = "success" | "failure" | null;

export type BuildType = "ideas" | "specs" | "pcSpecs" | "toVerify";

export interface BuildItem {
  title: string;
  url: string;
}

export interface RepoBuild {
  owner: string;
  name: string;
  deploy: Deploy;
  runUrl: string;
  toVerify: number;
  specs: number;
  pcSpecs: number;
  ideas: number;
  items?: Record<BuildType, BuildItem[]>;
}

export interface BuildsSnapshot {
  at: string;
  repos: RepoBuild[];
}

export class GitHubError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface ApiRepo {
  name: string;
  owner: { login: string };
  default_branch: string;
  archived?: boolean;
}

interface ProjectsFile {
  projects: { repo: string }[];
}

interface ApiIssue {
  title: string;
  html_url: string;
  created_at: string;
  pull_request?: unknown;
  draft?: boolean;
  labels: (string | { name?: string })[];
}

interface ApiRun {
  conclusion: string | null;
  html_url: string;
}

interface ApiRuns {
  workflow_runs: ApiRun[];
}

interface ApiWorkflows {
  workflows: { id: number; state: string }[];
}

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);

export function deployOf(conclusion: string | null | undefined): Deploy {
  if (conclusion === "success") return "success";
  return conclusion && FAILED.has(conclusion) ? "failure" : null;
}

export function repoDeploy(runsByWorkflow: ApiRun[][]): Pick<RepoBuild, "deploy" | "runUrl"> {
  const latest = runsByWorkflow
    .map((runs) => runs.find((r) => deployOf(r.conclusion)))
    .filter((r): r is ApiRun => !!r);
  const run = latest.find((r) => deployOf(r.conclusion) === "failure") ?? latest[0];
  return { deploy: deployOf(run?.conclusion), runUrl: run?.html_url ?? "" };
}

function typeOf(issue: ApiIssue): BuildType | null {
  if (issue.pull_request) return issue.draft ? null : "toVerify";
  const has = (label: string) => issue.labels.some((l) => (typeof l === "string" ? l : l.name) === label);
  if (!has(READY_LABEL)) return "ideas";
  return has(PC_LABEL) ? "pcSpecs" : "specs";
}

export function readIssues(issues: ApiIssue[]): Record<BuildType, number> & Pick<Required<RepoBuild>, "items"> {
  const newestFirst = [...issues].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const ofType = (type: BuildType) => newestFirst.filter((i) => typeOf(i) === type);
  const all = { toVerify: ofType("toVerify"), specs: ofType("specs"), pcSpecs: ofType("pcSpecs"), ideas: ofType("ideas") };
  const shown = (list: ApiIssue[]) => list.slice(0, ITEMS_PER_TYPE).map((i) => ({ title: i.title, url: i.html_url }));
  return {
    toVerify: all.toVerify.length,
    specs: all.specs.length,
    pcSpecs: all.pcSpecs.length,
    ideas: all.ideas.length,
    items: { toVerify: shown(all.toVerify), specs: shown(all.specs), pcSpecs: shown(all.pcSpecs), ideas: shown(all.ideas) },
  };
}

export const isCaughtUp = (r: RepoBuild) => r.deploy !== "failure" && ![r.toVerify, r.specs, r.pcSpecs, r.ideas].some((n) => n > 0);

export const repoKey = (r: Pick<RepoBuild, "owner" | "name">) => `${r.owner}/${r.name}`;

export function sortedBuilds(repos: RepoBuild[], order: string[] = []): RepoBuild[] {
  const place = new Map(order.map((key, i) => [key, i]));
  const placeOf = (r: RepoBuild) => place.get(repoKey(r)) ?? order.length;
  return [...repos].sort(
    (a, b) =>
      placeOf(a) - placeOf(b) ||
      Number(b.deploy === "failure") - Number(a.deploy === "failure") ||
      b.toVerify - a.toVerify ||
      b.specs - a.specs ||
      b.pcSpecs - a.pcSpecs ||
      b.ideas - a.ideas ||
      a.name.localeCompare(b.name),
  );
}

export function movedOrder(repos: RepoBuild[], order: string[], key: string, to: number): string[] {
  const known = sortedBuilds(repos, order).map(repoKey);
  const others = known.filter((k) => k !== key);
  const all = [...order, ...known.filter((k) => !order.includes(k))].filter((k) => k !== key);
  const before = others[to];
  const at = before === undefined ? all.indexOf(others[others.length - 1]) + 1 : all.indexOf(before);
  return [...all.slice(0, at), key, ...all.slice(at)];
}

export function buildLinks(r: RepoBuild) {
  const base = `https://github.com/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`;
  return {
    toVerify: `${base}/pulls?q=${encodeURIComponent("is:pr is:open draft:false")}`,
    specs: `${base}/issues?q=${encodeURIComponent(`is:issue is:open label:${READY_LABEL} -label:${PC_LABEL}`)}`,
    pcSpecs: `${base}/issues?q=${encodeURIComponent(`is:issue is:open label:${READY_LABEL} label:${PC_LABEL}`)}`,
    ideas: `${base}/issues?q=${encodeURIComponent(`is:issue is:open -label:${READY_LABEL}`)}`,
    deploy: r.runUrl || `${base}/actions`,
  };
}

export async function fetchBuilds(token: string, fetcher: typeof fetch = fetch.bind(globalThis)): Promise<RepoBuild[]> {
  const get = async <T>(path: string, missing?: T, accept = "application/vnd.github+json"): Promise<T> => {
    const res = await fetcher(`${API}${path}`, {
      headers: { Accept: accept, Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (missing !== undefined && (res.status === 404 || res.status === 410)) return missing;
    if (!res.ok) throw new GitHubError(res.status, res.status === 401 ? "GitHub rejected the token" : `GitHub answered ${res.status}`);
    return (await res.json()) as T;
  };

  const repos: ApiRepo[] = [];
  for (let page = 1; page <= MAX_REPO_PAGES; page++) {
    const batch = await get<ApiRepo[]>(`/user/repos?per_page=${REPOS_PER_PAGE}&page=${page}`);
    repos.push(...batch);
    if (batch.length < REPOS_PER_PAGE) break;
  }

  const pathOf = (r: ApiRepo) => `/repos/${encodeURIComponent(r.owner.login)}/${encodeURIComponent(r.name)}`;
  const config = repos.find((r) => r.name === CONFIG_REPO);
  const list = config && (await get<ProjectsFile | null>(`${pathOf(config)}/contents/${PROJECTS_FILE}`, null, "application/vnd.github.raw+json"));
  if (!list) throw new GitHubError(404, `The GitHub token can't read the project list in ${CONFIG_REPO}`);
  const listed = new Set(list.projects.map((p) => p.repo.toLowerCase()));
  const isProject = (r: ApiRepo) => !r.archived && listed.has(`${r.owner.login}/${r.name}`.toLowerCase());

  const readRepo = async (r: ApiRepo): Promise<RepoBuild> => {
    const path = pathOf(r);
    const latestRuns = async () => {
      const { workflows } = await get<ApiWorkflows>(`${path}/actions/workflows?per_page=100`, { workflows: [] });
      const query = `branch=${encodeURIComponent(r.default_branch)}&per_page=${RUNS_PER_WORKFLOW}&status=completed`;
      const active = workflows.filter((w) => w.state === "active");
      return Promise.all(active.map(async (w) => (await get<ApiRuns>(`${path}/actions/workflows/${w.id}/runs?${query}`, { workflow_runs: [] })).workflow_runs));
    };
    const [issues, runs] = await Promise.all([get<ApiIssue[]>(`${path}/issues?state=open&per_page=100`, []), latestRuns()]);
    return { owner: r.owner.login, name: r.name, ...repoDeploy(runs), ...readIssues(issues) };
  };

  return Promise.all(repos.filter(isProject).map(readRepo));
}
