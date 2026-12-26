import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Header } from "../components/Header";
import { CheckIcon, CrossIcon, GripIcon, LampIcon, PcIcon, PullRequestIcon, SpecIcon } from "../components/Icons";
import { buildLinks, isCaughtUp, repoKey, sortedBuilds, type BuildType, type RepoBuild } from "../github";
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

interface OpenList {
  key: string;
  type: BuildType;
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
  const [open, setOpen] = useState<OpenList | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  if (open && !repos.some((r) => repoKey(r) === open.key && r[open.type] > 0)) setOpen(null);

  const toggle = (key: string, type: BuildType) => setOpen(open?.key === key && open.type === type ? null : { key, type });

  const closeListUnder = (held: HTMLElement) => {
    const before = held.getBoundingClientRect().top;
    flushSync(() => setOpen(null));
    const moved = held.getBoundingClientRect().top - before;
    if (moved) window.scrollBy(0, moved);
  };

  const grip = (r: RepoBuild, i: number) => (
    <button
      type="button"
      className="grip"
      aria-label={`Move ${r.name}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        closeListUnder(e.currentTarget);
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
        setOpen(null);
        void moveBuild(repoKey(r), to);
      }}
    >
      <GripIcon />
    </button>
  );

  return (
    <ul ref={listRef} className={drag ? "build-cards sorting" : "build-cards"}>
      {repos.map((r, i) => (
        <BuildCard
          key={repoKey(r)}
          repo={r}
          grip={repos.length > 1 ? grip(r, i) : null}
          shift={shiftOf(drag, i, repos.length)}
          held={drag?.key === repoKey(r)}
          openType={open?.key === repoKey(r) ? open.type : null}
          onToggle={(type) => toggle(repoKey(r), type)}
        />
      ))}
    </ul>
  );
}

interface CardProps {
  repo: RepoBuild;
  grip: ReactNode;
  shift: number;
  held: boolean;
  openType: BuildType | null;
  onToggle: (type: BuildType) => void;
}

function chipsOf(r: RepoBuild): { type: BuildType; label: string; icon: ReactNode; strong?: boolean }[] {
  return [
    { type: "ideas", label: plural(r.ideas, "idea", "ideas"), icon: <LampIcon /> },
    { type: "specs", label: plural(r.specs, "spec ready", "specs ready"), icon: <SpecIcon /> },
    { type: "pcSpecs", label: `${plural(r.pcSpecs, "spec", "specs")} for the PC`, icon: <PcIcon /> },
    { type: "toVerify", label: `${r.toVerify} to verify`, icon: <PullRequestIcon />, strong: true },
  ];
}

function BuildCard({ repo: r, grip, shift, held, openType, onToggle }: CardProps) {
  const links = buildLinks(r);
  const chips = chipsOf(r);
  const open = chips.find((c) => c.type === openType);
  return (
    <li className={held ? "build-card held" : "build-card"} style={shift ? { transform: `translateY(${shift}px)` } : undefined}>
      {grip}
      <span className="build-name">{r.name}</span>
      {r.deploy && (
        <a {...OUT} href={links.deploy} className={`deploy ${r.deploy}`} aria-label={r.deploy === "success" ? "Deploy passed" : "Deploy failed"}>
          {r.deploy === "success" ? <CheckIcon /> : <CrossIcon />}
        </a>
      )}
      {isCaughtUp(r) ? (
        <span className="caught-up">All caught up</span>
      ) : (
        <span className="chips">
          {chips.map(({ type, label, icon, strong }) => (
            <Chip key={type} count={r[type]} label={label} icon={icon} strong={strong} expanded={type === openType} onClick={() => onToggle(type)} />
          ))}
        </span>
      )}
      {open && <ItemList repo={r} type={open.type} icon={open.icon} />}
    </li>
  );
}

interface ChipProps {
  count: number;
  label: string;
  icon: ReactNode;
  strong?: boolean;
  expanded: boolean;
  onClick: () => void;
}

function Chip({ count, label, icon, strong, expanded, onClick }: ChipProps) {
  if (!count) return <span aria-hidden="true" />;
  return (
    <button type="button" className={strong ? "chip strong" : "chip"} aria-label={label} title={label} aria-expanded={expanded} onClick={onClick}>
      {icon}
      {count}
    </button>
  );
}

function ItemList({ repo: r, type, icon }: { repo: RepoBuild; type: BuildType; icon: ReactNode }) {
  const items = r.items?.[type] ?? [];
  return (
    <ul className="build-items">
      {items.map((item) => (
        <li key={item.url}>
          <a {...OUT} href={item.url}>
            {icon}
            <span>{item.title}</span>
          </a>
        </li>
      ))}
      {items.length < r[type] && (
        <li>
          <a {...OUT} href={buildLinks(r)[type]}>
            <span>All {r[type]} on GitHub</span>
          </a>
        </li>
      )}
    </ul>
  );
}
