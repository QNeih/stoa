// The user's "Stoa" spreadsheet in their own Drive, through the Drive and Sheets REST APIs,
// and the mapping between its rows and the app's types.
import { AuthError } from "./googleAuth";
import { isPaletteKey } from "./palette";
import { STEP_KINDS, type Config, type Milestone, type Result, type ResultCheck, type Step, type StepItem, type StepKind } from "./types";

/**
 * Tabs and their header rows. Rows are read and written by header name, in the order the sheet's
 * header row has them; columns the app does not know keep their cells. A column added to a tab goes
 * at the end of its list, so opening an older sheet only appends it to the header row.
 * Time tracking is gone: opening an older sheet deletes its `logs`, `plans` and `counters` tabs
 * (`RETIRED_TABS`) and clears the columns in `RETIRED_COLUMNS`.
 * The goal model (`milestones`, `steps`, `step_items`, `rank` and `status` on `sub_goals`, `goal` on
 * `results`) is written by Claude into the sheet; the app reads it and never writes those tabs.
 * Sub-goals were once habits: an older sheet's `habits` tab and `habit` columns are renamed on open.
 */
export const TABS = {
  goals: ["id", "name", "rank", "archived", "color"],
  sub_goals: ["id", "goal", "name", "archived", "created", "rank", "status"],
  results: ["id", "sub_goal", "name", "type", "archived", "every_days", "target", "due", "goal"],
  result_checks: ["id", "result", "day", "checked_at", "note", "removed_at"],
  milestones: ["id", "sub_goal", "name", "planned", "forecast", "done", "gate", "result"],
  steps: ["id", "sub_goal", "milestone", "order", "kind", "label", "detail", "done", "target", "result", "branches", "date", "agent", "agent_note", "waiting_for", "waiting_since"],
  step_items: ["id", "step", "day", "label", "outcome"],
} as const;

/** Tabs of the retired time tracking, deleted when an older sheet is opened. */
const RETIRED_TABS = ["logs", "plans", "counters"];

/** Columns retired from a tab that an older sheet may still hold; opening the sheet clears them, header cell included. */
const RETIRED_COLUMNS: Partial<Record<Tab, string[]>> = {
  goals: ["weekly_cap_h"],
  results: ["min_minutes"],
  result_checks: ["minutes_since_last"],
};

/** Tabs renamed since older sheets: old title to new. Opening an older sheet renames the tab in place. */
const RENAMED_TABS: Record<string, Tab> = { habits: "sub_goals" };

/** Header cells renamed since older sheets: old name to new. Opening an older sheet renames the cell in place. */
const RENAMED_COLUMNS: Record<string, string> = { habit: "sub_goal" };

export type Tab = keyof typeof TABS;
export type Cell = string | number | boolean;
/** A data row keyed by its tab's header names; every value is the text Sheets shows. */
export type Row = Record<string, string>;
/** A row to write, keyed by header name; a column it leaves out is written empty. */
export type Values = Record<string, Cell>;
export type Tables = Record<Tab, Row[]>;

/** The Drive app property that marks a user's Stoa spreadsheet, so a new phone finds it again. */
const APP_PROPERTY = { key: "stoa", value: "sheet" };
const DRIVE = "https://www.googleapis.com/drive/v3";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Quoted A1 range: `'logs'!A1`. */
const range = (tab: Tab, a1 = "") => `'${tab}'${a1 ? `!${a1}` : ""}`;

/** Column letters for a zero-based column index: 0 is A, 26 is AA. */
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** The key a blank header cell at column `j` gets in a `Row`, so its cells are kept on rewrite. */
const blankKey = (j: number) => `\u0000${j}`;

export class SheetsApi {
  /** Each tab's header row as last read, by spreadsheet id and tab; a write lays rows out in this order. */
  private headers = new Map<string, string[]>();

