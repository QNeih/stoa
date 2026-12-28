import { addDays, parseLocalDate } from "./time";

export const monthOf = (day: string): string => day.slice(0, 7);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthGrid(month: string): (string | null)[] {
  const first = `${month}-01`;
  const blanksBeforeMonday = (parseLocalDate(first).getDay() + 6) % 7;
  const days: string[] = [];
  for (let day = first; monthOf(day) === month; day = addDays(day, 1)) days.push(day);
  return [...Array<null>(blanksBeforeMonday).fill(null), ...days];
}
