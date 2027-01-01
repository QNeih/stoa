import { isOpen } from "./goalDiagram";
import { firstAddress } from "./stepText";
import type { Step } from "./types";

export type AgentLook = "can take" | "prepared" | "stuck";

export const AGENT_LABEL: Record<AgentLook, string> = { "can take": "Can be prepared", prepared: "Result ready", stuck: "Needs your answer" };

const LINK = /https:\/\/\S+/;

export function agentLook(step: Step): AgentLook | null {
  return isOpen(step) && Object.hasOwn(AGENT_LABEL, step.agent) ? (step.agent as AgentLook) : null;
}

export function agentResult(step: Step): string {
  return step.agent === "prepared" || step.agent === "rated" ? firstAddress(step.agentNote) : "";
}

export function agentQuestion(step: Step): { text: string; link: string } | null {
  if (agentLook(step) !== "stuck") return null;
  return { text: step.agentNote.replace(LINK, "").trim(), link: firstAddress(step.agentNote) };
}
