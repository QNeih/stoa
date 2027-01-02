import { describe, expect, it } from "vitest";
import { agentLook, agentQuestion, agentResult } from "../src/agent";
import type { Step } from "../src/types";

const step = (o: Partial<Step>): Step => ({
  id: "s", subGoal: "job", milestone: "", order: 1, kind: "next", label: "L", detail: "", done: "", target: null, result: "", branches: [], date: "", agent: "", agentNote: "", waitingFor: "", waitingSince: "", ...o,
});

describe("what an assistant did with a step", () => {
  it("shows a look only for an open step that can be prepared, is prepared or is stuck", () => {
    expect(["can take", "prepared", "stuck", "working", "rated", "mine", "", "toString"].map((agent) => agentLook(step({ agent })))).toEqual(["can take", "prepared", "stuck", null, null, null, null, null]);
    expect(agentLook(step({ agent: "prepared", done: "2027-01-02" }))).toBeNull();
  });

  it("links a prepared or rated result, and only over https", () => {
    expect(agentResult(step({ agent: "prepared", agentNote: "https://claude.ai/artifact/a" }))).toBe("https://claude.ai/artifact/a");
    expect(agentResult(step({ agent: "rated", kind: "done", agentNote: "https://claude.ai/artifact/a" }))).toBe("https://claude.ai/artifact/a");
    expect(agentResult(step({ agent: "prepared", agentNote: "javascript:alert(1)" }))).toBe("");
    expect(agentResult(step({ agent: "working", agentNote: "https://claude.ai/code/x" }))).toBe("");
  });

  it("leaves the full stop after a result's address out of the link", () => {
    expect(agentResult(step({ agent: "prepared", agentNote: "Draft is here: https://example.com/result." }))).toBe("https://example.com/result");
  });

  it("splits a stuck step's note into the question and the link to answer it", () => {
    expect(agentQuestion(step({ agent: "stuck", agentNote: "Which account? https://claude.ai/code/x" }))).toEqual({ text: "Which account?", link: "https://claude.ai/code/x" });
    expect(agentQuestion(step({ agent: "prepared", agentNote: "x" }))).toBeNull();
  });

  it("reads a step stored on the phone before these columns existed", () => {
    const { agent: _a, agentNote: _n, ...old } = step({});
    expect(agentLook(old as Step)).toBeNull();
    expect(agentResult(old as Step)).toBe("");
  });
});
