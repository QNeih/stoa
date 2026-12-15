// Roll-up: take in the sheet's result checks, rewrite the `result_checks` rows of changed days and
// sync the config tabs.
import type { Config, ResultCheck, StoredCheck } from "./types";
import {
  cellsText,
  checksFromRows,
  checkOrder,
  checkToRow,
  configFromRows,
  configToRows,
  asRow,
  mergeAreas,
  mergeResults,
  type Row,
  type SheetsApi,
  type Tab,
  type Tables,
  type Values,
} from "./sheets";

export interface SyncStore {
  /** Days whose result checks changed since the last roll-up. */
  dirtyDays(): Promise<string[]>;
  markDirty(day: string): Promise<void>;
  unmarkDirty(day: string): Promise<void>;
  checksForDay(day: string): Promise<ResultCheck[]>;
  getConfig(): Promise<Config>;
  isConfigDirty(): Promise<boolean>;
  setConfig(config: Config, dirty: boolean): Promise<void>;
  /** The config as last taken from or written to the sheet; null before the first sync. */
  getConfigBase(): Promise<Config | null>;
  setConfigBase(config: Config): Promise<void>;
  hasChecks(): Promise<boolean>;
  importChecks(checks: ResultCheck[]): Promise<void>;
  allChecks(): Promise<StoredCheck[]>;
  /** Stores checks as given: one with an `id` replaces the stored check of that id, one without is added. Marks no day. */
  putChecks(checks: StoredCheck[]): Promise<void>;
}

export interface RollUpResult {
  pushedDays: string[];
  configPushed: boolean;
  errors: string[];
}

const message = (e: unknown) => String(e instanceof Error ? e.message : e);
const same = (tab: Tab, a: Values[], b: Values[]) =>
  JSON.stringify(a.map((r) => cellsText(tab, r))) === JSON.stringify(b.map((r) => cellsText(tab, r)));
const isEmpty = (c: Config) => !c.goals.length && !c.subGoals.length;

const sameCheck = (a: ResultCheck, b: ResultCheck) =>
  a.result === b.result &&
  a.day === b.day &&
  a.checked_at === b.checked_at &&
  a.note === b.note &&
  a.removed_at === b.removed_at;

/**
 * Takes the sheet's result checks into the phone by row id, before any rewrite of `result_checks`, so
 * rows written elsewhere (the daily Jobs task, the check-in, by hand) are never dropped: checks the
 * phone has not seen are added; a check it has is updated to the sheet's row, unless its day waits to
 * be written, where the phone's copy wins.
 */
export async function pullChecks(store: SyncStore, rows: Row[]): Promise<number> {
  const dirty = new Set(await store.dirtyDays());
  const mine = new Map((await store.allChecks()).map((c) => [c.uid, c]));
  const put: StoredCheck[] = [];
  const seen = new Set<string>();
  for (const c of checksFromRows(rows)) {
    if (seen.has(c.uid)) continue;
    seen.add(c.uid);
    const m = mine.get(c.uid);
    if (!m) put.push(c);
    else if (!dirty.has(m.day) && !dirty.has(c.day) && !sameCheck(m, c)) put.push({ ...c, id: m.id });
  }
  if (put.length) await store.putChecks(put);
  return put.length;
}

/**
 * Replaces the rows of the dirty days in `result_checks` with the phone's copy, writing only when they
 * changed. A rewritten row keeps the cells of columns the app does not know from the sheet's row of
 * the same id. Returns the days whose rows changed.
 */
