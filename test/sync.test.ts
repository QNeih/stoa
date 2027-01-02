import { describe, expect, it } from "vitest";
import { AuthError } from "../src/googleAuth";
import { SheetsApi, TABS, configFromRows, resultsFromRows, type Cell, type Tab } from "../src/sheets";
import { restore, rollUp, type SyncStore } from "../src/sync";
import type { Config, ResultCheck } from "../src/types";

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
  let base: Config | null = null;
  const checks: ResultCheck[] = [];
  const dirty = new Set<string>();
  const store: SyncStore = {
    dirtyDays: async () => [...dirty],
    markDirty: async (d) => void dirty.add(d),
    unmarkDirty: async (d) => void dirty.delete(d),
    checksForDay: async (d) => checks.filter((c) => c.day === d),
    getConfig: async () => config,
    isConfigDirty: async () => configDirty,
    setConfig: async (c, d) => {
      config = c;
      configDirty = d;
    },
    getConfigBase: async () => base,
    setConfigBase: async (c) => {
      base = c;
    },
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
  const addCheck = (c: ResultCheck) => {
    checks.push(c);
    dirty.add(c.day);
  };
  const uncheck = (uid: string, at: string) => {
    const c = checks.find((x) => x.uid === uid)!;
    c.removed_at = at;
    dirty.add(c.day);
  };
  return { store, addCheck, uncheck, checks, dirty, config: () => config };
}

const empty: Config = { goals: [], subGoals: [], results: [], milestones: [], steps: [], stepItems: [] };
const check: ResultCheck = {
  uid: "c1",
  result: "r1",
  day: "2026-11-22",
  checked_at: "2026-11-22T20:00:00+01:00",
  note: "first 5k",
  removed_at: "",
};
const checkRow = ["c1", "r1", "2026-11-22", "2026-11-22T20:00:00+01:00", "first 5k", ""];