  constructor(
    private token: () => Promise<string>,
    private fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  private async call<T>(method: string, url: string, body?: unknown): Promise<T> {
    const res = await this.fetchFn(url, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) throw new AuthError("Google refused the sign-in");
    if (!res.ok) {
      let detail = "";
      try {
        detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? "";
      } catch {
        /* body is not JSON */
      }
      const what = url.replace(/^https:\/\/[^/]+/, "").split("?")[0];
      throw new ApiError(`Google ${method} ${what}: ${res.status} ${detail}`.trim(), res.status);
    }
    return (await res.json()) as T;
  }

  /** The signed-in account's email address. */
  async email(): Promise<string> {
    const r = await this.call<{ user?: { emailAddress?: string } }>("GET", `${DRIVE}/about?fields=user(emailAddress)`);
    return r.user?.emailAddress ?? "";
  }

  /** The id of the user's Stoa spreadsheet, created on first use, with every tab and header row in place. */
  async open(): Promise<string> {
    const q = `appProperties has { key='${APP_PROPERTY.key}' and value='${APP_PROPERTY.value}' } and trashed = false`;
    const found = await this.call<{ files: { id: string }[] }>(
      "GET",
      `${DRIVE}/files?q=${encodeURIComponent(q)}&orderBy=createdTime&fields=files(id)&spaces=drive`,
    );
    let id = found.files[0]?.id;
    const created = !id;
    if (!id) {
      const file = await this.call<{ id: string }>("POST", `${DRIVE}/files?fields=id`, {
        name: "Stoa",
        mimeType: "application/vnd.google-apps.spreadsheet",
        appProperties: { [APP_PROPERTY.key]: APP_PROPERTY.value },
      });
      id = file.id;
    }
    await this.ensureTabs(id, created);
    return id;
  }

  /**
   * Adds missing tabs with their header rows, and appends columns added since to the header row of
   * existing tabs (their data rows stay as they are). A spreadsheet Stoa has just created, or one still
   * without a single Stoa tab (an earlier setup that failed before its tabs were added), also loses
   * Google's default tab. A sheet that has any Stoa tab is the user's and keeps all its tabs.
   */
  private async ensureTabs(id: string, created: boolean): Promise<void> {
    const info = await this.call<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
      "GET",
      `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`,
    );
    const titles = new Set(info.sheets.map((s) => s.properties.title));
    const renames = info.sheets.filter((s) => {
      const to = RENAMED_TABS[s.properties.title];
      return to && !titles.has(to);
    });
    if (renames.length) {
      await this.call("POST", `${SHEETS}/${id}:batchUpdate`, {
        requests: renames.map((s) => ({
          updateSheetProperties: { properties: { sheetId: s.properties.sheetId, title: RENAMED_TABS[s.properties.title] }, fields: "title" },
        })),
      });
      for (const s of renames) {
        titles.delete(s.properties.title);
        titles.add(RENAMED_TABS[s.properties.title]);
      }
    }
    const all = Object.keys(TABS) as Tab[];
    const present = all.filter((t) => titles.has(t));
    if (present.length) await this.extendHeaders(id, present);
    const missing = all.filter((t) => !titles.has(t));
    const untouched = !present.length;
    const extra = created || untouched ? info.sheets.filter((s) => !(s.properties.title in TABS)) : [];
    const retired = info.sheets.filter((s) => RETIRED_TABS.includes(s.properties.title) && !extra.includes(s));
    if (!missing.length && !retired.length) return;
    await this.call("POST", `${SHEETS}/${id}:batchUpdate`, {
      requests: [
        ...missing.map((title) => ({ addSheet: { properties: { title } } })),
        ...[...extra, ...retired].map((s) => ({ deleteSheet: { sheetId: s.properties.sheetId } })),
      ],
    });
    if (!missing.length) return;
    await this.call("POST", `${SHEETS}/${id}/values:batchUpdate`, {
      valueInputOption: "RAW",
      data: missing.map((t) => ({ range: range(t, "A1"), values: [[...TABS[t]]] })),
    });
  }

