import { useEffect, useState } from "react";

/** The screen named by the URL hash: `#/goals/job` is tab "goals" with parts ["job"]. */
export interface Route {
  tab: "goals" | "routines" | "builds" | "settings";
  /** The path after the tab, percent-decoded. */
  parts: string[];
}

const TABS = ["goals", "routines", "builds", "settings"] as const;

const decodePart = (p: string) => {
  try {
    return decodeURIComponent(p);
  } catch {
    return p;
  }
};

/** Any hash that names no current tab (the empty one and retired routes such as `#/today`, `#/log` or `#/results`) opens Goals. */
export function parseRoute(hash: string): Route {
  const [tab = "", ...parts] = hash.replace(/^#\/?/, "").split("/");
  const known = TABS.find((t) => t === tab);
  return known ? { tab: known, parts: parts.filter(Boolean).map(decodePart) } : { tab: "goals", parts: [] };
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
