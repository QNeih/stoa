import { useEffect, useState } from "react";

/** The screen named by the URL hash: `#/goals/career/job` is tab "goals" with parts ["career", "job"]. */
export interface Route {
  tab: "goals" | "routines" | "settings";
  /** The path after the tab, as written. */
  parts: string[];
}

const TABS = ["goals", "routines", "settings"] as const;

/** Any hash that names no current tab (the empty one and retired routes such as `#/today`, `#/log` or `#/results`) opens Goals. */
export function parseRoute(hash: string): Route {
  const [tab = "", ...parts] = hash.replace(/^#\/?/, "").split("/");
  const known = TABS.find((t) => t === tab);
  return known ? { tab: known, parts: parts.filter(Boolean) } : { tab: "goals", parts: [] };
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
