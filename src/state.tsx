// App state and every action that changes it. Screens read and call these through useStoa().
import { createContext, useContext, useEffect, useEffectEvent, useReducer, useRef, useState, type ReactNode } from "react";
import type { Account, Store, SyncStatus } from "./db";
import type { PaletteKey } from "./palette";
import { AuthError, forgetToken, getAccessToken, loadGis, renewOnTap } from "./googleAuth";
import { fetchBuilds, movedOrder, type BuildsSnapshot } from "./github";
import { ApiError, SheetsApi, newUid } from "./sheets";
import { standingChecksOn } from "./results";
import { restore, rollUp } from "./sync";
import { isoLocal, localDate, msUntilTomorrow } from "./time";
import type { Config, StoredCheck } from "./types";

const TOAST_MS = 4000;

/** Everything the screens show, as last read from the phone's store. */
export interface StoaData {
  config: Config;
  checks: StoredCheck[];
  /** The Google account to sync with; null when signed out. */
  account: Account | null;
  syncStatus: SyncStatus | null;
  /** Days of checks and config waiting to be written to the sheet. */
  pending: number;
  githubToken: string;
  builds: BuildsSnapshot | null;
  buildOrder: string[];
}

export interface ToastMessage {
  text: string;
  undo?: () => void;
}

export async function loadData(store: Store): Promise<StoaData> {
  const [config, checks, account, syncStatus, dirtyDays, configDirty, githubToken, builds, buildOrder] = await Promise.all([
    store.getConfig(),
    store.allChecks(),
    store.getAccount(),
    store.getSyncStatus(),
    store.dirtyDays(),
    store.isConfigDirty(),
    store.getGithubToken(),
    store.getBuilds(),
    store.getBuildOrder(),
  ]);
  return { config, checks, account, syncStatus, pending: dirtyDays.length + (configDirty ? 1 : 0), githubToken, builds, buildOrder };
}

/** What the routine form edits: name, days between checks and the area (a `goals` id). */
export interface RoutineEdit {
  name: string;
  every_days: number;
  goal: string;
}

const routineEdit = (r: RoutineEdit): RoutineEdit => ({ name: r.name.trim(), every_days: Math.max(1, Math.floor(r.every_days) || 1), goal: r.goal });

