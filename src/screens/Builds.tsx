import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Header } from "../components/Header";
import { CheckIcon, CrossIcon, GripIcon, LampIcon, PcIcon, PullRequestIcon, SpecIcon } from "../components/Icons";
import { buildLinks, isCaughtUp, repoKey, sortedBuilds, type RepoBuild } from "../github";
import { useStoa } from "../state";
import { daysBetween, localDate } from "../time";

export const STALE_DAYS = 2;

const OUT = { target: "_blank", rel: "noopener noreferrer" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function BuildsScreen() {
  const { githubToken, builds, buildOrder, buildsLoading, buildsError, refreshBuilds } = useStoa();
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
  const repos = builds ? sortedBuilds(builds.repos, buildOrder) : [];

  return (
    <div>
      <Header title="Builds" />
      {buildsError && (!builds || buildsError !== "Offline") && <p className="muted small">{buildsError}</p>}
      {builds && daysBetween(asOf, today) > STALE_DAYS && <p className="muted small as-of">as of {asOf}</p>}
      {!builds ? (
        buildsLoading && <p className="muted">Loading…</p>
      ) : builds.repos.length === 0 ? (
        <p className="muted">No projects in the nightly build list.</p>
      ) : (
        <BuildList repos={repos} />
      )}
    </div>
  );
}

interface Drag {
  key: string;
  from: number;
  startY: number;
  dy: number;
  pitch: number;
}

const targetOf = (d: Drag, count: number) => (d.pitch ? Math.min(count - 1, Math.max(0, d.from + Math.round(d.dy / d.pitch))) : d.from);

function shiftOf(d: Drag | null, i: number, count: number): number {
  if (!d) return 0;
  if (i === d.from) return d.dy;
  const to = targetOf(d, count);
  if (i > d.from && i <= to) return -d.pitch;
  return i < d.from && i >= to ? d.pitch : 0;
}

function BuildList({ repos }: { repos: RepoBuild[] }) {
  const { moveBuild } = useStoa();
  const [drag, setDrag] = useState<Drag | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const grip = (r: RepoBuild, i: number) => (
    <button
      type="button"
      className="grip"
      aria-label={`Move ${r.name}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const [first, second] = [...listRef.current!.children] as HTMLElement[];
        setDrag({ key: repoKey(r), from: i, startY: e.clientY, dy: 0, pitch: second.offsetTop - first.offsetTop });
      }}
      onPointerMove={(e) => {
        const y = e.clientY;
        setDrag((d) => d && { ...d, dy: y - d.startY });
      }}
      onPointerUp={() => {
        if (!drag) return;
        const to = targetOf(drag, repos.length);
        setDrag(null);
        if (to !== drag.from) void moveBuild(drag.key, to);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => {
        const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
        if (to === i || to < 0 || to >= repos.length) return;
        e.preventDefault();
        void moveBuild(repoKey(r), to);
      }}
    >
      <GripIcon />
    </button>
  );

  return (
    <ul ref={listRef} className={drag ? "build-cards sorting" : "build-cards"}>
      {repos.map((r, i) => (
        <BuildCard key={repoKey(r)} repo={r} grip={repos.length > 1 ? grip(r, i) : null} shift={shiftOf(drag, i, repos.length)} held={drag?.key === repoKey(r)} />
      ))}
    </ul>
  );
}

function BuildCard({ repo: r, grip, shift, held }: { repo: RepoBuild; grip: ReactNode; shift: number; held: boolean }) {
  const links = buildLinks(r);
  return (
    <li className={held ? "build-card held" : "build-card"} style={shift ? { transform: `translateY(${shift}px)` } : undefined}>
      {grip}
      <span className="build-name">{r.name}</span>
      {r.deploy && (
        <a {...OUT} href={links.deploy} className={`deploy ${r.deploy}`} aria-label={r.deploy === "success" ? "Deploy passed" : "Deploy failed"}>
          {r.deploy === "success" ? <CheckIcon /> : <CrossIcon />}
        </a>
      )}
      {isCaughtUp(r) ? <span className="caught-up">All caught up</span> : <BuildChips repo={r} />}
    </li>
  );
}

function BuildChips({ repo: r }: { repo: RepoBuild }) {
  const links = buildLinks(r);
  return (
    <span className="chips">
      <Chip count={r.ideas} href={links.ideas} label={plural(r.ideas, "idea", "ideas")} icon={<LampIcon />} />
      <Chip count={r.specs} href={links.specs} label={plural(r.specs, "spec ready", "specs ready")} icon={<SpecIcon />} />
      <Chip count={r.pcSpecs} href={links.pcSpecs} label={`${plural(r.pcSpecs, "spec", "specs")} for the PC`} icon={<PcIcon />} />
      <Chip count={r.toVerify} href={links.toVerify} label={`${r.toVerify} to verify`} icon={<PullRequestIcon />} strong />
    </span>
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
