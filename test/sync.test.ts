import { describe, expect, it } from "vitest";
import { AuthError } from "../src/googleAuth";
import { dayOf } from "../src/logs";
import { SheetsApi, TABS, configFromRows, resultsFromRows, type Cell, type Tab } from "../src/sheets";
import { restore, rollUp, type SyncStore } from "../src/sync";
import type { Config, LogEntry, Plan, ResultCheck, StoredEntry } from "../src/types";

/** Shows a stored cell the way Sheets returns formatted values: all text, booleans upper case. */
const shown = (c: Cell) => (typeof c === "boolean" ? (c ? "TRUE" : "FALSE") : String(c));
const tabOf = (range: string) => /^'([^']+)'/.exec(range)![1];

/**
 * In-memory Drive and Sheets behind a fake fetch, speaking the few REST calls Stoa makes.
 * `data` fills an existing Stoa sheet (data rows; headers are added); without it the Drive is empty.
 */
function fakeGoogle(data?: Partial<Record<Tab, Cell[][]>>, failWrites = false, failBatchUpdates = 0) {
  const files: { id: string; appProperties: Record<string, string> }[] = [];
  const tabs = new Map<string, Cell[][]>();
  const calls: string[] = [];
  /** Tabs written by values:batchUpdate, in call order. */
  const written: string[] = [];
  if (data) {
    files.push({ id: "sheet-1", appProperties: { stoa: "sheet" } });
    for (const t of Object.keys(TABS) as Tab[]) tabs.set(t, [[...TABS[t]], ...(data[t] ?? [])]);
  }

  const fetchFn = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status });
    calls.push(`${method} ${u.pathname}`);
    if (!String((init?.headers as Record<string, string>)?.Authorization).startsWith("Bearer ")) return json(401, {});

    if (u.pathname === "/drive/v3/about") return json(200, { user: { emailAddress: "me@example.com" } });
    if (u.pathname === "/drive/v3/files" && method === "GET") {
      const q = u.searchParams.get("q")!;
      return json(200, { files: files.filter((f) => q.includes(`key='stoa' and value='${f.appProperties.stoa}'`)) });
    }
    if (u.pathname === "/drive/v3/files" && method === "POST") {
      expect(body.mimeType).toBe("application/vnd.google-apps.spreadsheet");
      files.push({ id: `sheet-${files.length + 1}`, appProperties: body.appProperties });
      tabs.set("Sheet1", []);
      return json(200, { id: files.at(-1)!.id });
    }

    const [, op] = /\/v4\/spreadsheets\/[^/:]+(.*)$/.exec(u.pathname)!;
    const writing = method === "POST" && op !== ":batchUpdate";
    if (writing && failWrites) return json(500, { error: { message: "backend error" } });
    if (op === "") {
      return json(200, { sheets: [...tabs.keys()].map((title, sheetId) => ({ properties: { sheetId, title } })) });
    }
    if (op === ":batchUpdate") {
      if (failBatchUpdates-- > 0) return json(500, { error: { message: "backend error" } });
      const names = [...tabs.keys()];
      for (const r of body.requests) {
        if (r.addSheet) tabs.set(r.addSheet.properties.title, []);
        if (r.deleteSheet) tabs.delete(names[r.deleteSheet.sheetId]);
        if (r.updateSheetProperties) {
          expect(r.updateSheetProperties.fields).toBe("title");
          const { sheetId, title } = r.updateSheetProperties.properties;
          const entries = [...tabs.entries()].map(([t, rows], i) => [i === sheetId ? title : t, rows] as const);
          tabs.clear();
          for (const [t, rows] of entries) tabs.set(t, rows);
        }
      }
      return json(200, {});
    }
    if (op === "/values:batchGet") {
      const valueRanges = u.searchParams.getAll("ranges").map((r) => {
        const all = tabs.get(tabOf(r)) ?? [];
        const rows = (r.endsWith("!1:1") ? all.slice(0, 1) : all).map((row) => {
          const text = row.map(shown);
          while (text.length && text.at(-1) === "") text.pop();
          return text;
        });
        while (rows.length && !rows.at(-1)!.length) rows.pop();
        return { values: rows };
      });
      return json(200, { valueRanges });
    }
    if (op === "/values:batchUpdate") {
      expect(body.valueInputOption).toBe("RAW");
      for (const d of body.data) {
        // Writes start in row 1, at column A or (for header columns) further right.
        const col = /!([A-Z]+)1$/.exec(d.range)![1];
        const from = [...col].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const rows = tabs.get(tabOf(d.range))!;
        written.push(tabOf(d.range));
        d.values.forEach((row: Cell[], i: number) => {
          const old = rows[i] ?? [];
          rows[i] = [...Array.from({ length: from }, (_, j) => old[j] ?? ""), ...row, ...old.slice(from + row.length)];
        });
      }
      return json(200, {});
    }
    if (op === "/values:batchClear") {
      for (const r of body.ranges) {
        const rows = tabs.get(tabOf(r))!;
        const below = /!A(\d+):Z$/.exec(r);
        if (below) rows.length = Math.min(rows.length, Number(below[1]) - 1);
        else {
          // Whole columns of every row, as in "D1:D".
          const [a, b] = /!([A-Z]+)1:([A-Z]+)$/.exec(r)!.slice(1).map((c) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1);
          for (const row of rows) for (let j = a; j <= b && j < row.length; j++) row[j] = "";
        }
      }
      return json(200, {});
    }
    return json(404, { error: { message: "unknown call" } });
  }) as unknown as typeof fetch;

  const api = new SheetsApi(async () => "token", fetchFn);
  /** A tab's data rows as Sheets would show them. */
  const rows = (t: string) => (tabs.get(t) ?? []).slice(1).map((r) => r.map(shown));
  return { api, tabs, rows, calls, files, written };
}