  /**
   * Renames header cells renamed since (`RENAMED_COLUMNS`), clears retired columns (`RETIRED_COLUMNS`),
   * then writes the columns a tab's header row lacks after its last header cell.
   */
  private async extendHeaders(id: string, tabs: Tab[]): Promise<void> {
    const qs = tabs.map((t) => `ranges=${encodeURIComponent(range(t, "1:1"))}`).join("&");
    const r = await this.call<{ valueRanges: { values?: unknown[][] }[] }>("GET", `${SHEETS}/${id}/values:batchGet?${qs}`);
    const clear: string[] = [];
    const data = tabs.flatMap((t, i) => {
      const header = (r.valueRanges[i]?.values?.[0] ?? []).map((h) => String(h).trim());
      header.forEach((h, j) => {
        if (RETIRED_COLUMNS[t]?.includes(h)) clear.push(range(t, `${column(j)}1:${column(j)}`));
      });
      const renamed = header.flatMap((h, j) => {
        const to = RENAMED_COLUMNS[h];
        if (!to || header.includes(to) || !(TABS[t] as readonly string[]).includes(to)) return [];
        header[j] = to;
        return [{ range: range(t, `${column(j)}1`), values: [[to]] }];
      });
      const add = TABS[t].filter((k) => !header.includes(k));
      return [...renamed, ...(add.length ? [{ range: range(t, `${column(header.length)}1`), values: [add] }] : [])];
    });
    if (clear.length) await this.call("POST", `${SHEETS}/${id}/values:batchClear`, { ranges: clear });
    if (data.length) await this.call("POST", `${SHEETS}/${id}/values:batchUpdate`, { valueInputOption: "RAW", data });
  }

  /** The data rows of the given tabs, keyed by header name; blank rows are skipped. */
  async read<T extends Tab>(id: string, tabs: T[]): Promise<Pick<Tables, T>> {
    const qs = tabs.map((t) => `ranges=${encodeURIComponent(range(t))}`).join("&");
    const r = await this.call<{ valueRanges: { values?: unknown[][] }[] }>("GET", `${SHEETS}/${id}/values:batchGet?${qs}`);
    const out = {} as Pick<Tables, T>;
    tabs.forEach((t, i) => {
      const [header = [], ...rows] = r.valueRanges[i]?.values ?? [];
      const keys = header.map((h, j) => String(h).trim() || blankKey(j));
      this.headers.set(`${id}/${t}`, keys);
      out[t] = rows
        .filter((row) => row.some((c) => String(c ?? "").trim() !== ""))
        .map((row) => Object.fromEntries(keys.map((k, j) => [k, String(row[j] ?? "")])));
    });
    return out;
  }

  /**
   * The header a rewrite of `tab` writes: the sheet's header row as last read (the tab's columns when
   * it was not read), any of the tab's columns it lacks appended, retired columns blanked.
   */
  private headerOf(id: string, tab: Tab): string[] {
    const read = this.headers.get(`${id}/${tab}`) ?? [...TABS[tab]];
    const retired = RETIRED_COLUMNS[tab] ?? [];
    return [...read.map((k) => (retired.includes(k) ? "" : k)), ...TABS[tab].filter((k) => !read.includes(k))];
  }

  /**
   * Rewrites whole tabs: header plus rows, as raw values so times stay text. Cells go under their
   * header name, so a row read with `read` keeps the cells of columns the app does not know.
   * Writes first, then clears the rows below, so a failed write loses nothing.
   */
  async write(id: string, tables: Partial<Record<Tab, Values[]>>): Promise<void> {
    const tabs = Object.keys(tables) as Tab[];
    if (!tabs.length) return;
    const headers = new Map(tabs.map((t) => [t, this.headerOf(id, t)]));
    await this.call("POST", `${SHEETS}/${id}/values:batchUpdate`, {
      valueInputOption: "RAW",
      data: tabs.map((t) => {
        const header = headers.get(t)!;
        const cells = tables[t]!.map((row) => header.map((k) => (k ? (row[k] ?? "") : "")));
        return { range: range(t, "A1"), values: [header.map((k) => (k.startsWith("\u0000") ? "" : k)), ...cells] };
      }),
    });
    await this.call("POST", `${SHEETS}/${id}/values:batchClear`, {
      ranges: tabs.map((t) => range(t, `A${tables[t]!.length + 2}:${column(Math.max(25, headers.get(t)!.length - 1))}`)),
    });
  }
}

