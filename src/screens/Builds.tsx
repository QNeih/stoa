import { useEffect, useEffectEvent } from "react";
import { Header } from "../components/Header";
import { CheckIcon, CrossIcon } from "../components/Icons";
import { buildLinks, quietBuilds, shownBuilds, type RepoBuild } from "../github";
import { useStoa } from "../state";
import { daysBetween, localDate } from "../time";

export const STALE_DAYS = 2;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function BuildsScreen() {
  const { githubToken, builds, buildsLoading, buildsError, refreshBuilds } = useStoa();
  const refresh = useEffectEvent(() => void refreshBuilds());

  useEffect(() => {
    refresh();
  }, [githubToken]);

  if (!githubToken) {
    return (
      <div>
        <Header title="Builds" />
        <p>
          <a href="#/settings">Add a GitHub token in Settings</a>
        </p>
      </div>
    );
  }

  const today = localDate(new Date());
  const asOf = builds ? localDate(new Date(builds.at)) : "";
  const repos = builds ? shownBuilds(builds.repos) : [];
  const quiet = builds ? quietBuilds(builds.repos) : [];

  return (
    <div>
      <Header title="Builds" />
      {buildsError && (!builds || buildsError !== "Offline") && <p className="muted small">{buildsError}</p>}
      {builds && daysBetween(asOf, today) > STALE_DAYS && <p className="muted small as-of">as of {asOf}</p>}
      {!builds ? (
        buildsLoading && <p className="muted">Loading…</p>
      ) : builds.repos.length === 0 ? (
        <p className="muted">Your token sees no repos.</p>
      ) : (
        <>
          <ul className="build-cards">
            {repos.map((r) => (
              <BuildCard key={`${r.owner}/${r.name}`} repo={r} />
            ))}
          </ul>
          {quiet.length > 0 && <p className="muted small quiet-builds">Nothing waiting: {quiet.join(", ")}</p>}
        </>
      )}
    </div>
  );
}

function BuildCard({ repo: r }: { repo: RepoBuild }) {
  const links = buildLinks(r);
  const out = { target: "_blank", rel: "noopener noreferrer" };
  return (
    <li className="build-card">
      <span className="build-name">{r.name}</span>
      {r.deploy && (
        <a {...out} href={links.deploy} className={`deploy ${r.deploy}`} aria-label={r.deploy === "success" ? "Deploy passed" : "Deploy failed"}>
          {r.deploy === "success" ? <CheckIcon /> : <CrossIcon />}
        </a>
      )}
      <span className="chips">
        {r.toVerify > 0 && (
          <a {...out} href={links.toVerify} className="chip strong">
            {r.toVerify} to verify
          </a>
        )}
        {r.specs > 0 && (
          <a {...out} href={links.specs} className="chip">
            {plural(r.specs, "spec ready", "specs ready")}
          </a>
        )}
        {r.ideas > 0 && (
          <a {...out} href={links.ideas} className="chip">
            {plural(r.ideas, "idea", "ideas")}
          </a>
        )}
      </span>
    </li>
  );
}