function memStore(initial: Config, initialDirty = false) {
  let config = initial;
  let configDirty = initialDirty;
  let plan: Plan | null = null;
  let planDirty = false;
  const entries: StoredEntry[] = [];
  const checks: ResultCheck[] = [];
  const dirty = new Set<string>();
  const store: SyncStore = {
    dirtyDays: async () => [...dirty],
    markDirty: async (d) => void dirty.add(d),
    unmarkDirty: async (d) => void dirty.delete(d),
    entriesForDay: async (d) => entries.filter((e) => e.day === d),
    checksForDay: async (d) => checks.filter((c) => c.day === d),
    getConfig: async () => config,
    isConfigDirty: async () => configDirty,
    setConfig: async (c, d) => {
      config = c;
      configDirty = d;
    },
    getPlan: async () => plan,
    isPlanDirty: async () => planDirty,
    setPlan: async (p, d) => {
      plan = p;
      planDirty = d;
    },
    hasEntries: async () => entries.length > 0,
    importEntries: async (es) => void entries.push(...es.map((e) => ({ ...e, day: dayOf(e) }))),
    hasChecks: async () => checks.length > 0,
    importChecks: async (cs) => void checks.push(...cs),
    allChecks: async () => checks.map((c) => ({ ...c })),
    putChecks: async (cs) => {
      for (const c of cs) {
        const i = checks.findIndex((x) => x.uid === c.uid);
        const { id: _, ...check } = c;
        if (i >= 0) checks[i] = check;
        else checks.push(check);
      }
    },
  };
  const add = (e: LogEntry, uid = "u1") => {
    entries.push({ ...e, uid, day: dayOf(e) });
    dirty.add(dayOf(e));
  };
  const addCheck = (c: ResultCheck) => {
    checks.push(c);
    dirty.add(c.day);
  };
  const uncheck = (uid: string, at: string) => {
    const c = checks.find((x) => x.uid === uid)!;
    c.removed_at = at;
    dirty.add(c.day);
  };
  /** A plan the phone reordered or extended. */
  const editPlan = (p: Plan) => {
    plan = p;
    planDirty = true;
  };
  return { store, add, addCheck, uncheck, editPlan, entries, checks, dirty, plan: () => plan, config: () => config };
}

const empty: Config = { goals: [], subGoals: [], results: [], milestones: [], steps: [], stepItems: [] };
const session: LogEntry = {
  type: "session",
  subGoal: "gym",
  task: "",
  start: "2026-11-22T09:00:00+01:00",
  end: "2026-11-22T10:00:00+01:00",
  note: "ok",
};
const sessionRow = ["u1", "2026-11-22", "session", "gym", "", "2026-11-22T09:00:00+01:00", "2026-11-22T10:00:00+01:00", "ok"];
const check: ResultCheck = {
  uid: "c1",
  result: "r1",
  day: "2026-11-22",
  checked_at: "2026-11-22T20:00:00+01:00",
  note: "first 5k",
  minutes_since_last: 90,
  removed_at: "",
};
const checkRow = ["c1", "r1", "2026-11-22", "2026-11-22T20:00:00+01:00", "first 5k", "90", ""];

