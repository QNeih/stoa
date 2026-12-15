import type { ReactNode } from "react";
import { RepeatIcon, TrendIcon } from "./Icons";

/** The bottom tabs, each an icon over its name. Settings is not a tab; the gear in the Header opens it. */
const TABS: [id: string, label: string, icon: () => ReactNode][] = [
  ["goals", "Goals", TrendIcon],
  ["routines", "Routines", RepeatIcon],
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
