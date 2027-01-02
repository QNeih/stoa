// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../src/db";
import { GoalDiagram } from "../src/screens/GoalDiagram";
import { StoaProvider, loadData } from "../src/state";
import type { Config, Step } from "../src/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeStore {
  constructor(public config: Config) {}
  getConfig = async () => this.config;
  setConfig = async (c: Config) => void (this.config = c);
  isConfigDirty = async () => false;
  allChecks = async () => [];
  getAccount = async () => null;
  getSyncStatus = async () => null;
  getGithubToken = async () => "";
  getBuilds = async () => null;
  getBuildOrder = async () => [];
  dirtyDays = async () => [];
}

const step = (o: Partial<Step>): Step => ({
  id: "s", subGoal: "job", milestone: "m1", order: 1, kind: "current", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "", ...o,
});

const config: Config = {
  goals: [{ id: "career", name: "Career", rank: 1, archived: false, color: "lavender" }],
  subGoals: [{ id: "job", goal: "career", name: "New job", archived: false, created: "", rank: 1, status: "active" }],
  results: [],
  milestones: [
    { id: "m1", subGoal: "job", name: "Applied", planned: "2027-01-01", forecast: "2027-01-15", done: "", gate: "Interview or not?", result: "" },
  ],
  steps: [
    step({ id: "s1", order: 1, kind: "done", label: "Write CV", detail: "Rewrote the CV", done: "2026-12-01" }),
    step({ id: "s2", order: 2, kind: "repeat", label: "Apply", target: 24, detail: "Send applications" }),
    step({ id: "s3", order: 3, kind: "next", label: "Call recruiter", detail: "Ask about the Zurich role", date: "2026-12-21" }),
    step({ id: "s4", order: 4, kind: "decision", label: "Take offer", detail: "An offer arrives", branches: ["Accept", "Negotiate"] }),
    step({ id: "s5", order: 5, kind: "fog", label: "Onboarding", branches: ["Remote start"] }),
    step({ id: "s6", order: 6, label: "Ask around", agent: "prepared", agentNote: "https://claude.ai/artifact/abc" }),
    step({ id: "s7", order: 7, label: "Far away", date: "2027-03-01", agent: "stuck", agentNote: "Which city? https://claude.ai/code/s1" }),
    step({ id: "s8", order: 8, label: "Passed", date: "2026-12-10" }),
    step({ id: "s9", order: 9, kind: "decision", label: "Chose city", done: "2026-12-05" }),
    step({ id: "s10", order: 10, label: "Read page", detail: "Page written: https://www.example.com/page. Left: check it." }),
    step({ id: "s11", order: 11, label: "Rate draft", agent: "prepared", agentNote: "https://claude.ai/artifact/r", detail: "Compare with the [Tech overview](https://example.com/tech)" }),
    step({ id: "s12", order: 12, kind: "done", label: "Sent draft", done: "2026-12-06", agent: "rated", agentNote: "https://claude.ai/artifact/r", detail: "https://claude.ai/artifact/r" }),
    step({ id: "s13", order: 13, kind: "repeat", label: "Collect letters", target: 12, date: "2026-12-20", waitingFor: "Frank", waitingSince: "2026-11-30" }),
    step({ id: "s14", order: 14, label: "Sign form", waitingFor: "Grace", waitingSince: "soon" }),
  ],
  stepItems: [
    { id: "i1", step: "s2", day: "2026-12-02", label: "Acme", outcome: "Waiting" },
    { id: "i2", step: "s2", day: "2026-12-03", label: "Beta", outcome: "Rejected" },
  ],
};

