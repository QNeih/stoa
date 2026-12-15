// Display helpers shared by the screens.
import type { CSSProperties } from "react";
import { PALETTE, goalColor } from "./palette";
import type { Config, Goal } from "./types";

/** Areas that are not archived, in rank order. */
export const activeGoals = (c: Config): Goal[] => c.goals.filter((g) => !g.archived).sort((a, b) => a.rank - b.rank);

/** Inline style that sets the area's colour as `--goal` for the CSS of a card or dot. */
export const goalStyle = (goal: Pick<Goal, "id" | "color">) => ({ "--goal": PALETTE[goalColor(goal)] }) as CSSProperties;

/** The hash of an area (`#/goals/<area id>`) or of one of its goals, ids percent-encoded. */
export const goalHref = (area: string, goal?: string) => `#/goals/${encodeURIComponent(area)}${goal ? `/${encodeURIComponent(goal)}` : ""}`;
