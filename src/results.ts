// Results: the standing checks of a routine or key result and when a routine is due. Everything here is derived on read.
import { daysBetween } from "./time";
import type { Result, ResultCheck } from "./types";

/** The standing checks of a routine or key result (not undone), in the order given. */
export function standingChecks<C extends ResultCheck>(checks: C[], result: string): C[] {
  return checks.filter((c) => c.result === result && !c.removed_at);
}

/** The standing check with row id `uid`, if any (the one an uncheck removes). */
export function standingCheckByUid<C extends ResultCheck>(checks: C[], uid: string): C | null {
  return checks.find((c) => c.uid === uid && !c.removed_at) ?? null;
}

/**
 * Whether a routine is due on `today`: it has no standing check yet, or its latest one is at least
 * `every_days` days old. The interval counts from the last check, so a late tick moves the next due day.
 */
export function routineDue(result: Result, checks: ResultCheck[], today: string): boolean {
  const last = standingChecks(checks, result.id).reduce<string | null>((d, c) => (!d || c.day > d ? c.day : d), null);
  return !last || daysBetween(last, today) >= result.every_days;
}