describe("Stoa sheet", () => {
  it("is created with every tab and header row on first use, and found again later", async () => {
    const g = fakeGoogle();
    const id = await g.api.open();
    expect([...g.tabs.keys()].sort()).toEqual(Object.keys(TABS).sort());
    expect(g.tabs.get("result_checks")![0]).toEqual([...TABS.result_checks]);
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

  it("never deletes the user's own tabs from an existing sheet", async () => {
    const g = fakeGoogle({});
    g.tabs.set("Notes", [["mine"]]);
    g.tabs.delete("steps");
    await g.api.open();
    expect(g.tabs.has("Notes")).toBe(true);
    expect(g.tabs.has("steps")).toBe(true);
  });

  it("appends columns added since to the header rows of an older sheet, keeping its rows", async () => {
    const g = fakeGoogle({});
    g.tabs.set("goals", [["id", "name", "rank"], ["g", "G", 1]]);
    g.tabs.set("sub_goals", [["id", "goal", "name", "archived", "mine"], ["h", "g", "H", false, "x"]]);
    await g.api.open();
    expect(g.tabs.get("goals")).toEqual([[...TABS.goals], ["g", "G", 1]]);
    expect(g.tabs.get("sub_goals")).toEqual([["id", "goal", "name", "archived", "mine", "created", "rank", "status"], ["h", "g", "H", false, "x"]]);
    const { goals, sub_goals } = await g.api.read("sheet-1", ["goals", "sub_goals"]);
    expect(configFromRows({ goals, sub_goals, results: [] })).toEqual({
      goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "" }],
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
    g.tabs.set("results", [["id", "habit", "name", "type", "archived", "target"], ["r1", "gym", "Trained", "manual", false, 3]]);
    await g.api.open();
    expect(g.tabs.has("habits")).toBe(false);
    expect(g.tabs.get("sub_goals")).toEqual([[...TABS.sub_goals], ["gym", "g", "Gym", false, "2026-11-01"]]);
    expect(g.tabs.get("results")![0].slice(0, 6)).toEqual(["id", "sub_goal", "name", "type", "archived", "target"]);
    const m = memStore(empty);
    const r = await rollUp(m.store, g.api, "sheet-1");
    expect(r.errors).toEqual([]);
    expect(m.config().subGoals.map((h) => h.id)).toEqual(["gym"]);
    expect(m.config().results[0]).toMatchObject({ id: "r1", subGoal: "gym", target: 3 });
  });

  it("reads routines with their interval, daily when every_days is empty or below 1", () => {
    const row = (id: string, type: string, every_days: string) => ({ id, sub_goal: "gym", name: id, type, archived: "FALSE", every_days, target: "" });
    const results = resultsFromRows([row("a", "Routine", "7"), row("b", "routine", ""), row("c", "routine", "0")]);
    expect(results.map((r) => [r.id, r.type, r.every_days])).toEqual([
      ["a", "routine", 7],
      ["b", "routine", 1],
      ["c", "routine", 1],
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
  it("pulls the config from the sheet and writes a changed day's checks", async () => {
    const g = fakeGoogle({
      goals: [["g", "G", 1, false, "sky"]],
      sub_goals: [["gym", "g", "Gym", false, "2026-11-01"], ["old", "g", "Old", true, ""], ["bad", "g", "Bad", false, "soon"]],
    });
    const m = memStore(empty);
    m.addCheck({ ...check });

    const r = await rollUp(m.store, g.api, await g.api.open());

    expect(r.errors).toEqual([]);
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("result_checks")).toEqual([checkRow]);
    expect(m.config()).toEqual({
      goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "sky" }],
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
    expect(await m.store.dirtyDays()).toEqual([]);
  });

  it("writes nothing when the sheet already holds the day", async () => {
    const g = fakeGoogle({ result_checks: [checkRow] });
    const m = memStore(empty);
    m.addCheck({ ...check });
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.pushedDays).toEqual([]);
    expect(g.calls.filter((c) => c.includes("values:batchUpdate"))).toEqual([]);
  });

  it("pushes a goal archived on the phone and keeps the sheet's other goals", async () => {
    const goal = (archived: boolean) => ({ id: "h", goal: "g", name: "H", archived, created: "2026-11-20", rank: 3, status: "parked" as const });
    const g = fakeGoogle({ sub_goals: [["h", "g", "H", false, "2026-11-20", 3, "parked"], ["new", "g", "Added by Claude", false, "", 4]] });
    const m = memStore({ ...empty, subGoals: [goal(true)] }, true);
    await m.store.setConfigBase({ ...empty, subGoals: [goal(false)] });
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.configPushed).toBe(true);
    expect(g.rows("sub_goals")).toEqual([["h", "g", "H", "TRUE", "2026-11-20", "3", "parked"], ["new", "g", "Added by Claude", "FALSE", "", "4", ""]]);
    expect(await m.store.isConfigDirty()).toBe(false);
    expect(m.config().subGoals.map((x) => x.id)).toEqual(["h", "new"]);
  });

  it("gives an empty sheet the phone's config instead of emptying the phone", async () => {
    const local: Config = { goals: [{ id: "g", name: "G", rank: 1, archived: false, color: "mint" }], subGoals: [], results: [], milestones: [], steps: [], stepItems: [] };
    const g = fakeGoogle({});
    const m = memStore(local);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.configPushed).toBe(true);
    expect(m.config()).toEqual(local);
    expect(g.rows("goals")).toEqual([["g", "G", "1", "FALSE", "mint"]]);
  });

  it("keeps a day marked when the write fails", async () => {
    const g = fakeGoogle({}, true);
    const m = memStore(empty);
    m.addCheck({ ...check });
    const r = await rollUp(m.store, g.api, "sheet-1");
    expect(r.errors[0]).toContain("500 backend error");
    expect(await m.store.dirtyDays()).toEqual(["2026-11-22"]);
  });

  it("restores result checks to a phone without any, once", async () => {
    const g = fakeGoogle({ result_checks: [checkRow, ["", "", "2026-11-22"], ["", "r2", "2026-11-23", "", "", ""]] });
    const m = memStore(empty);
    const id = await g.api.open();
    expect(await restore(m.store, g.api, id)).toBe(2);
    expect(m.checks[0]).toEqual(check);
    expect(m.checks[1]).toMatchObject({ result: "r2", day: "2026-11-23", removed_at: "" });
    expect(m.checks[1].uid).toBe("sheet-r2-2026-11-23-0");
    expect(await restore(m.store, g.api, id)).toBe(0);
  });
});

describe("result checks", () => {
  it("writes a checked result into its day's rows, and an uncheck keeps the row with its time", async () => {
    const g = fakeGoogle({ result_checks: [["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", ""]] });
    const m = memStore(empty);
    m.addCheck({ ...check });

    let r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("result_checks")).toEqual([["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", ""], checkRow]);

    m.uncheck("c1", "2026-11-22T21:00:00+01:00");
    r = await rollUp(m.store, g.api, "sheet-1");
    expect(r.pushedDays).toEqual(["2026-11-22"]);
    expect(g.rows("result_checks")).toEqual([
      ["c0", "r9", "2026-11-20", "2026-11-20T08:00:00+01:00", "", ""],
      [...checkRow.slice(0, 5), "2026-11-22T21:00:00+01:00"],
    ]);
  });

  it("writes only the tab that changed", async () => {
    const g = fakeGoogle({});
    const m = memStore(empty);
    m.addCheck({ ...check });
    await rollUp(m.store, g.api, await g.api.open());
    expect(g.written).toEqual(["result_checks"]);
    expect(await m.store.dirtyDays()).toEqual([]);
  });
});

describe("results", () => {
  const remoteResults = [
    ["r1", "gym", "Ran 5k", "manual", false, "", 3],
    ["r2", "gym", "Trained", "routine", false],
    ["r3", "gym", "Plain", "manual", false],
    ["r4", "read", "Read a book", "auto", true, "", 3],
  ];

  it("are taken from the sheet when the phone changed nothing", async () => {
    const g = fakeGoogle({ results: remoteResults });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open());
    expect(m.config().results).toEqual([
      { id: "r1", subGoal: "gym", goal: "", name: "Ran 5k", type: "manual", every_days: 0, archived: false, target: 3, due: "" },
      { id: "r2", subGoal: "gym", goal: "", name: "Trained", type: "routine", every_days: 1, archived: false, target: null, due: "" },
    ]);
  });

  it("are left as the sheet has them when the phone edits a routine", async () => {
    const g = fakeGoogle({ results: remoteResults });
    const local: Config = {
      ...empty,
      results: [
        { id: "r1", subGoal: "gym", goal: "", name: "Ran 10k", type: "manual", every_days: 0, archived: true, target: 3, due: "" },
        { id: "r2", subGoal: "gym", goal: "", name: "Trained hard", type: "routine", every_days: 1, archived: false, target: null, due: "" },
      ],
    };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.rows("results")).toEqual([
      ["r1", "gym", "Ran 5k", "manual", "FALSE", "", "3", "", ""],
      ["r2", "gym", "Trained hard", "routine", "FALSE", "", "", "", ""],
      ["r3", "gym", "Plain", "manual", "FALSE", "", "", "", ""],
      ["r4", "read", "Read a book", "auto", "TRUE", "", "3", "", ""],
    ]);
    expect(m.config().results.map((x) => [x.id, x.name, x.archived])).toEqual([
      ["r1", "Ran 5k", false],
      ["r2", "Trained hard", false],
    ]);
    expect(await m.store.isConfigDirty()).toBe(false);
  });
});

