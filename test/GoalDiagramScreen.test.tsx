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
  dirtyDays = async () => [];
}

const step = (o: Partial<Step>): Step => ({
  id: "s", subGoal: "job", milestone: "m1", order: 1, kind: "current", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", ...o,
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
  ],
  stepItems: [
    { id: "i1", step: "s2", day: "2026-12-02", label: "Acme", outcome: "Waiting" },
    { id: "i2", step: "s2", day: "2026-12-03", label: "Beta", outcome: "Rejected" },
  ],
};

describe("Goal diagram", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+01:00"));
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    const store = new FakeStore(config);
    const initial = await loadData(store as unknown as Store);
    act(() =>
      root.render(
        <StoaProvider store={store as unknown as Store} initial={initial}>
          <GoalDiagram areaId="career" goalId="job" />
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
    await act(() => vi.advanceTimersByTimeAsync(0));
  };
  const node = (label: string) => [...container.querySelectorAll<HTMLElement>(".node")].find((n) => n.textContent!.includes(label));
  const sheet = () => container.querySelector("[role=dialog]");

  it("shows the Next card, the nearest dated step under it and a node per step with state and counter only", () => {
    const card = container.querySelector(".next-card")!;
    expect(card.textContent).toContain("Call recruiter");
    expect(card.textContent).not.toContain("Zurich");
    expect(container.querySelector(".upcoming")!.textContent).toBe("Next date: Call recruiter, in 6 days");
    expect(container.querySelectorAll(".node")).toHaveLength(5);
    expect(node("Apply")!.textContent).toContain("2 / 24");
    expect(node("Apply")!.querySelector(".bar")).not.toBeNull();
    expect(node("Write CV")!.textContent).not.toContain("Rewrote");
    expect(container.textContent).toContain("Applied");
  });

  it("shows the steps chart with its range buttons but no breakdown list or eye", () => {
    expect(container.querySelector(".chart-card")).not.toBeNull();
    expect(container.querySelector(".breakdown")).toBeNull();
    expect(container.querySelector(".breakdown-head")).toBeNull();
    expect(container.querySelector(".row-action")).toBeNull();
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

  it("opens the detail of the Next card, of a done node and the known branches of a fog node", async () => {
    await click(container.querySelector(".next-card"));
    expect(sheet()!.textContent).toContain("Zurich");
    await click(sheet()!.querySelector("button.link"));
    expect(sheet()).toBeNull();
    await click(node("Write CV"));
    expect(sheet()!.textContent).toContain("Rewrote the CV");
    expect(sheet()!.textContent).toContain("2026-12-01");
    await click(sheet()!.querySelector("button.link"));
    await click(node("Onboarding"));
    expect(sheet()!.textContent).toContain("Remote start");
  });
});