describe("Stoa sheet", () => {
  it("is created with every tab and header row on first use, and found again later", async () => {
    const g = fakeGoogle();
    const id = await g.api.open();
    expect([...g.tabs.keys()].sort()).toEqual(Object.keys(TABS).sort());
    expect(g.tabs.get("logs")![0]).toEqual([...TABS.logs]);
    expect(await g.api.open()).toBe(id);
    expect(g.files).toHaveLength(1);
  });

  it("leaves a new sheet with only the Stoa tabs, not Google's default tab", async () => {
    const g = fakeGoogle();
    await g.api.open();
    expect([...g.tabs.keys()]).not.toContain("Sheet1");
    expect([...g.tabs.keys()].sort()).toEqual(Object.keys(TABS).sort());
  });

  it("still removes the default tab when the first setup failed and a later open finishes it", async () => {
    const g = fakeGoogle(undefined, false, 1);
    await expect(g.api.open()).rejects.toThrow();
    expect([...g.tabs.keys()]).toEqual(["Sheet1"]);
    await g.api.open();
    expect([...g.tabs.keys()].sort()).toEqual(Object.keys(TABS).sort());
    expect(g.files).toHaveLength(1);
  });

  it("never deletes tabs from an existing sheet", async () => {
    const g = fakeGoogle({});
    g.tabs.set("Notes", [["mine"]]);
    g.tabs.delete("plans");
    await g.api.open();
    expect(g.tabs.has("Notes")).toBe(true);
    expect(g.tabs.has("plans")).toBe(true);
  });

  it("appends columns added since to the header rows of an older sheet, keeping its rows", async () => {
    const g = fakeGoogle({});
    g.tabs.set("goals", [["id", "name", "rank", "archived"], ["g", "G", 1, false]]);
    g.tabs.set("sub_goals", [["id", "goal", "name", "archived", "mine"], ["h", "g", "H", false, "x"]]);
    await g.api.open();
    expect(g.tabs.get("goals")).toEqual([[...TABS.goals], ["g", "G", 1, false]]);
    expect(g.tabs.get("sub_goals")).toEqual([["id", "goal", "name", "archived", "mine", "created", "rank", "status"], ["h", "g", "H", false, "x"]]);
    const { goals, sub_goals } = await g.api.read("sheet-1", ["goals", "sub_goals"]);
    expect(configFromRows({ goals, sub_goals, results: [] })).toEqual({
      goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "", weekly_cap_h: null }],
      subGoals: [{ id: "h", goal: "g", name: "H", archived: false, created: "", rank: 0, status: "active" }],
      results: [],
      milestones: [],
      steps: [],
      stepItems: [],
    });
  });

  it("renames an older sheet's habits tab and habit columns, keeping their rows", async () => {
    const g = fakeGoogle({});
    g.tabs.delete("sub_goals");
    g.tabs.set("habits", [["id", "goal", "name", "archived", "created"], ["gym", "g", "Gym", false, "2026-11-01"]]);
    g.tabs.set("results", [["id", "habit", "name", "type", "min_minutes", "archived"], ["r1", "gym", "Trained", "manual", "", false]]);
    g.tabs.set("plans", [["date", "habit", "task"], ["2026-11-22", "gym", "Legs"]]);
    g.tabs.set("logs", [["id", "day", "type", "habit", "task", "start", "end", "note", "counter", "delta"]]);
    await g.api.open();
    expect(g.tabs.has("habits")).toBe(false);
    expect(g.tabs.get("sub_goals")).toEqual([[...TABS.sub_goals], ["gym", "g", "Gym", false, "2026-11-01"]]);
    expect(g.tabs.get("results")![0]).toEqual([...TABS.results]);
    expect(g.tabs.get("plans")).toEqual([[...TABS.plans], ["2026-11-22", "gym", "Legs"]]);
    expect(g.tabs.get("logs")![0]).toEqual([...TABS.logs]);
    const m = memStore(empty);
    const r = await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(r.plan).toEqual({ date: "2026-11-22", items: [{ subGoal: "gym", task: "Legs" }] });
    expect(m.config().subGoals.map((h) => h.id)).toEqual(["gym"]);
    expect(m.config().results[0]).toMatchObject({ id: "r1", subGoal: "gym" });
  });

  it("reads routines with their interval, daily when every_days is empty or below 1", () => {
    const row = (id: string, type: string, every_days: string) => ({ id, sub_goal: "gym", name: id, type, min_minutes: "", archived: "FALSE", every_days });
    const results = resultsFromRows([row("a", "Routine", "7"), row("b", "routine", ""), row("c", "routine", "0"), row("d", "habit", "3")]);
    expect(results.map((r) => [r.id, r.type, r.every_days])).toEqual([
      ["a", "routine", 7],
      ["b", "routine", 1],
      ["c", "routine", 1],
      ["d", "manual", 3],
    ]);
  });

  it("writes no header cells when every tab is up to date", async () => {
    const g = fakeGoogle({});
    await g.api.open();
    expect(g.calls.filter((c) => c.includes("values:batchUpdate"))).toEqual([]);
  });

  it("reports a refused token as a sign-in problem", async () => {
    const refusing = new SheetsApi(async () => "token", (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch);
    await expect(refusing.open()).rejects.toBeInstanceOf(AuthError);
  });
});

