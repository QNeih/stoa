/** The bottom tabs. Settings is not a tab; the gear in the Header opens it. */
const TABS = [
  ["goals", "Goals"],
  ["results", "Results"],
  ["tracker", "Tracker"],
  ["log", "Log"],
] as const;

export function Nav({ active: tab }: { active: string }) {
  // Old links: #/time opens Goals, #/today the Tracker.
  const active = tab === "time" ? "goals" : tab === "today" ? "tracker" : tab;
  return (
    <nav className="tabs">
      {TABS.map(([id, label]) => (
        <a key={id} href={`#/${id}`} className={id === active ? "active" : ""} aria-current={id === active ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