// --- mapping between rows and the app's types ---

const isTrue = (s: string | undefined) => /^true$/i.test((s ?? "").trim());
/** The YYYY-MM-DD start of a cell, or "" when it holds no date. */
const isoDay = (s: string | undefined) => /^\d{4}-\d{2}-\d{2}/.exec((s ?? "").trim())?.[0] ?? "";
const num = (s: string | undefined, fallback = 0) => {
  const n = Number((s ?? "").trim());
  return (s ?? "").trim() !== "" && Number.isFinite(n) ? n : fallback;
};

/** A row id for a new result check or routine. */
export const newUid = () => crypto.randomUUID();

/** A whole number from a cell, or null when it holds none. */
const intOrNull = (s: string | undefined) => {
  const n = Math.floor(num(s, NaN));
  return Number.isFinite(n) ? n : null;
};

/** Days between a routine's checks whose `every_days` cell is empty or below 1. */
export const DEFAULT_EVERY_DAYS = 1;

const resultType = (r: Row) => (r.type ?? "").trim().toLowerCase();

/**
 * The routines and key results among the `results` rows: a row with an id that is a routine, or any
 * other type with a target. Plain manual results and automatic ones are left in the sheet but not read.
 */
export function resultsFromRows(rows: Row[]): Result[] {
  return rows
    .filter((r) => r.id?.trim() && (resultType(r) === "routine" || (resultType(r) !== "auto" && intOrNull(r.target) !== null)))
    .map((r) => {
      const type = resultType(r) === "routine" ? "routine" : "manual";
      // A target makes a manual result a key result; its every_days, when set, is a rolling window.
      const target = type === "manual" ? intOrNull(r.target) : null;
      const every = intOrNull(r.every_days);
      return {
        id: r.id.trim(),
        subGoal: r.sub_goal ?? "",
        goal: type === "routine" ? (r.goal ?? "").trim() : "",
        name: r.name ?? "",
        type,
        every_days: target !== null ? Math.max(0, every ?? 0) : Math.max(DEFAULT_EVERY_DAYS, every ?? DEFAULT_EVERY_DAYS),
        archived: isTrue(r.archived),
        target,
        due: isoDay(r.due),
      };
    });
}

/** A row of cells as the text Sheets would show. */
export const asRow = (v: Values): Row => Object.fromEntries(Object.entries(v).map(([k, c]) => [k, typeof c === "boolean" ? (c ? "TRUE" : "FALSE") : String(c)]));

/**
 * The sheet's results with the phone's routine edits applied by id. Only routine rows are touched, and
 * only in the fields the phone changed since `base` (the config last taken from the sheet); without a
 * base the phone's routine fields win. Key results and other rows keep the sheet's cells. A routine
 * made on the phone and not yet written is added as a row; one the sheet no longer has stays gone.
 */
export function mergeResults(remote: Row[], local: Result[], base: Result[] | null): { rows: Values[]; results: Result[] } {
  const mine = new Map(local.map((r) => [r.id, r]));
  const was = new Map((base ?? []).map((r) => [r.id, r]));
  const rows = remote.map((r) => {
    const cells: Values = { ...r };
    const id = r.id?.trim();
    const l = mine.get(id);
    if (!l || l.type !== "routine" || resultType(r) !== "routine") return cells;
    const b = base ? was.get(id) : resultsFromRows([r])[0];
    if (!b) return cells;
    if (l.name !== b.name) cells.name = l.name;
    if (l.archived !== b.archived) cells.archived = l.archived;
    if (l.every_days !== b.every_days) cells.every_days = l.every_days;
    if (l.goal !== b.goal) cells.goal = l.goal;
    return cells;
  });
  const known = new Set(remote.map((r) => r.id?.trim()));
  for (const r of local) {
    if (r.type !== "routine" || known.has(r.id) || was.has(r.id)) continue;
    rows.push({ id: r.id, sub_goal: "", name: r.name, type: "routine", archived: r.archived, every_days: r.every_days, goal: r.goal });
  }
  return { rows, results: resultsFromRows(rows.map(asRow)) };
}