describe("roll-up", () => {
  it("rewrites the session rows of changed days, keeps old counter rows, pulls config and reads today's plan", async () => {
    const g = fakeGoogle({
      goals: [["g", "G", 1, false, "sky"]],
      sub_goals: [["gym", "g", "Gym", false, "2026-11-01"], ["old", "g", "Old", true, ""], ["bad", "g", "Bad", false, "soon"]],
      plans: [
        ["2026-11-22", "gym", "Legs"],
        ["2026-11-23", "gym", "Arms"],
      ],
      logs: [
        ["old", "2026-11-22", "session", "gym", "", "2026-11-22T08:00:00+01:00", "2026-11-22T08:30:00+01:00", ""],
        ["keep", "2026-11-21", "counter", "", "", "2026-11-21T12:00:00+01:00", "", "", "apps", 1],
        ["tap", "2026-11-22", "counter", "", "", "2026-11-22T12:00:00+01:00", "", "", "apps", 1],
      ],
    });
    const m = memStore(empty);
    m.add(session);

    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");

    expect(r.errors).toEqual([]);
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("logs")).toEqual([
      ["keep", "2026-11-21", "counter", "", "", "2026-11-21T12:00:00+01:00", "", "", "apps", "1"],
      [...sessionRow, "", ""],
      ["tap", "2026-11-22", "counter", "", "", "2026-11-22T12:00:00+01:00", "", "", "apps", "1"],
    ]);
    expect(m.config()).toEqual({
      goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "sky", weekly_cap_h: null }],
      subGoals: [
        { id: "gym", goal: "g", name: "Gym", archived: false, created: "2026-11-01", rank: 0, status: "active" },
        { id: "old", goal: "g", name: "Old", archived: true, created: "", rank: 0, status: "active" },
        { id: "bad", goal: "g", name: "Bad", archived: false, created: "", rank: 0, status: "active" },
      ],
      results: [],
      milestones: [],
      steps: [],
      stepItems: [],
    });
    expect(m.plan()).toEqual({ date: "2026-11-22", items: [{ subGoal: "gym", task: "Legs" }] });
    expect(await m.store.dirtyDays()).toEqual([]);
  });

  it("reads the latest list up to today when the sheet has none for today", async () => {
    const g = fakeGoogle({
      plans: [
        ["2026-11-20", "gym", "Legs"],
        ["2026-11-21", "read", ""],
        ["2026-11-21", "gym", "Arms"],
        ["2026-11-25", "gym", "Later"],
      ],
    });
    const m = memStore(empty);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-23");
    expect(r.plan).toEqual({ date: "2026-11-21", items: [{ subGoal: "read", task: "" }, { subGoal: "gym", task: "Arms" }] });
    expect(m.plan()).toEqual(r.plan);
  });

  it("writes nothing when the sheet already holds the day", async () => {
    const g = fakeGoogle({ logs: [sessionRow] });
    const m = memStore(empty);
    m.add(session);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.pushedDays).toEqual([]);
    expect(g.calls.filter((c) => c.includes("values:batchUpdate"))).toEqual([]);
  });

  it("pushes a config edited on the phone", async () => {
    const local: Config = { goals: [], subGoals: [{ id: "h", goal: "g", name: "H", archived: false, created: "2026-11-20", rank: 3, status: "parked" }], results: [], milestones: [], steps: [], stepItems: [] };
    const g = fakeGoogle({ sub_goals: [["old", "g", "Old", true, ""]] });
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.configPushed).toBe(true);
    expect(g.rows("sub_goals")).toEqual([["h", "g", "H", "FALSE", "2026-11-20", "3", "parked"]]);
    expect(await m.store.isConfigDirty()).toBe(false);
  });

  it("gives an empty sheet the phone's config instead of emptying the phone", async () => {
    const local: Config = { goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "mint", weekly_cap_h: null }], subGoals: [], results: [], milestones: [], steps: [], stepItems: [] };
    const g = fakeGoogle({});
    const m = memStore(local);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.configPushed).toBe(true);
    expect(m.config()).toEqual(local);
    expect(g.rows("goals")).toEqual([["g", "G", "1", "FALSE", "mint", ""]]);
    expect(m.plan()).toBeNull();
  });

  it("keeps a day marked when the write fails", async () => {
    const g = fakeGoogle({}, true);
    const m = memStore(empty);
    m.add(session);
    const r = await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(r.errors[0]).toContain("500 backend error");
    expect(await m.store.dirtyDays()).toEqual(["2026-11-22"]);
  });

  it("restores an empty phone from the sessions in the logs tab, keeping row ids and skipping counter rows", async () => {
    const noId = ["", ...sessionRow.slice(1, 3), "read", ...sessionRow.slice(4)];
    const g = fakeGoogle({ logs: [sessionRow, ["", "2026-11-22", "counter", "", "", "2026-11-22T11:00:00+01:00", "", "", "apps", 2], noId, ["x", "2026-11-22", "other"]] });
    const m = memStore(empty);
    const id = await g.api.open();
    expect(await restore(m.store, g.api, id)).toEqual({ entries: 2, checks: 0 });
    expect(m.entries[0]).toMatchObject({ uid: "u1", subGoal: "gym", note: "ok", day: "2026-11-22" });
    expect(m.entries[1]).toMatchObject({ subGoal: "read" });
    expect(m.entries[1].uid).toMatch(/\w{8}-/);
    expect(await restore(m.store, g.api, id)).toEqual({ entries: 0, checks: 0 });
  });

  it("restores result checks to a phone without any, even when it has sessions", async () => {
    const g = fakeGoogle({ logs: [sessionRow], result_checks: [checkRow, ["", "", "2026-11-22"], ["", "r2", "2026-11-23", "", "", "", ""]] });
    const m = memStore(empty);
    m.add(session);
    const id = await g.api.open();
    expect(await restore(m.store, g.api, id)).toEqual({ entries: 0, checks: 2 });
    expect(m.checks[0]).toEqual(check);
    expect(m.checks[1]).toMatchObject({ result: "r2", day: "2026-11-23", minutes_since_last: 0, removed_at: "" });
    // A row without an id gets the same made-up id on every read.
    expect(m.checks[1].uid).toBe("sheet-r2-2026-11-23-0");
    expect(m.entries).toHaveLength(1);
  });
});

