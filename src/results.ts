// Results: the standing checks of a routine or key result and when a routine is due. Everything here is derived on read.
import { daysBetween } from "./time";
import type { Result, ResultCheck } from "./types";

/** The standing checks of a routine or key result (not undone), in the order given. */
export function standingChecks<C extends ResultCheck>(checks: C[], result: string): C[] {
  return checks.filter((c) => c.result === result && !c.removed_at);
}

/** The standing checks of a routine on `day`: what ticks its box that day, and what an uncheck undoes. */
export function standingChecksOn<C extends ResultCheck>(checks: C[], result: string, day: string): C[] {
  return standingChecks(checks, result).filter((c) => c.day === day);
}

/**
 * Whether a routine is due on `day`: it has no standing check up to that day, or its latest one is at least
 * `every_days` days old. The interval counts from the last check, so a late tick moves the next due day;
 * checks after `day` do not count.
 */
export function routineDue(result: Result, checks: ResultCheck[], day: string): boolean {
  const last = standingChecks(checks, result.id).filter((c) => c.day <= day).reduce<string | null>((d, c) => (!d || c.day > d ? c.day : d), null);
  return !last || daysBetween(last, day) >= result.every_days;
}