describe("routines edited on the phone", () => {
  it("are written to the results tab: changes to a routine's name, interval, area and archived flag, and a new routine as a row", async () => {
    const g = fakeGoogle({ results: [["run", "", "Run", "routine", false, 7, "", "", "health"]] });
    const local: Config = {
      ...empty,
      results: [
        { id: "run", subGoal: "", goal: "career", name: "Run far", type: "routine", every_days: 10, archived: true, target: null, due: "" },
        { id: "new", subGoal: "", goal: "health", name: "Stretch", type: "routine", every_days: 2, archived: false, target: null, due: "" },
      ],
    };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.rows("results")).toEqual([
      ["run", "", "Run far", "routine", "TRUE", "10", "", "", "career"],
      ["new", "", "Stretch", "routine", "FALSE", "2", "", "", "health"],
    ]);
    expect(m.config().results.map((x) => [x.id, x.name])).toEqual([["run", "Run far"], ["new", "Stretch"]]);
  });
});

describe("checks written elsewhere", () => {
  const applied = ["job-acme-dev-applied", "applications", "2026-11-22", "2026-11-22T07:00:00+01:00", "", ""];
  const appliedCheck = { uid: "job-acme-dev-applied", result: "applications", day: "2026-11-22", removed_at: "" };

  it("are taken into the phone and kept when the phone rewrites their day", async () => {
    const g = fakeGoogle({ result_checks: [applied] });
    const m = memStore(empty);
    m.addCheck({ ...check });
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.rows("result_checks")).toEqual([applied.map(String), checkRow]);
    expect(m.checks.find((c) => c.uid === "job-acme-dev-applied")).toMatchObject(appliedCheck);
    expect(await m.store.dirtyDays()).toEqual([]);
  });

  it("are taken in on a sync that writes nothing, once", async () => {
    const g = fakeGoogle({ result_checks: [applied] });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open());
    await rollUp(m.store, g.api, "sheet-1");
    expect(m.checks).toHaveLength(1);
    expect(m.checks[0]).toMatchObject(appliedCheck);
    expect(g.written).toEqual([]);
  });

  it("follow the sheet when undone there, unless the phone's copy of their day waits to be written", async () => {
    const g = fakeGoogle({ result_checks: [[...checkRow.slice(0, 5), "2026-11-23T08:00:00+01:00"]] });
    const m = memStore(empty);
    m.checks.push({ ...check });
    await rollUp(m.store, g.api, await g.api.open());
    expect(m.checks[0].removed_at).toBe("2026-11-23T08:00:00+01:00");

    const g2 = fakeGoogle({ result_checks: [[...checkRow.slice(0, 5), "2026-11-23T08:00:00+01:00"]] });
    const m2 = memStore(empty);
    m2.addCheck({ ...check });
    await rollUp(m2.store, g2.api, await g2.api.open());
    expect(m2.checks[0].removed_at).toBe("");
    expect(g2.rows("result_checks")).toEqual([checkRow]);
  });

  it("without an id are taken in once and get their id when their day is rewritten", async () => {
    const g = fakeGoogle({ result_checks: [["", "applications", "2026-11-22", "", "", ""]] });
    const m = memStore(empty);
    await rollUp(m.store, g.api, await g.api.open());
    await rollUp(m.store, g.api, "sheet-1");
    expect(m.checks.map((c) => c.uid)).toEqual(["sheet-applications-2026-11-22-0"]);
    m.addCheck({ ...check });
    await rollUp(m.store, g.api, "sheet-1");
    expect(g.rows("result_checks").map((r) => r[0])).toEqual(["sheet-applications-2026-11-22-0", "c1"]);
    expect(m.checks).toHaveLength(2);
  });
});