describe("result checks", () => {
  it("writes a checked result into its day's rows, and an uncheck keeps the row with its time", async () => {
    const g = fakeGoogle({ result_checks: [["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", 15, ""]] });
    const m = memStore(empty);
    m.addCheck({ ...check });

    let r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("result_checks")).toEqual([["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", "15", ""], checkRow]);
    expect(g.rows("logs")).toEqual([]);

    m.uncheck("c1", "2026-11-22T21:00:00+01:00");
    r = await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("result_checks")).toEqual([
      ["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", "15", ""],
      [...checkRow.slice(0, 6), "2026-11-22T21:00:00+01:00"],
    ]);
  });

  it("writes only the tab that changed", async () => {
    const g = fakeGoogle({ logs: [sessionRow] });
    const m = memStore(empty);
    m.add(session);
    m.addCheck({ ...check });
    await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(g.written).toEqual(["result_checks"]);
    expect(g.rows("result_checks")).toEqual([checkRow]);
    expect(await m.store.dirtyDays()).toEqual([]);
  });
});

describe("plan edits", () => {
  const plans = [
    ["2026-11-21", "gym", "Arms"],
    ["2026-11-22", "gym", "Legs"],
    ["2026-11-22", "read", ""],
    ["2026-11-23", "gym", "Back"],
  ];
  const edited: Plan = {
    date: "2026-11-22",
    items: [
      { subGoal: "read", task: "" },
      { subGoal: "gym", task: "Legs" },
      { subGoal: "walk", task: "" },
    ],
  };

  it("rewrite the day's rows in card order, with an added sub-goal, keeping other days", async () => {
    const g = fakeGoogle({ plans });
    const m = memStore(empty);
    m.editPlan(edited);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("plans")!.slice(1)).toEqual([
      ["2026-11-21", "gym", "Arms"],
      ["2026-11-22", "read", ""],
      ["2026-11-22", "gym", "Legs"],
      ["2026-11-22", "walk", ""],
      ["2026-11-23", "gym", "Back"],
    ]);
    expect(r.plan).toEqual(edited);
    expect(m.plan()).toEqual(edited);
    expect(await m.store.isPlanDirty()).toBe(false);
  });

  it("are appended for a day the check-in did not plan", async () => {
    const g = fakeGoogle({ plans: plans.slice(0, 1) });
    const m = memStore(empty);
    const walk: Plan = { date: "2026-11-22", items: [{ subGoal: "walk", task: "" }] };
    m.editPlan(walk);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(g.rows("plans")).toEqual([
      ["2026-11-21", "gym", "Arms"],
      ["2026-11-22", "walk", ""],
    ]);
    expect(r.plan).toEqual(walk);
  });

  it("rewrite an older sheet's plans without its retired minutes column and read its plan_days tab and minutes as before", async () => {
    const g = fakeGoogle({ plans: [], plan_days: [] });
    g.tabs.set("plans", [
      ["date", "sub_goal", "task", "minutes"],
      ["2026-11-21", "gym", "Arms", 30],
      ["2026-11-22", "gym", "Legs", 45],
      ["2026-11-22", "read", "", 30],
    ]);
    g.tabs.set("plan_days", [["date", "time_budget_min", "note"], ["2026-11-22", 75, "Easy"]]);
    const m = memStore(empty);
    const first = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(first.errors).toEqual([]);
    expect(first.plan).toEqual({ date: "2026-11-22", items: [{ subGoal: "gym", task: "Legs" }, { subGoal: "read", task: "" }] });

    m.editPlan(edited);
    const r = await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("plans")![0]).toEqual(["date", "sub_goal", "task", ""]);
    expect(g.rows("plans").map((row) => [...row, ""].slice(0, 4))).toEqual([
      ["2026-11-21", "gym", "Arms", ""],
      ["2026-11-22", "read", "", ""],
      ["2026-11-22", "gym", "Legs", ""],
      ["2026-11-22", "walk", "", ""],
    ]);
    expect(g.tabs.get("plan_days")).toEqual([["date", "time_budget_min", "note"], ["2026-11-22", 75, "Easy"]]);
  });

  it("stay on the phone and waiting when the write fails", async () => {
    const g = fakeGoogle({ plans }, true);
    const m = memStore(empty);
    m.editPlan(edited);
    const r = await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(r.errors[0]).toContain("500 backend error");
    expect(r.plan).toEqual(edited);
    expect(m.plan()).toEqual(edited);
    expect(await m.store.isPlanDirty()).toBe(true);
  });
});