/**
 * The sheet's `goals` and `sub_goals` rows with the phone's own edits applied by id: an area's colour
 * and archived flag, a goal's archived flag, each only when it changed since `base`. No row is added,
 * dropped or renamed. Without a base nothing is written.
 */
export function mergeAreas(remote: Pick<Tables, "goals" | "sub_goals">, local: Config, base: Config | null): Record<"goals" | "sub_goals", Values[]> {
  if (!base) return remote;
  const goalOf = new Map(local.goals.map((g) => [g.id, g]));
  const goalWas = new Map(base.goals.map((g) => [g.id, g]));
  const subOf = new Map(local.subGoals.map((g) => [g.id, g]));
  const subWas = new Map(base.subGoals.map((g) => [g.id, g]));
  return {
    goals: remote.goals.map((r) => {
      const l = goalOf.get(r.id);
      const b = goalWas.get(r.id);
      if (!l || !b) return r;
      const cells: Values = { ...r };
      if (l.color !== b.color) cells.color = l.color;
      if (l.archived !== b.archived) cells.archived = l.archived;
      return cells;
    }),
    sub_goals: remote.sub_goals.map((r) => {
      const l = subOf.get(r.id);
      const b = subWas.get(r.id);
      if (!l || !b || l.archived === b.archived) return r;
      return { ...r, archived: l.archived };
    }),
  };
}

const stepKind = (s: string | undefined): StepKind => {
  const k = (s ?? "").trim().toLowerCase();
  return (STEP_KINDS as readonly string[]).includes(k) ? (k as StepKind) : "fog";
};

/** The `milestones` rows with an id. */
export function milestonesFromRows(rows: Row[]): Milestone[] {
  return rows
    .filter((r) => r.id?.trim())
    .map((r) => ({
      id: r.id.trim(),
      subGoal: (r.sub_goal ?? "").trim(),
      name: r.name ?? "",
      planned: isoDay(r.planned),
      forecast: isoDay(r.forecast),
      done: isoDay(r.done),
      gate: r.gate ?? "",
      result: (r.result ?? "").trim(),
    }));
}

/** The `steps` rows with an id, in sheet order; an unknown kind reads as fog. */
export function stepsFromRows(rows: Row[]): Step[] {
  return rows
    .filter((r) => r.id?.trim())
    .map((r) => ({
      id: r.id.trim(),
      subGoal: (r.sub_goal ?? "").trim(),
      milestone: (r.milestone ?? "").trim(),
      order: num(r.order),
      kind: stepKind(r.kind),
      label: r.label ?? "",
      detail: r.detail ?? "",
      done: isoDay(r.done),
      target: intOrNull(r.target),
      result: (r.result ?? "").trim(),
      branches: (r.branches ?? "").split(/\r?\n/).map((b) => b.trim()).filter(Boolean),
      date: isoDay(r.date),
      agent: (r.agent ?? "").trim(),
      agentNote: (r.agent_note ?? "").trim(),
      waitingFor: (r.waiting_for ?? "").trim(),
      waitingSince: isoDay(r.waiting_since),
    }));
}

/** The `step_items` rows with an id. */
export function stepItemsFromRows(rows: Row[]): StepItem[] {
  return rows
    .filter((r) => r.id?.trim())
    .map((r) => ({ id: r.id.trim(), step: (r.step ?? "").trim(), day: isoDay(r.day), label: r.label ?? "", outcome: r.outcome ?? "" }));
}

