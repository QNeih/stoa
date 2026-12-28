const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** ISO 8601 with the local offset and no milliseconds, e.g. 2026-11-22T21:05:00+01:00. */
export function isoLocal(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const abs = Math.abs(off);
  return (
    `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Parse YYYY-MM-DD as a local date at 00:00. */
export function parseLocalDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The day `n` calendar days after `day` (before it when `n` is negative), as YYYY-MM-DD. */
export function addDays(day: string, n: number): string {
  const d = parseLocalDate(day);
  d.setDate(d.getDate() + n);
  return localDate(d);
}

export const msUntilTomorrow = (now: Date): number => parseLocalDate(addDays(localDate(now), 1)).getTime() - now.getTime();

/** Whole calendar days from day `a` to day `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const ms = parseLocalDate(b).getTime() - parseLocalDate(a).getTime();
  return Math.round(ms / 86_400_000);
}