describe("results", () => {
  const remoteResults = [
    ["r1", "gym", "Ran 5k", "manual", "", false],
    ["r2", "gym", "Trained", "routine", "", false],
    // A retired automatic result: left in the sheet, never read.
    ["r3", "read", "Read a book", "auto", 45, true],
  ];

  it("are taken from the sheet when the phone changed nothing", async () => {
    const g = fakeGoogle({ results: remoteResults });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(m.config().results).toEqual([
      { id: "r1", subGoal: "gym", goal: "", name: "Ran 5k", type: "manual", every_days: 1, archived: false, target: null, due: "" },
      { id: "r2", subGoal: "gym", goal: "", name: "Trained", type: "routine", every_days: 1, archived: false, target: null, due: "" },
    ]);
  });

  it("take the phone's names and archived flags, keep rows the check-in added and drop removed ones", async () => {
    const g = fakeGoogle({ results: remoteResults });
    const local: Config = {
      ...empty,
      goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "", weekly_cap_h: null }],
      results: [
        { id: "r1", subGoal: "gym", goal: "", name: "Ran 10k", type: "manual", every_days: 1, archived: true, target: null, due: "" },
        { id: "gone", subGoal: "gym", goal: "", name: "Removed in the sheet", type: "manual", every_days: 1, archived: false, target: null, due: "" },
      ],
    };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.rows("results")).toEqual([
      ["r1", "gym", "Ran 10k", "manual", "", "TRUE", "", "", "", ""],
      ["r2", "gym", "Trained", "routine", "", "FALSE", "", "", "", ""],
      ["r3", "read", "Read a book", "auto", "45", "TRUE", "", "", "", ""],
    ]);
    expect(m.config().results.map((x) => [x.id, x.name, x.archived])).toEqual([
      ["r1", "Ran 10k", true],
      ["r2", "Trained", false],
    ]);
    expect(await m.store.isConfigDirty()).toBe(false);
  });
});

describe("routines edited on the phone", () => {
  it("are written to the results tab: changes to a routine's name, interval, area and archived flag, and a new routine as a row", async () => {
    const g = fakeGoogle({ results: [["run", "", "Run", "routine", "", false, 7, "", "", "health"]] });
    const local: Config = {
      ...empty,
      results: [
        { id: "run", subGoal: "", goal: "career", name: "Run far", type: "routine", every_days: 10, archived: true, target: null, due: "" },
        { id: "new", subGoal: "", goal: "health", name: "Stretch", type: "routine", every_days: 2, archived: false, target: null, due: "" },
      ],
    };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.rows("results")).toEqual([
      ["run", "", "Run far", "routine", "", "TRUE", "10", "", "", "career"],
      ["new", "", "Stretch", "routine", "", "FALSE", "2", "", "", "health"],
    ]);
    expect(m.config().results.map((x) => [x.id, x.name])).toEqual([["run", "Run far"], ["new", "Stretch"]]);
  });
});

