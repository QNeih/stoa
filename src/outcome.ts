export type OutcomeState = "waiting" | "rejected" | "success";

const STATES: Record<string, OutcomeState> = {
  waiting: "waiting",
  rejected: "rejected",
  success: "success",
  interview: "success",
  accepted: "success",
  offer: "success",
};

export const OUTCOME_LABELS: Record<OutcomeState, string> = { waiting: "Waiting", rejected: "Rejected", success: "Success" };

export function outcomeState(outcome: string): OutcomeState | null {
  return STATES[outcome.trim().toLowerCase()] ?? null;
}