describe("key results", () => {
  it("are read from the target and due columns, and plain manual results are left out", () => {
    const row = (id: string, type: string, every_days: string, target: string, due: string) => ({ id, sub_goal: "s", name: id, type, archived: "", every_days, target, due });
    expect(resultsFromRows([row("a", "manual", "", "24", "2027-01-31"), row("b", "manual", "30", "4", ""), row("c", "manual", "", "", ""), row("d", "routine", "7", "3", "")]).map((r) => [r.id, r.target, r.due, r.every_days])).toEqual([
      ["a", 24, "2027-01-31", 0],
      ["b", 4, "", 30],
      ["d", null, "", 7],
    ]);
  });

  it("keep their cells, columns in any order and columns the app does not know when the phone rewrites the tabs", async () => {
    const g = fakeGoogle({});
    g.tabs.set("results", [
      ["id", "sub_goal", "name", "type", "archived", "every_days", "due", "target", "mine", "goal"],
      ["apps", "job-search", "Applications", "manual", false, 30, "2027-01-31", 24, "x"],
    ]);
    g.tabs.set("goals", [
      ["id", "name", "rank", "archived", "color", "mine"],
      ["build", "Build", 1, false, "sky", "y"],
    ]);
    const area = (color: string) => ({ ...empty, goals: [{ id: "build", name: "Build", rank: 1, archived: false, color: color as "mint" }] });
    const m = memStore(area("mint"), true);
    await m.store.setConfigBase(area("sky"));
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("results")![0]).toEqual(["id", "sub_goal", "name", "type", "archived", "every_days", "due", "target", "mine", "goal"]);
    expect(g.rows("results")).toEqual([["apps", "job-search", "Applications", "manual", "FALSE", "30", "2027-01-31", "24", "x"]]);
    expect(g.tabs.get("goals")![0]).toEqual(["id", "name", "rank", "archived", "color", "mine"]);
    expect(g.rows("goals")).toEqual([["build", "Build", "1", "FALSE", "mint", "y"]]);
    expect(m.config().goals[0]).toMatchObject({ color: "mint" });
  });
});