async function pushDays(store: SyncStore, api: SheetsApi, sheetId: string, remote: Tables["result_checks"]): Promise<string[]> {
  const days = await store.dirtyDays();
  if (!days.length) return [];
  for (const day of days) await store.unmarkDirty(day);
  try {
    const kept: Values[] = [];
    const before = new Map<string, Values[]>();
    const byId = new Map<string, Row>();
    for (const row of remote) {
      const day = row.day?.trim();
      if (row.id?.trim()) byId.set(row.id.trim(), row);
      if (days.includes(day)) before.set(day, [...(before.get(day) ?? []), row]);
      else kept.push(row);
    }
    const fresh: Values[] = [];
    const changed: string[] = [];
    for (const day of days) {
      const rows = (await store.checksForDay(day)).map(checkToRow).map((r) => ({ ...byId.get(String(r.id)), ...r })).sort(checkOrder);
      if (!same("result_checks", rows, (before.get(day) ?? []).sort(checkOrder))) changed.push(day);
      fresh.push(...rows);
    }
    if (changed.length) await api.write(sheetId, { result_checks: [...kept, ...fresh].sort(checkOrder) });
    return changed;
  } catch (e) {
    for (const day of days) await store.markDirty(day);
    throw e;
  }
}

/**
 * Pushes the phone's own config edits, else takes the sheet's. An empty sheet never empties the phone
 * and takes the phone's areas and goals. Otherwise the phone writes only routine rows of `results`,
 * an area's colour and archiving and a goal's archiving, merged by id onto the sheet's current rows;
 * the phone then takes the merged sheet.
 */
async function syncConfig(store: SyncStore, api: SheetsApi, sheetId: string, remote: Pick<Tables, "goals" | "sub_goals" | "results" | "milestones" | "steps" | "step_items">): Promise<boolean> {
  const local = await store.getConfig();
  const remoteConfig = configFromRows(remote);
  if (!(await store.isConfigDirty()) && !(isEmpty(remoteConfig) && !isEmpty(local))) {
    await store.setConfig(remoteConfig, false);
    await store.setConfigBase(remoteConfig);
    return false;
  }
  const base = await store.getConfigBase();
  await store.setConfig(local, false);
  try {
    const merged = mergeResults(remote.results, local.results, base?.results ?? null);
    const areas = mergeAreas(remote, local, base);
    const seeded = isEmpty(remoteConfig) ? configToRows(local, remote) : null;
    const rows = { goals: seeded?.goals ?? areas.goals, sub_goals: seeded?.sub_goals ?? areas.sub_goals, results: merged.rows };
    const changed = (["goals", "sub_goals", "results"] as const).filter((t) => !same(t, rows[t], remote[t]));
    if (changed.length) await api.write(sheetId, Object.fromEntries(changed.map((t) => [t, rows[t]])));
    const taken = configFromRows({ ...remote, goals: rows.goals.map(asRow), sub_goals: rows.sub_goals.map(asRow), results: rows.results.map(asRow) });
    await store.setConfigBase(taken);
    if (!(await store.isConfigDirty())) await store.setConfig(taken, false);
    return changed.length > 0;
  } catch (e) {
    await store.setConfig(local, true);
    throw e;
  }
}

export async function rollUp(store: SyncStore, api: SheetsApi, sheetId: string): Promise<RollUpResult> {
  const result: RollUpResult = { pushedDays: [], configPushed: false, errors: [] };
  const remote = await api.read(sheetId, ["result_checks", "goals", "sub_goals", "results", "milestones", "steps", "step_items"]);

  try {
    await pullChecks(store, remote.result_checks);
    result.pushedDays = await pushDays(store, api, sheetId, remote.result_checks);
  } catch (e) {
    result.errors.push(message(e));
  }

  try {
    result.configPushed = await syncConfig(store, api, sheetId, remote);
  } catch (e) {
    result.errors.push(message(e));
  }
  return result;
}

/** Fills a phone without result checks from the sheet's `result_checks` (new install or cleared storage). Returns how many it imported. */
export async function restore(store: SyncStore, api: SheetsApi, sheetId: string): Promise<number> {
  if (await store.hasChecks()) return 0;
  const checks = checksFromRows((await api.read(sheetId, ["result_checks"])).result_checks);
  if (checks.length) await store.importChecks(checks);
  return checks.length;
}
