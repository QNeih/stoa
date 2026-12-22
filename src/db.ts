// Phone storage in IndexedDB: result checks, and a key-value store for config, the signed-in
// account and the days not yet rolled up. The Google access token is never stored here.
import type { BuildsSnapshot } from "./github";
import type { Config, ResultCheck, StoredCheck } from "./types";
import { isPaletteKey } from "./palette";
import type { SyncStore } from "./sync";
import { newUid } from "./sheets";

const DB_NAME = "stoa";
const DB_VERSION = 5;
const RETIRED_STORE = "entries";
const RETIRED_KEYS = ["timer", "plan", "planDirty"];
const CHECKS = "checks";
const KV = "kv";

/** The Google account the phone syncs with; the token stays in memory (googleAuth.ts). */
export interface Account {
  email: string;
}

export interface SyncStatus {
  at: string;
  ok: boolean;
  message: string;
}

/** A config as stored by any app version, with fields older versions lacked filled in. */
function normalizeConfig(c: Partial<Config> | undefined): Config {
  return {
    goals: (c?.goals ?? []).map((g) => ({ ...g, color: g.color && isPaletteKey(g.color) ? g.color : "" })),
    subGoals: (c?.subGoals ?? []).map((h) => ({ ...h, created: h.created ?? "", rank: h.rank ?? 0, status: h.status ?? "active" })),
    results: (c?.results ?? []).map((r) => ({ ...r, goal: r.goal ?? "", target: r.target ?? null, due: r.due ?? "" })),
    milestones: c?.milestones ?? [],
    steps: c?.steps ?? [],
    stepItems: c?.stepItems ?? [],
  };
}

/** Renames `habit` to `subGoal` on a value stored before version 4, when sub-goals were habits. */
function renamed<T extends object>(v: T): T {
  if (!v || !("habit" in v)) return v;
  const { habit, ...rest } = v as T & { habit: string };
  return { ...rest, subGoal: habit } as T;
}