describe("goal model tabs", () => {
  it("are added with their columns to an older sheet that lacks them, keeping its cells", async () => {
    const g = fakeGoogle({});
    for (const t of ["milestones", "steps", "step_items"]) g.tabs.delete(t);
    g.tabs.set("sub_goals", [["id", "goal", "name", "archived", "created"], ["job", "career", "New job", false, "2026-11-01"]]);
    g.tabs.set("results", [["id", "sub_goal", "name", "type", "archived", "every_days", "target", "due"], ["r1", "gym", "Trained", "routine", false, 7, "", ""]]);
    await g.api.open();
    expect(g.tabs.get("milestones")![0]).toEqual([...TABS.milestones]);
    expect(g.tabs.get("steps")![0]).toEqual(["id", "sub_goal", "milestone", "order", "kind", "label", "detail", "done", "target", "result", "branches", "date", "agent", "agent_note", "waiting_for", "waiting_since"]);
    expect(g.tabs.get("step_items")![0]).toEqual(["id", "step", "day", "label", "outcome"]);
    expect(g.tabs.get("sub_goals")![0]).toEqual(["id", "goal", "name", "archived", "created", "rank", "status"]);
    expect(g.tabs.get("results")![0].slice(-1)).toEqual(["goal"]);
    expect(g.rows("sub_goals")).toEqual([["job", "career", "New job", "FALSE", "2026-11-01"]]);
  });

  it("get the waiting columns at the end of a steps tab without them, and keep the cells of one that has them", async () => {
    const before = ["id", "sub_goal", "milestone", "order", "kind", "label", "detail", "done", "target", "result", "branches", "date", "agent", "agent_note"];
    const row = ["s1", "job", "", 1, "next", "Call", "", "", "", "", "", "", "", ""];
    const g = fakeGoogle({});
    g.tabs.set("steps", [[...before], [...row]]);
    await g.api.open();
    expect(g.tabs.get("steps")![0]).toEqual([...before, "waiting_for", "waiting_since"]);

    g.tabs.set("steps", [[...before, "waiting_for", "waiting_since"], [...row, "Frank", "2026-12-30"]]);
    const t = await g.api.read(await g.api.open(), ["steps"]);
    expect(g.tabs.get("steps")![0]).toEqual([...before, "waiting_for", "waiting_since"]);
    expect(g.rows("steps")[0].slice(-2)).toEqual(["Frank", "2026-12-30"]);
    expect(configFromRows({ goals: [], sub_goals: [], results: [], ...t }).steps[0]).toMatchObject({ waitingFor: "Frank", waitingSince: "2026-12-30" });
  });

  it("are read into the config: milestones, steps of all six kinds with branches and dates, items, goal rank and status, a routine's area", async () => {
    const g = fakeGoogle({
      sub_goals: [["job", "career", "New job", false, "2026-11-01", 2, "parked"], ["raise", "career", "Raise", false, "", "", ""]],
      results: [["run", "", "Run", "routine", false, 7, "", "", "health"]],
      milestones: [["m1", "job", "Offer", "2027-01-31", "2027-02-15", "", "Take it?", "apps"]],
      steps: [
        ["s1", "job", "m1", 1, "done", "CV", "Rewrote it", "2026-11-05", "", "", "", ""],
        ["s2", "job", "m1", 2, "repeat", "Apply", "", "", 24, "apps", "", ""],
        ["s3", "job", "m1", 3, "decision", "Offer?", "", "", "", "", "Accept\nNegotiate", "2027-02-01", "prepared", "https://claude.ai/artifact/a"],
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
    expect(c.steps.map((s) => [s.agent, s.agentNote])).toEqual([["", ""], ["", ""], ["prepared", "https://claude.ai/artifact/a"], ["", ""]]);
    expect(c.stepItems).toEqual([{ id: "i1", step: "s2", day: "2026-12-01", label: "Acme", outcome: "Waiting" }]);
  });

  it("are stored on the phone by a roll-up and never written back", async () => {
    const g = fakeGoogle({ milestones: [["m1", "job", "Offer", "2027-01-31", "", "", "", ""]], steps: [["s1", "job", "", 1, "next", "Call", "", "", "", "", "", ""]], step_items: [["i1", "s1", "2026-12-01", "A", ""]] });
    const m = memStore(empty, true);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.written.filter((t) => ["milestones", "steps", "step_items"].includes(t))).toEqual([]);
    const m2 = memStore(empty);
    await rollUp(m2.store, g.api, await g.api.open());
    expect(m2.config().milestones.map((x) => x.id)).toEqual(["m1"]);
    expect(m2.config().steps.map((x) => x.kind)).toEqual(["next"]);
    expect(m2.config().stepItems).toHaveLength(1);
  });

  it("write a routine's interval and area back by header name on a phone edit, keeping unknown columns", async () => {
    const g = fakeGoogle({});
    g.tabs.set("results", [["id", "sub_goal", "name", "type", "mine", "archived", "every_days", "goal"], ["run", "", "Run", "routine", "x", false, 7, "health"]]);
    const local: Config = { ...empty, results: [{ id: "run", subGoal: "", goal: "career", name: "Run", type: "routine", every_days: 3, archived: false, target: null, due: "" }] };
    const m = memStore(local, true);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.tabs.get("results")![0].slice(0, 8)).toEqual(["id", "sub_goal", "name", "type", "mine", "archived", "every_days", "goal"]);
    expect(g.rows("results")).toEqual([["run", "", "Run", "routine", "x", "FALSE", "3", "career", "", ""]]);
  });
});

describe("an older sheet with time tracking", () => {
  const OLD_LOGS = ["id", "day", "type", "sub_goal", "task", "start", "end", "note", "counter", "delta"];

  async function older() {
    const g = fakeGoogle({});
    g.tabs.set("logs", [OLD_LOGS, ["u1", "2026-11-22", "session", "gym", "", "2026-11-22T09:00:00+01:00", "2026-11-22T10:00:00+01:00", ""]]);
    g.tabs.set("plans", [["date", "sub_goal", "task"], ["2026-11-22", "gym", "Legs"]]);
    g.tabs.set("counters", [["id", "goal", "name"], ["k", "g", "K"]]);
    g.tabs.set("goals", [["id", "name", "rank", "archived", "color", "weekly_cap_h"], ["g", "G", 1, false, "sky", 5]]);
    g.tabs.set("results", [
      ["id", "sub_goal", "name", "type", "min_minutes", "archived", "every_days", "target", "due", "goal"],
      ["run", "", "Run", "routine", 30, false, 7, "", "", "g"],
      ["apps", "job", "Applied", "manual", "", false, 30, 24, "2027-01-31", ""],
      ["plain", "job", "Plain", "manual", "", false, "", "", "", ""],
    ]);
    g.tabs.set("result_checks", [["id", "result", "day", "checked_at", "note", "minutes_since_last", "removed_at"], ["c1", "run", "2026-11-22", "2026-11-22T20:00:00+01:00", "", 90, ""]]);
    await g.api.open();
    return g;
  }

  it("loses its logs, plans and counters tabs when opened, and keeps the other tabs", async () => {
    const g = await older();
    expect([...g.tabs.keys()].sort()).toEqual(Object.keys(TABS).sort());
    for (const t of ["logs", "plans", "counters"]) expect(g.tabs.has(t)).toBe(false);
  });

  it("loses the retired columns weekly_cap_h, min_minutes and minutes_since_last", async () => {
    const g = await older();
    for (const t of ["goals", "results", "result_checks"] as const) {
      const header = g.tabs.get(t)![0].map(String);
      for (const retired of ["weekly_cap_h", "min_minutes", "minutes_since_last"]) expect(header).not.toContain(retired);
    }
    expect(g.rows("goals")[0].slice(0, 5)).toEqual(["g", "G", "1", "FALSE", "sky"]);
  });

  it("keeps its routines, key results and checks, and drops plain manual results", async () => {
    const g = await older();
    const m = memStore(empty);
    const r = await rollUp(m.store, g.api, "sheet-1");
    expect(r.errors).toEqual([]);
    expect(m.config().results.map((x) => [x.id, x.type, x.every_days, x.target, x.goal])).toEqual([
      ["run", "routine", 7, null, "g"],
      ["apps", "manual", 30, 24, ""],
    ]);
    expect(m.checks.map((c) => [c.uid, c.result, c.day])).toEqual([["c1", "run", "2026-11-22"]]);
  });

  it("is opened without writing again once clean", async () => {
    const g = await older();
    const before = g.calls.length;
    await g.api.open();
    expect(g.calls.slice(before).filter((c) => c.includes("batchUpdate") || c.includes("batchClear"))).toEqual([]);
  });
});

describe("a phone edit never rewrites rows it does not own", () => {
  const sheet = () => ({
    goals: [["career", "Career", 1, false, "sky"], ["added-area", "Added by Claude", 2, false, ""]] as Cell[][],
    sub_goals: [["job", "career", "New job", false, "", 1, "active"], ["raise", "career", "Raise", false, "", 2, "active"]] as Cell[][],
    results: [
      ["kr", "job", "Applications renamed", "manual", true, 30, 24, ""],
      ["run", "", "Run", "routine", false, 7, "", "", "career"],
      ["kept", "", "Kept", "routine", false, 3, "", "", "career"],
    ] as Cell[][],
  });
  const stale: Config = {
    ...empty,
    goals: [{ id: "career", name: "Career", rank: 1, archived: false, color: "sky" }],
    subGoals: [{ id: "job", goal: "career", name: "New job", archived: false, created: "", rank: 1, status: "active" }],
    results: [
      { id: "kr", subGoal: "job", goal: "", name: "Applications", type: "manual", every_days: 30, archived: false, target: 24, due: "" },
      { id: "run", subGoal: "", goal: "career", name: "Run", type: "routine", every_days: 7, archived: false, target: null, due: "" },
      { id: "kept", subGoal: "", goal: "career", name: "Kept", type: "routine", every_days: 3, archived: false, target: null, due: "" },
      { id: "gone", subGoal: "", goal: "career", name: "Deleted in the sheet", type: "routine", every_days: 3, archived: false, target: null, due: "" },
    ],
  };
  const edited = (): Config => ({ ...stale, results: stale.results.map((r) => (r.id === "run" ? { ...r, name: "Run far", every_days: 5 } : r)) });

  it("keeps goals, areas and key results the sheet gained or changed since the phone last read it", async () => {
    const g = fakeGoogle(sheet());
    const m = memStore(edited(), true);
    await m.store.setConfigBase(stale);
    const r = await rollUp(m.store, g.api, await g.api.open());
    expect(r.errors).toEqual([]);
    expect(g.written).toEqual(["results"]);
    expect(g.rows("goals")).toEqual([["career", "Career", "1", "FALSE", "sky"], ["added-area", "Added by Claude", "2", "FALSE", ""]]);
    expect(g.rows("sub_goals").map((x) => x[0])).toEqual(["job", "raise"]);
    expect(g.rows("results")[0]).toEqual(["kr", "job", "Applications renamed", "manual", "TRUE", "30", "24", "", ""]);
    expect(g.rows("results")[1]).toEqual(["run", "", "Run far", "routine", "FALSE", "5", "", "", "career"]);
    expect(m.config().goals.map((x) => x.id)).toEqual(["career", "added-area"]);
    expect(m.config().subGoals.map((x) => x.id)).toEqual(["job", "raise"]);
    expect(m.config().results.find((x) => x.id === "kr")).toMatchObject({ name: "Applications renamed", archived: true });
  });

  it("does not bring back a routine deleted in the sheet", async () => {
    const g = fakeGoogle(sheet());
    const m = memStore(edited(), true);
    await m.store.setConfigBase(stale);
    await rollUp(m.store, g.api, await g.api.open());
    expect(g.rows("results").map((x) => x[0])).toEqual(["kr", "run", "kept"]);
    expect(m.config().results.map((x) => x.id)).toEqual(["kr", "run", "kept"]);
  });

  it("adds a routine made on the phone once, and keeps one the sheet changed in a field the phone did not touch", async () => {
    const g = fakeGoogle(sheet());
    g.tabs.get("results")![3][5] = 10;
    const local: Config = { ...edited(), results: [...edited().results, { id: "routine-new", subGoal: "", goal: "career", name: "Stretch", type: "routine", every_days: 2, archived: false, target: null, due: "" }] };
    const m = memStore(local, true);
    await m.store.setConfigBase(stale);
    await rollUp(m.store, g.api, await g.api.open());
    expect(g.rows("results").map((x) => [x[0], x[2], x[5]])).toEqual([["kr", "Applications renamed", "30"], ["run", "Run far", "5"], ["kept", "Kept", "10"], ["routine-new", "Stretch", "2"]]);
    expect(m.config().results.map((x) => x.id)).toEqual(["kr", "run", "kept", "routine-new"]);
  });

  it("writes an area's colour and archiving when the phone changed them, and leaves its name and rank", async () => {
    const g = fakeGoogle(sheet());
    const local: Config = { ...stale, goals: [{ id: "career", name: "Old name", rank: 9, archived: true, color: "mint" }] };
    const m = memStore(local, true);
    await m.store.setConfigBase(stale);
    await rollUp(m.store, g.api, await g.api.open());
    expect(g.rows("goals")).toEqual([["career", "Career", "1", "TRUE", "mint"], ["added-area", "Added by Claude", "2", "FALSE", ""]]);
  });

  it("writes no area or goal on a phone that has no base yet", async () => {
    const g = fakeGoogle(sheet());
    const m = memStore(edited(), true);
    await rollUp(m.store, g.api, await g.api.open());
    expect(g.written).toEqual(["results"]);
    expect(g.rows("goals")).toHaveLength(2);
    expect(g.rows("sub_goals")).toHaveLength(2);
  });
});
