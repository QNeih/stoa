import type { ReactNode } from "react";
import { CheckboxIcon, ClipboardIcon, RepeatIcon, StopwatchIcon, TrendIcon } from "./Icons";

/** The bottom tabs, each an icon over its name. Settings is not a tab; the gear in the Header opens it. */
const TABS: [id: string, label: string, icon: () => ReactNode][] = [
  ["goals", "Goals", TrendIcon],
  ["routines", "Routines", RepeatIcon],
  ["results", "Results", CheckboxIcon],
  ["tracker", "Tracker", StopwatchIcon],
  ["log", "Log", ClipboardIcon],
];

export function Nav({ active: tab }: { active: string }) {
  // Old links: #/time opens Goals, #/today the Tracker.
  const active = tab === "time" ? "goals" : tab === "today" ? "tracker" : tab;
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