/** The config stored before version 4, with `habits` as `subGoals` and every `habit` field as `subGoal`. */
function migrateConfig(v: any): unknown {
  if (!v) return v;
  const { habits, ...rest } = v;
  return { ...rest, subGoals: rest.subGoals ?? habits ?? [], results: (v.results ?? []).map(renamed) };
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export class Store implements SyncStore {
  private constructor(private db: IDBDatabase) {}

  static async open(): Promise<Store> {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = (event) => {
      const db = open.result;
      const tx = open.transaction!;
      if (event.oldVersion < 1) db.createObjectStore(KV);
      // Version 2 syncs to a Google Sheet, so the GitHub token goes.
      if (event.oldVersion >= 1 && event.oldVersion < 2) tx.objectStore(KV).delete("settings");
      if (event.oldVersion < 3) db.createObjectStore(CHECKS, { keyPath: "id", autoIncrement: true }).createIndex("day", "day");
      // Sub-goals were habits until version 4: the stored config gets the new names.
      if (event.oldVersion >= 1 && event.oldVersion < 4) {
        const kv = tx.objectStore(KV);
        const get = kv.get("config");
        get.onsuccess = () => {
          if (get.result !== undefined) kv.put(migrateConfig(get.result), "config");
        };
      }
      if (event.oldVersion >= 1 && event.oldVersion < 5) {
        db.deleteObjectStore(RETIRED_STORE);
        for (const key of RETIRED_KEYS) tx.objectStore(KV).delete(key);
      }
    };
    const store = new Store(await req(open));
    // Ask the browser not to evict data under storage pressure.
    navigator.storage?.persist?.().catch(() => undefined);
    return store;
  }

  // --- key-value ---

  private async kvGet<T>(key: string, fallback: T): Promise<T> {
    const v = await req(this.db.transaction(KV).objectStore(KV).get(key));
    return v === undefined ? fallback : (v as T);
  }

  private async kvSet(key: string, value: unknown): Promise<void> {
    const tx = this.db.transaction(KV, "readwrite");
    if (value === undefined || value === null) tx.objectStore(KV).delete(key);
    else tx.objectStore(KV).put(value, key);
    await done(tx);
  }

  getAccount = () => this.kvGet<Account | null>("account", null);
  setAccount = (a: Account | null) => this.kvSet("account", a);
  getSyncStatus = () => this.kvGet<SyncStatus | null>("syncStatus", null);
  setSyncStatus = (s: SyncStatus) => this.kvSet("syncStatus", s);
  getConfig = async () => normalizeConfig(await this.kvGet<Partial<Config> | undefined>("config", undefined));
  isConfigDirty = () => this.kvGet<boolean>("configDirty", false);

  async setConfig(config: Config, dirty: boolean): Promise<void> {
    await this.kvSet("config", config);
    await this.kvSet("configDirty", dirty);
  }

  getConfigBase = () => this.kvGet<Config | null>("configBase", null).then((c) => (c ? normalizeConfig(c) : null));
  setConfigBase = (config: Config) => this.kvSet("configBase", config);

  getGithubToken = () => this.kvGet<string>("githubToken", "");
  setGithubToken = (token: string) => this.kvSet("githubToken", token || null);
  getBuilds = () => this.kvGet<BuildsSnapshot | null>("builds", null);
  setBuilds = (b: BuildsSnapshot | null) => this.kvSet("builds", b);
  getBuildOrder = () => this.kvGet<string[]>("buildOrder", []);
  setBuildOrder = (order: string[]) => this.kvSet("buildOrder", order);

  dirtyDays = () => this.kvGet<string[]>("dirtyDays", []);

  async markDirty(day: string): Promise<void> {
    const days = new Set(await this.dirtyDays());
    days.add(day);
    await this.kvSet("dirtyDays", [...days].sort());
  }

  async unmarkDirty(day: string): Promise<void> {
    await this.kvSet("dirtyDays", (await this.dirtyDays()).filter((d) => d !== day));
  }

  // --- result checks ---

  async allChecks(): Promise<StoredCheck[]> {
    return req(this.db.transaction(CHECKS).objectStore(CHECKS).getAll());
  }

  async checksForDay(day: string): Promise<StoredCheck[]> {
    return req(this.db.transaction(CHECKS).objectStore(CHECKS).index("day").getAll(day));
  }

  async hasChecks(): Promise<boolean> {
    return (await req(this.db.transaction(CHECKS).objectStore(CHECKS).count())) > 0;
  }

  /** Stores a check of a manual result with a new row id. */
  async addCheck(c: Omit<ResultCheck, "uid">): Promise<void> {
    const tx = this.db.transaction(CHECKS, "readwrite");
    tx.objectStore(CHECKS).add({ ...c, uid: newUid() });
    await done(tx);
    await this.markDirty(c.day);
  }

  /** Marks every day with a check, so the next roll-up writes the phone's copy of all of them. */
  async markAllDirty(): Promise<void> {
    const days = new Set([...(await this.dirtyDays()), ...(await this.allChecks()).map((c) => c.day)]);
    await this.kvSet("dirtyDays", [...days].sort());
  }

  /** Undoes a check: it stays, with the time it was undone. */
  async removeCheck(id: number, at: string): Promise<void> {
    const old = (await req(this.db.transaction(CHECKS).objectStore(CHECKS).get(id))) as StoredCheck | undefined;
    if (!old || old.removed_at) return;
    const tx = this.db.transaction(CHECKS, "readwrite");
    tx.objectStore(CHECKS).put({ ...old, removed_at: at });
    await done(tx);
    await this.markDirty(old.day);
  }

  /** Bulk import from the sheet; these days are already in sync. */
  async importChecks(checks: ResultCheck[]): Promise<void> {
    const tx = this.db.transaction(CHECKS, "readwrite");
    for (const c of checks) tx.objectStore(CHECKS).add(c);
    await done(tx);
  }

  /** Checks taken from the sheet: one with an `id` replaces that stored check, one without is added. Marks no day. */
  async putChecks(checks: StoredCheck[]): Promise<void> {
    const tx = this.db.transaction(CHECKS, "readwrite");
    for (const c of checks) tx.objectStore(CHECKS).put(c);
    await done(tx);
  }
}
