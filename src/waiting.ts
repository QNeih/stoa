import { shortDate } from "./format";
import { isOpen } from "./goalModel";
import { localDate, parseLocalDate } from "./time";
import type { Step } from "./types";

export interface Waiting {
  text: string;
  sinceText: string;
}

const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && localDate(parseLocalDate(day)) === day;

export function waiting(step: Step): Waiting | null {
  if (!isOpen(step) || !step.waitingFor) return null;
  const text = `Waits for ${step.waitingFor}`;
  return { text, sinceText: isDay(step.waitingSince) ? `${text}, since ${shortDate(step.waitingSince)}` : text };
}
