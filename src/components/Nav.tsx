import type { ReactNode } from "react";
import { BuildsIcon, RepeatIcon, TrendIcon } from "./Icons";

const TABS: [id: string, label: string, icon: () => ReactNode][] = [
  ["goals", "Goals", TrendIcon],
  ["routines", "Routines", RepeatIcon],
  ["builds", "Builds", BuildsIcon],
];

export function Nav({ active }: { active: string }) {
  return (
    <nav className="tabs">
      {TABS.map(([id, label, TabIcon]) => (
        <a key={id} href={`#/${id}`} className={id === active ? "active" : ""} aria-current={id === active ? "page" : undefined}>
          <TabIcon />
          {label}
        </a>
      ))}
    </nav>
  );
}