describe("checks written elsewhere", () => {
  const applied = ["job-acme-dev-applied", "applications", "2026-11-22", "2026-11-22T07:00:00+01:00", "", 0, ""];
  const appliedCheck = { uid: "job-acme-dev-applied", result: "applications", day: "2026-11-22", minutes_since_last: 0, removed_at: "" };

  it("are taken into the phone and kept when the phone rewrites their day", async () => {
    const g = fakeGoogle({ result_checks: [applied] });
    const m = memStore(empty);
    m.addCheck({ ...check });
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.rows("result_checks")).toEqual([applied.map(String), checkRow]);
    expect(m.checks.find((c) => c.uid === "job-acme-dev-applied")).toMatchObject(appliedCheck);
    expect(await m.store.dirtyDays()).toEqual([]);
  });

  it("are taken in on a sync that writes nothing, once", async () => {
    const g = fakeGoogle({ result_checks: [applied] });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(m.checks).toHaveLength(1);
    expect(m.checks[0]).toMatchObject(appliedCheck);
    expect(g.written).toEqual([]);
  });

  it("follow the sheet when undone there, unless the phone's copy of their day waits to be written", async () => {
    const g = fakeGoogle({ result_checks: [[...checkRow.slice(0, 6), "2026-11-23T08:00:00+01:00"]] });
    const m = memStore(empty);
    m.checks.push({ ...check });
    await rollUp(m.store, g.api, await g.api.open(), "2026-11-23");
    expect(m.checks[0].removed_at).toBe("2026-11-23T08:00:00+01:00");

    const g2 = fakeGoogle({ result_checks: [[...checkRow.slice(0, 6), "2026-11-23T08:00:00+01:00"]] });
    const m2 = memStore(empty);
    m2.addCheck({ ...check });
    await rollUp(m2.store, g2.api, await g2.api.open(), "2026-11-23");
    expect(m2.checks[0].removed_at).toBe("");
    expect(g2.rows("result_checks")).toEqual([checkRow]);
  });

  it("without an id are taken in once and get their id when their day is rewritten", async () => {
    const g = fakeGoogle({ result_checks: [["", "applications", "2026-11-22", "", "", 0, ""]] });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(m.checks.map((c) => c.uid)).toEqual(["sheet-applications-2026-11-22-0"]);
    m.addCheck({ ...check });
    await rollUp(m.store, g.api, "sheet-1", "2026-11-22");
    expect(g.rows("result_checks").map((r) => r[0])).toEqual(["sheet-applications-2026-11-22-0", "c1"]);
    expect(m.checks).toHaveLength(2);
  });
});

describe("key results and weekly caps", () => {
  it("are read from the target, due and weekly_cap_h columns", () => {
    const row = (id: string, type: string, every_days: string, target: string, due: string) => ({ id, sub_goal: "s", name: id, type, archived: "", every_days, target, due });
    expect(resultsFromRows([row("a", "manual", "", "24", "2027-01-31"), row("b", "manual", "30", "4", ""), row("c", "manual", "", "", ""), row("d", "routine", "7", "3", "")]).map((r) => [r.id, r.target, r.due, r.every_days])).toEqual([
      ["a", 24, "2027-01-31", 0],
      ["b", 4, "", 30],
      ["c", null, "", 1],
      ["d", null, "", 7],
    ]);
    const goals = configFromRows({ goals: [{ id: "build", weekly_cap_h: "5" }, { id: "x", weekly_cap_h: "" }], sub_goals: [], results: [] }).goals;
    expect(goals.map((x) => x.weekly_cap_h)).toEqual([5, null]);
  });

  it("keep their cells, columns in any order and columns the app does not know when the phone rewrites the tabs", async () => {
    const g = fakeGoogle({});
    g.tabs.set("results", [
      ["id", "sub_goal", "name", "type", "min_minutes", "archived", "every_days", "due", "target", "mine", "goal"],
      ["apps", "job-search", "Applications", "manual", "", false, 30, "2027-01-31", 24, "x"],
    ]);
    g.tabs.set("goals", [
      ["id", "name", "rank", "archived", "color", "mine", "weekly_cap_h"],
      ["build", "Build", 1, false, "sky", "y", 5],
    ]);
    const m = memStore({ ...empty, goals: [{ id: "build", name: "Build", rank: 1, archived: false, color: "mint", weekly_cap_h: null }] }, true);
    m.store.setConfig({ ...m.config(), results: [{ id: "apps", subGoal: "job-search", goal: "", name: "Jobs applied", type: "manual", every_days: 30, archived: false, target: 24, due: "2027-01-31" }] }, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-11-22");
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("results")![0]).toEqual(["id", "sub_goal", "name", "type", "min_minutes", "archived", "every_days", "due", "target", "mine", "goal"]);
    expect(g.rows("results")).toEqual([["apps", "job-search", "Jobs applied", "manual", "", "FALSE", "30", "2027-01-31", "24", "x", ""]]);
    expect(g.tabs.get("goals")![0]).toEqual(["id", "name", "rank", "archived", "color", "mine", "weekly_cap_h"]);
    expect(g.rows("goals")).toEqual([["build", "Build", "1", "FALSE", "mint", "y", "5"]]);
    expect(m.config().goals[0]).toMatchObject({ color: "mint", weekly_cap_h: 5 });
  });
});