export function configFromRows(t: Pick<Tables, "goals" | "sub_goals" | "results"> & Partial<Pick<Tables, "milestones" | "steps" | "step_items">>): Config {
  return {
    goals: t.goals
      .filter((r) => r.id)
      .map((r) => {
        const color = (r.color ?? "").trim();
        return {
          id: r.id,
          name: r.name ?? "",
          rank: num(r.rank),
          archived: isTrue(r.archived),
          color: isPaletteKey(color) ? color : "",
        };
      }),
    subGoals: t.sub_goals
      .filter((r) => r.id)
      .map((r) => ({
        id: r.id,
        goal: r.goal ?? "",
        name: r.name ?? "",
        archived: isTrue(r.archived),
        created: isoDay(r.created),
        rank: num(r.rank),
        status: (r.status ?? "").trim().toLowerCase() === "parked" ? ("parked" as const) : ("active" as const),
      })),
    results: resultsFromRows(t.results),
    milestones: milestonesFromRows(t.milestones ?? []),
    steps: stepsFromRows(t.steps ?? []),
    stepItems: stepItemsFromRows(t.step_items ?? []),
  };
}

/**
 * The phone's goals and sub-goals as rows, each over the sheet's row of the same id so columns the app
 * does not know keep their cells.
 */
export function configToRows(c: Config, remote: Pick<Tables, "goals" | "sub_goals"> = { goals: [], sub_goals: [] }): Record<"goals" | "sub_goals", Values[]> {
  const byId = (rows: Row[]) => new Map(rows.filter((r) => r.id).map((r) => [r.id, r]));
  const goals = byId(remote.goals);
  const subGoals = byId(remote.sub_goals);
  return {
    goals: c.goals.map((g) => ({
      ...goals.get(g.id),
      id: g.id,
      name: g.name,
      rank: g.rank,
      archived: g.archived,
      color: g.color,
    })),
    sub_goals: c.subGoals.map((h) => ({ rank: h.rank, status: h.status, ...subGoals.get(h.id), id: h.id, goal: h.goal, name: h.name, archived: h.archived, created: h.created })),
  };
}

/** A result check as a `result_checks` row. */
export function checkToRow(c: ResultCheck): Values {
  return {
    id: c.uid,
    result: c.result,
    day: c.day,
    checked_at: c.checked_at,
    note: c.note,
    removed_at: c.removed_at,
  };
}

/**
 * The `result_checks` rows as checks; rows without a result or day are skipped. A row without an id
 * gets one made from its result, day and place among such rows, the same on every read, so it is
 * taken in once and the next rewrite of its day writes that id.
 */
export function checksFromRows(rows: Row[]): ResultCheck[] {
  const seen = new Map<string, number>();
  return rows.flatMap((r) => {
    let id = r.id?.trim() ?? "";
    if (!id) {
      const key = `sheet-${r.result?.trim()}-${isoDay(r.day)}`;
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      id = `${key}-${n}`;
    }
    const c = checkFromRow({ ...r, id });
    return c ? [c] : [];
  });
}

/** A `result_checks` row as a check (a new row id when the row has none); null without a result or day. */
export function checkFromRow(r: Row): ResultCheck | null {
  const result = r.result?.trim() ?? "";
  const day = isoDay(r.day);
  if (!result || !day) return null;
  return {
    uid: r.id?.trim() || newUid(),
    result,
    day,
    checked_at: r.checked_at ?? "",
    note: r.note ?? "",
    removed_at: r.removed_at ?? "",
  };
}

/** A row's cells in the tab's column order as the text Sheets would show, without trailing blanks, for comparing. */
export function cellsText(tab: Tab, row: Values): string[] {
  const text = TABS[tab].map((k) => {
    const c = row[k] ?? "";
    return typeof c === "boolean" ? (c ? "TRUE" : "FALSE") : String(c);
  });
  while (text.length && text[text.length - 1] === "") text.pop();
  return text;
}

/** Sort key for `result_checks` rows: day, then check time. */
export const checkOrder = (a: Values, b: Values) =>
  String(a.day ?? "").localeCompare(String(b.day ?? "")) || Date.parse(String(a.checked_at)) - Date.parse(String(b.checked_at)) || 0;