describe("Goal diagram", () => {
  let container: HTMLDivElement;
  let root: Root;

  let scrolled: Element[];

  beforeEach(async () => {
    scrolled = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    const store = new FakeStore(config);
    const initial = await loadData(store as unknown as Store);
    act(() =>
      root.render(
        <StoaProvider store={store as unknown as Store} initial={initial}>
          <GoalDiagram goalId="job" />
        </StoaProvider>,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const click = async (el: Element | null | undefined) => {
    act(() => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await act(async () => undefined);
  };
  const node = (label: string) => [...container.querySelectorAll<HTMLElement>(".node")].find((n) => n.textContent!.includes(label));
  const sheet = () => container.querySelector("[role=dialog]");

  const settle = async () => {
    await act(() => new Promise<void>((r) => setTimeout(r, 20)));
  };
  const touch = (type: string, y: number, target: Element = sheet()!) =>
    act(() => {
      const e = new Event(type, { bubbles: true });
      Object.defineProperty(e, "touches", { value: type === "touchend" ? [] : [{ clientY: y }] });
      target.dispatchEvent(e);
    });

  it("has no Next card, no next-date line and no chart, and a node per step with its counter", () => {
    expect(container.querySelector(".next-card")).toBeNull();
    expect(container.querySelector(".upcoming")).toBeNull();
    expect(container.querySelector("svg.time-chart")).toBeNull();
    expect(container.querySelectorAll(".node")).toHaveLength(14);
    expect(node("Apply")!.textContent).toContain("2 / 24");
    expect(node("Apply")!.querySelector(".bar")).not.toBeNull();
    expect(node("Write CV")!.textContent).not.toContain("Rewrote");
    expect(node("Call recruiter")!.textContent).toContain("in 6 days");
  });

  it("marks the first open step that is not fog as Now and opens scrolled to it", () => {
    const now = container.querySelectorAll(".node.now");
    expect(now).toHaveLength(1);
    expect(now[0].textContent).toContain("Apply");
    expect(now[0].getAttribute("aria-label")).toBe("Apply, Now, Repeat, 2 / 24");
    expect(scrolled).toEqual([now[0]]);
  });

  it("keeps a waiting step in its place, with an hourglass in its dot and for whom it waits", () => {
    const labels = [...container.querySelectorAll(".node-label")].map((n) => n.textContent);
    expect(labels.slice(-2)).toEqual(["Collect letters", "Sign form"]);
    const waits = node("Collect letters")!;
    expect(waits.querySelector(".node-count")!.textContent).toBe("0 / 12 · Waits for Frank · in 5 days");
    expect(waits.querySelector(".bar")).not.toBeNull();
    expect(waits.querySelector(".calendar-page")).not.toBeNull();
    expect(waits.getAttribute("aria-label")).toBe("Collect letters, Repeat, 0 / 12 · Waits for Frank · in 5 days, 20 Dec");
    expect(node("Sign form")!.getAttribute("aria-label")).toBe("Sign form, Open, Waits for Grace");
    const dot = (label: string) => node(label)!.parentElement!.querySelector(".step-dot svg")?.innerHTML;
    expect(dot("Sign form")).toBeTruthy();
    expect(dot("Collect letters")).toBe(dot("Sign form"));
    expect(dot("Collect letters")).not.toBe(dot("Apply"));
  });

  it("says in a waiting step's sheet for whom it waits, and since when if that is a date", async () => {
    await click(node("Collect letters"));
    expect(sheet()!.querySelector("h2 + p")!.textContent).toBe("Waits for Frank, since 30 Nov");
    await click(container.querySelector(".sheet-backdrop"));
    await settle();
    await click(node("Sign form"));
    expect(sheet()!.querySelector("h2 + p")!.textContent).toBe("Waits for Grace");
  });

  it("shows a milestone's planned date, and the later forecast after an arrow in red", () => {
    const date = container.querySelector(".milestone .late")!;
    expect(date.textContent).toBe("1 Jan → 15 Jan");
  });

  it("marks a prepared step on its card and opens the result from its sheet in a new tab", async () => {
    expect(node("Ask around")!.getAttribute("aria-label")).toContain("Result ready");
    expect(container.querySelectorAll(".agent")).toHaveLength(3);
    await click(node("Ask around"));
    const link = sheet()!.querySelector<HTMLAnchorElement>("a.agent-link")!;
    expect(link.textContent).toContain("Open result");
    expect([link.href, link.target, link.rel]).toEqual(["https://claude.ai/artifact/abc", "_blank", "noopener noreferrer"]);
  });

  it("shows a stuck step's question with a link to answer it", async () => {
    await click(node("Far away"));
    expect(sheet()!.textContent).toContain("Which city?");
    expect(sheet()!.querySelector<HTMLAnchorElement>("a.agent-link")!.href).toBe("https://claude.ai/code/s1");
  });

  it("turns a link in a step's text into a button that opens a new tab, and leaves no address in the text", async () => {
    await click(node("Read page"));
    const link = sheet()!.querySelector<HTMLAnchorElement>("a.agent-link")!;
    expect(link.textContent).toBe("Open page · example.com");
    expect([link.href, link.target, link.rel]).toEqual(["https://www.example.com/page", "_blank", "noopener noreferrer"]);
    expect(sheet()!.textContent).toContain("Page written. Left: check it.");
    expect(sheet()!.textContent).not.toContain("https://");
  });

  it("shows Open result before the links of the text, and one button when both open the same address", async () => {
    const buttons = () => [...sheet()!.querySelectorAll("a.agent-link")].map((a) => a.textContent);
    await click(node("Rate draft"));
    expect(buttons()).toEqual(["Open result", "Tech overview"]);
    await click(container.querySelector(".sheet-backdrop"));
    await settle();
    await click(node("Sent draft"));
    expect(buttons()).toEqual(["Open result"]);
    expect(sheet()!.querySelector(".step-text")).toBeNull();
  });

  it("opens each repeat item with its date and outcome from a tap on the repeat node", async () => {
    await click(node("Apply"));
    expect(sheet()!.textContent).toContain("Acme");
    expect(sheet()!.textContent).toContain("2026-12-03");
  });

  it("shows each outcome as an icon with its state as accessible name, and unknown outcomes as text", async () => {
    await click(node("Apply"));
    const names = [...sheet()!.querySelectorAll("[role=img]")].map((e) => e.getAttribute("aria-label"));
    expect(names).toEqual(["Waiting", "Rejected"]);
    expect(sheet()!.querySelector(".outcome.waiting")).not.toBeNull();
    expect(sheet()!.querySelector(".outcome.rejected")).not.toBeNull();
  });

  it("opens the question, trigger and branches of a decision node", async () => {
    await click(node("Take offer"));
    expect(sheet()!.textContent).toContain("Interview or not?");
    expect(sheet()!.textContent).toContain("An offer arrives");
    expect(sheet()!.textContent).toContain("Negotiate");
  });

  it("opens the detail of a done node and the known branches of a fog node, with a grab handle and no Close link", async () => {
    await click(node("Write CV"));
    expect(sheet()!.textContent).toContain("Rewrote the CV");
    expect(sheet()!.textContent).toContain("2026-12-01");
    expect(sheet()!.querySelector(".grab")).not.toBeNull();
    expect(sheet()!.querySelector("button.link")).toBeNull();
    await click(container.querySelector(".sheet-backdrop"));
    await settle();
    await click(node("Onboarding"));
    expect(sheet()!.textContent).toContain("Remote start");
  });

  it("closes the sheet on a tap on the backdrop but not on a tap inside it", async () => {
    await click(node("Take offer"));
    await click(sheet()!.querySelector("h2"));
    expect(sheet()).not.toBeNull();
    await click(container.querySelector(".sheet-backdrop"));
    await settle();
    expect(sheet()).toBeNull();
  });

  it("closes the sheet on a swipe down past the threshold, and not on a short one", async () => {
    await click(node("Take offer"));
    touch("touchstart", 100);
    touch("touchmove", 140);
    touch("touchend", 0);
    await settle();
    expect(sheet()).not.toBeNull();
    touch("touchstart", 100);
    touch("touchmove", 300);
    touch("touchend", 0);
    await settle();
    expect(sheet()).toBeNull();
  });

  it("closes the sheet on the phone's back gesture, since opening it pushed a history entry", async () => {
    const before = history.state;
    await click(node("Take offer"));
    expect(history.state).toMatchObject({ stoaSheet: true });
    history.back();
    await settle();
    expect(sheet()).toBeNull();
    expect(history.state).toEqual(before);
  });

  it("names each step's state for a screen reader and shows it as an icon in the dot, empty for Open and Fog", () => {
    const drawn = (label: string) => node(label)!.parentElement!.querySelector(".step-dot svg")?.innerHTML;
    const states = { "Write CV": "Done", Apply: "Repeat", "Call recruiter": "Next", "Take offer": "Decision", "Ask around": "Open", Onboarding: "Fog" };
    for (const [label, state] of Object.entries(states)) expect(node(label)!.getAttribute("aria-label")!.split(", ")).toContain(state);
    const icons = ["Write CV", "Apply", "Call recruiter", "Take offer"].map(drawn);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(4);
    expect(drawn("Ask around")).toBeUndefined();
    expect(drawn("Onboarding")).toBeUndefined();
  });

  it("shows the calendar page on open dated steps only, and the time bar from 30 days before the date to the day itself", () => {
    const page = (label: string) => node(label)!.querySelector(".calendar-page")?.textContent;
    const bar = (label: string) => node(label)!.querySelector<HTMLElement>(".time-bar span")?.style.width;
    expect(page("Call recruiter")).toBe("Dec21");
    expect(bar("Call recruiter")).toBe("20%");
    expect(page("Far away")).toBe("Mar1");
    expect(bar("Far away")).toBeUndefined();
    expect(page("Passed")).toBe("Dec10");
    expect(bar("Passed")).toBeUndefined();
    expect(node("Passed")!.querySelector(".node-line")).toBeNull();
    expect(page("Take offer")).toBeUndefined();
    expect(page("Write CV")).toBeUndefined();
    expect(bar("Write CV")).toBeUndefined();
    expect(node("Write CV")!.querySelector(".node-line")!.textContent).toBe("1 Dec");
  });

  it("closes the sheet on a swipe or wheel scroll outside it and gives back its history entry once", async () => {
    const before = history.state;
    const back = vi.spyOn(history, "back");
    const backdrop = () => container.querySelector(".sheet-backdrop")!;
    await click(node("Take offer"));
    touch("touchstart", 300, backdrop());
    touch("touchmove", 280, backdrop());
    touch("touchmove", 240, backdrop());
    await settle();
    expect(sheet()).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
    expect(history.state).toEqual(before);
    await click(node("Take offer"));
    act(() => void backdrop().dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 })));
    await settle();
    expect(sheet()).toBeNull();
    expect(history.state).toEqual(before);
    back.mockRestore();
  });

  it("shows a step with a done date as Done on its card and in its sheet, whatever its kind", async () => {
    expect(node("Chose city")!.getAttribute("aria-label")).toBe("Chose city, Done, 5 Dec");
    await click(node("Chose city"));
    expect(sheet()!.textContent).toContain("Done 2026-12-05");
    expect(sheet()!.textContent).not.toContain("Interview or not?");
  });

  it("keeps the sheet open on a scroll inside it", async () => {
    await click(node("Take offer"));
    touch("touchstart", 300);
    touch("touchmove", 200);
    touch("touchend", 0);
    act(() => void sheet()!.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 })));
    await settle();
    expect(sheet()).not.toBeNull();
  });
});