describe("goal model tabs", () => {
  it("are added with their columns to an older sheet that lacks them, keeping its cells", async () => {
    const g = fakeGoogle({ sub_goals: [["job", "career", "New job", false, "2026-11-01"]], results: [["r1", "gym", "Trained", "routine", "", false, 7]] });
    for (const t of ["milestones", "steps", "step_items"]) g.tabs.delete(t);
    g.tabs.set("sub_goals", [["id", "goal", "name", "archived", "created"], ["job", "career", "New job", false, "2026-11-01"]]);
    g.tabs.set("results", [["id", "sub_goal", "name", "type", "min_minutes", "archived", "every_days", "target", "due"], ["r1", "gym", "Trained", "routine", "", false, 7, "", ""]]);
    await g.api.open();
    expect(g.tabs.get("milestones")![0]).toEqual([...TABS.milestones]);
    expect(g.tabs.get("steps")![0]).toEqual(["id", "sub_goal", "milestone", "order", "kind", "label", "detail", "done", "target", "result", "branches", "date"]);
    expect(g.tabs.get("step_items")![0]).toEqual(["id", "step", "day", "label", "outcome"]);
    expect(g.tabs.get("sub_goals")![0]).toEqual(["id", "goal", "name", "archived", "created", "rank", "status"]);
    expect(g.tabs.get("results")![0].slice(-1)).toEqual(["goal"]);
    expect(g.rows("sub_goals")).toEqual([["job", "career", "New job", "FALSE", "2026-11-01"]]);
  });

  it("are read into the config: milestones, steps of all six kinds with branches and dates, items, goal rank and status, a routine's area", async () => {
    const g = fakeGoogle({
      sub_goals: [["job", "career", "New job", false, "2026-11-01", 2, "parked"], ["raise", "career", "Raise", false, "", "", ""]],
      results: [["run", "", "Run", "routine", "", false, 7, "", "", "health"]],
      milestones: [["m1", "job", "Offer", "2027-01-31", "2027-02-15", "", "Take it?", "apps"]],
      steps: [
        ["s1", "job", "m1", 1, "done", "CV", "Rewrote it", "2026-11-05", "", "", "", ""],
        ["s2", "job", "m1", 2, "repeat", "Apply", "", "", 24, "apps", "", ""],
        ["s3", "job", "m1", 3, "decision", "Offer?", "", "", "", "", "Accept\nNegotiate", "2027-02-01"],
        ["s4", "job", "", 4, "weird", "Odd", "", "", "", "", "", ""],
      ],
      step_items: [["i1", "s2", "2026-12-01", "Acme", "Waiting"]],
    });
    const t = await g.api.read(await g.api.open(), ["goals", "sub_goals", "results", "milestones", "steps", "step_items"]);
    const c = configFromRows(t);
    expect(c.subGoals.map((x) => [x.id, x.rank, x.status])).toEqual([["job", 2, "parked"], ["raise", 0, "active"]]);
    expect(c.results[0]).toMatchObject({ id: "run", goal: "health", type: "routine", every_days: 7 });
    expect(c.milestones).toEqual([{ id: "m1", subGoal: "job", name: "Offer", planned: "2027-01-31", forecast: "2027-02-15", done: "", gate: "Take it?", result: "apps" }]);
    expect(c.steps.map((s) => [s.id, s.kind, s.order, s.target, s.result, s.branches, s.date, s.done])).toEqual([
      ["s1", "done", 1, null, "", [], "", "2026-11-05"],
      ["s2", "repeat", 2, 24, "apps", [], "", ""],
      ["s3", "decision", 3, null, "", ["Accept", "Negotiate"], "2027-02-01", ""],
      ["s4", "fog", 4, null, "", [], "", ""],
    ]);
    expect(c.stepItems).toEqual([{ id: "i1", step: "s2", day: "2026-12-01", label: "Acme", outcome: "Waiting" }]);
  });

  it("are stored on the phone by a roll-up and never written back", async () => {
    const g = fakeGoogle({ milestones: [["m1", "job", "Offer", "2027-01-31", "", "", "", ""]], steps: [["s1", "job", "", 1, "next", "Call", "", "", "", "", "", ""]], step_items: [["i1", "s1", "2026-12-01", "A", ""]] });
    const m = memStore(empty, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-12-15");
    expect(r.errors).toEqual([]);
    expect(g.written.filter((t) => ["milestones", "steps", "step_items"].includes(t))).toEqual([]);
    const m2 = memStore(empty);
    await rollUp(m2.store, g.api, await g.api.open(), "2026-12-15");
    expect(m2.config().milestones.map((x) => x.id)).toEqual(["m1"]);
    expect(m2.config().steps.map((x) => x.kind)).toEqual(["next"]);
    expect(m2.config().stepItems).toHaveLength(1);
  });

  it("write a routine's interval and area back by header name on a phone edit, keeping unknown columns", async () => {
    const g = fakeGoogle({});
    g.tabs.set("results", [["id", "sub_goal", "name", "type", "mine", "archived", "every_days", "goal"], ["run", "", "Run", "routine", "x", false, 7, "health"]]);
    const local: Config = { ...empty, results: [{ id: "run", subGoal: "", goal: "career", name: "Run", type: "routine", every_days: 3, archived: false, target: null, due: "" }] };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open(), "2026-12-15");
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("results")![0].slice(0, 8)).toEqual(["id", "sub_goal", "name", "type", "mine", "archived", "every_days", "goal"]);
    expect(g.rows("results")).toEqual([["run", "", "Run", "routine", "x", "FALSE", "3", "career", "", "", ""]]);
  });
});
