import { useEffect, useState } from "react";

/** The screen named by the URL hash: `#/log/edit/3` is tab "log", sub "edit", id 3. */
export interface Route {
  tab: string;
  sub?: string;
  id?: number;
  /** The path after the tab, as written: `#/goals/career/job` has parts ["career", "job"]. */
  parts: string[];
}

function parseRoute(): Route {
  const [tab = "tracker", ...parts] = location.hash.replace(/^#\/?/, "").split("/");
  const [sub, id] = parts;
  return { tab: tab || "tracker", sub, id: id ? Number(id) : undefined, parts };
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const onChange = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
