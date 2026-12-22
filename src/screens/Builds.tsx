import { useEffect, useEffectEvent, type ReactNode } from "react";
import { Header } from "../components/Header";
import { CheckIcon, CrossIcon, LampIcon, PullRequestIcon, SpecIcon } from "../components/Icons";
import { buildLinks, quietBuilds, shownBuilds, type RepoBuild } from "../github";
import { useStoa } from "../state";
import { daysBetween, localDate } from "../time";

export const STALE_DAYS = 2;

const OUT = { target: "_blank", rel: "noopener noreferrer" };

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
        <p className="muted">No repos in the build flow.</p>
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
  return (
    <li className="build-card">
      <span className="build-name">{r.name}</span>
      {r.deploy && (
        <a {...OUT} href={links.deploy} className={`deploy ${r.deploy}`} aria-label={r.deploy === "success" ? "Deploy passed" : "Deploy failed"}>
          {r.deploy === "success" ? <CheckIcon /> : <CrossIcon />}
        </a>
      )}
      <span className="chips">
        <Chip count={r.ideas} href={links.ideas} label={plural(r.ideas, "idea", "ideas")} icon={<LampIcon />} />
        <Chip count={r.specs} href={links.specs} label={plural(r.specs, "spec ready", "specs ready")} icon={<SpecIcon />} />
        <Chip count={r.toVerify} href={links.toVerify} label={`${r.toVerify} to verify`} icon={<PullRequestIcon />} strong />
      </span>
    </li>
  );
}

function Chip({ count, href, label, icon, strong }: { count: number; href: string; label: string; icon: ReactNode; strong?: boolean }) {
  if (!count) return <span aria-hidden="true" />;
  return (
    <a {...OUT} href={href} className={strong ? "chip strong" : "chip"} aria-label={label} title={label}>
      {icon}
      {count}
    </a>
  );
}