export function useStoaState(store: Store, initial: StoaData) {
  const [data, setData] = useState(initial);
  // Async actions read the latest data from here, since their closure may predate a reload.
  const dataRef = useRef(initial);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  /** Signed in, but the token expired and could not be renewed without the user. */
  const [signInNeeded, setSignInNeeded] = useState(false);
  /** The spreadsheet id once found this session. */
  const sheetIdRef = useRef<string | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [buildsLoading, setBuildsLoading] = useState(false);
  const [buildsError, setBuildsError] = useState("");
  const buildsRef = useRef(false);

  async function reload(): Promise<void> {
    const next = await loadData(store);
    dataRef.current = next;
    setData(next);
  }

  function showToast(text: string, undo?: () => void): void {
    setToast({ text, undo });
  }

  /** The Sheets API with a token that renews itself without the user, failing with AuthError. */
  function sheetsApi(email: string): SheetsApi {
    return new SheetsApi(() => getAccessToken({ interactive: false, hint: email }));
  }

  async function openSheet(api: SheetsApi): Promise<string> {
    sheetIdRef.current ??= await api.open();
    return sheetIdRef.current;
  }

  /** Roll-up to the sheet; quiet no-op when signed out. */
  async function sync(): Promise<void> {
    const account = dataRef.current.account;
    if (!account || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    let status: SyncStatus;
    try {
      const api = sheetsApi(account.email);
      const r = await rollUp(store, api, await openSheet(api));
      status = r.errors.length
        ? { at: new Date().toISOString(), ok: false, message: r.errors[0] }
        : { at: new Date().toISOString(), ok: true, message: r.pushedDays.length ? `Wrote ${r.pushedDays.join(", ")}` : "Up to date" };
      setSignInNeeded(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof AuthError) {
        forgetToken();
        setSignInNeeded(true);
      } else if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
        // The sheet was deleted or is no longer shared with Stoa; find or create it again next time.
        sheetIdRef.current = null;
      }
      status = {
        at: new Date().toISOString(),
        ok: false,
        message: e instanceof AuthError ? "Sign in again" : /fetch/i.test(msg) ? "Offline, will retry" : msg,
      };
    }
    await store.setSyncStatus(status);
    syncingRef.current = false;
    setSyncing(false);
    await reload();
  }

  /**
   * Renews the Google token from inside a tap, so the browser lets the renewal popup open.
   * Call it first in a tap handler, before any await. It never waits and never fails the action.
   */
  function renewForTap(): void {
    renewOnTap(dataRef.current.account?.email);
  }

  /** The Sync now button: renews the token in the tap, then syncs. */
  function syncNow(): Promise<void> {
    renewForTap();
    return sync();
  }

  // --- results ---

  /** Records a check of a routine on `day`, stamped with the time of the tap. Each call adds its own check. */
  async function checkResult(resultId: string, day: string): Promise<void> {
    renewForTap();
    if (!dataRef.current.config.results.some((r) => r.id === resultId)) return;
    await store.addCheck({ result: resultId, day, checked_at: isoLocal(new Date()), note: "", removed_at: "" });
    await reload();
    void sync();
  }

  /** Undoes every standing check of a routine on `day`: the checks stay, with the time they were undone. */
  async function uncheckResult(resultId: string, day: string): Promise<void> {
    renewForTap();
    const undoneAt = isoLocal(new Date());
    for (const check of standingChecksOn(dataRef.current.checks, resultId, day)) {
      if (check.id !== undefined) await store.removeCheck(check.id, undoneAt);
    }
    await reload();
    void sync();
  }

  // --- config ---

  async function editConfig(change: (c: Config) => Config): Promise<void> {
    renewForTap();
    await store.setConfig(change(dataRef.current.config), true);
    await reload();
    void sync();
  }

  const setSubGoalArchived = (id: string, archived: boolean) =>
    editConfig((c) => ({ ...c, subGoals: c.subGoals.map((x) => (x.id === id ? { ...x, archived } : x)) }));
  const setGoalColor = (id: string, color: PaletteKey) =>
    editConfig((c) => ({ ...c, goals: c.goals.map((g) => (g.id === id ? { ...g, color } : g)) }));
  const addRoutine = (r: RoutineEdit) =>
    editConfig((c) => ({
      ...c,
      results: [...c.results, { id: `routine-${newUid()}`, subGoal: "", type: "routine", archived: false, target: null, due: "", ...routineEdit(r) }],
    }));
  const updateRoutine = (id: string, r: RoutineEdit) =>
    editConfig((c) => ({ ...c, results: c.results.map((x) => (x.id === id ? { ...x, ...routineEdit(r) } : x)) }));
  const setRoutineArchived = (id: string, archived: boolean) =>
    editConfig((c) => ({ ...c, results: c.results.map((x) => (x.id === id ? { ...x, archived } : x)) }));
  const setGoalArchived = (id: string, archived: boolean) =>
    editConfig((c) => ({ ...c, goals: c.goals.map((g) => (g.id === id ? { ...g, archived } : g)) }));

  // --- settings ---

  /**
   * Opens Google's popup (call it straight from a tap, or the browser blocks the popup), then finds or
   * creates the sheet. An empty phone restores from it; otherwise every day on the phone is written to it.
   */
  async function signIn(): Promise<void> {
    const hint = dataRef.current.account?.email;
    try {
      await getAccessToken({ interactive: true, hint });
      sheetIdRef.current = null;
      const api = new SheetsApi(() => getAccessToken({ interactive: false }));
      const email = await api.email();
      const sheetId = await openSheet(api);
      await store.setAccount({ email });
      setSignInNeeded(false);
      // A phone without goals takes the sheet's config instead of overwriting it.
      const { config } = dataRef.current;
      if (!config.goals.length) await store.setConfig(config, false);
      const restored = await restore(store, api, sheetId);
      if (restored) showToast(`Restored ${restored} result checks from the sheet`);
      else await store.markAllDirty();
    } catch (e) {
      alert(`Could not sign in: ${e instanceof Error ? e.message : e}`);
      return;
    } finally {
      await reload();
    }
    await sync();
  }

  /** Forgets the account and token; everything checked stays on the phone. */
  async function signOut(): Promise<void> {
    forgetToken();
    sheetIdRef.current = null;
    setSignInNeeded(false);
    await store.setAccount(null);
    await reload();
  }

  async function setGithubToken(token: string): Promise<void> {
    await store.setGithubToken(token.trim());
    await store.setBuilds(null);
    setBuildsError("");
    await reload();
  }

  async function moveBuild(key: string, to: number): Promise<void> {
    const { builds, buildOrder } = dataRef.current;
    if (!builds) return;
    const next = { ...dataRef.current, buildOrder: movedOrder(builds.repos, buildOrder, key, to) };
    dataRef.current = next;
    setData(next);
    await store.setBuildOrder(next.buildOrder);
  }

  async function refreshBuilds(): Promise<void> {
    const token = dataRef.current.githubToken;
    if (!token || buildsRef.current) return;
    buildsRef.current = true;
    setBuildsLoading(true);
    try {
      const repos = await fetchBuilds(token);
      if (dataRef.current.githubToken === token) {
        await store.setBuilds({ at: new Date().toISOString(), repos });
        setBuildsError("");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBuildsError(/fetch/i.test(msg) ? "Offline" : msg);
    } finally {
      buildsRef.current = false;
      setBuildsLoading(false);
    }
    await reload();
  }

  /** Downloads everything on this phone as one JSON file. */
  function exportAll(): void {
    const d = dataRef.current;
    const json = JSON.stringify(
      {
        exported_at: isoLocal(new Date()),
        config: d.config,
        result_checks: d.checks.map(({ id: _, ...c }) => c),
      },
      null,
      2,
    );
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `stoa-export-${localDate(new Date())}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const syncOnOpen = useEffectEvent(() => void sync());

  useEffect(() => {
    syncOnOpen();
    // Loaded ahead so a tap can open the renewal popup without waiting for the script.
    loadGis().catch(() => undefined);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const refreshAtMidnight = () => {
      timeout = setTimeout(() => {
        refresh();
        refreshAtMidnight();
      }, msUntilTomorrow(new Date()));
    };
    refreshAtMidnight();
    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timeout);
  }, [toast]);

  return {
    ...data,
    syncing,
    signInNeeded,
    toast,
    dismissToast: () => setToast(null),
    sync: syncNow,
    checkResult,
    uncheckResult,
    setSubGoalArchived,
    setGoalColor,
    setGoalArchived,
    addRoutine,
    updateRoutine,
    setRoutineArchived,
    signIn,
    signOut,
    exportAll,
    buildsLoading,
    buildsError,
    setGithubToken,
    refreshBuilds,
    moveBuild,
  };
}

export type Stoa = ReturnType<typeof useStoaState>;

const StoaContext = createContext<Stoa | null>(null);

export function StoaProvider({ store, initial, children }: { store: Store; initial: StoaData; children: ReactNode }) {
  return <StoaContext value={useStoaState(store, initial)}>{children}</StoaContext>;
}

export function useStoa(): Stoa {
  const stoa = useContext(StoaContext);
  if (!stoa) throw new Error("useStoa needs a StoaProvider");
  return stoa;
}
