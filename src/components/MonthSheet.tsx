import { useState } from "react";
import { monthTitle, shortDate } from "../format";
import { monthGrid, monthOf, shiftMonth } from "../month";
import { FollowingIcon, PreviousIcon } from "./Icons";
import { Sheet } from "./Sheet";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function MonthSheet({ day, today, onPick, onClose }: { day: string; today: string; onPick: (day: string) => void; onClose: () => void }) {
  const [month, setMonth] = useState(monthOf(day));
  return (
    <Sheet label="Pick a day" onClose={onClose}>
      {(close) => {
        const pick = (picked: string) => {
          onPick(picked);
          close();
        };
        return (
          <>
            <div className="month-head">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
                <PreviousIcon />
              </button>
              <h2 aria-live="polite">{monthTitle(month)}</h2>
              <button type="button" aria-label="Next month" disabled={month >= monthOf(today)} onClick={() => setMonth(shiftMonth(month, 1))}>
                <FollowingIcon />
              </button>
            </div>
            <div className="month-grid">
              {WEEKDAYS.map((name) => (
                <span key={name} className="month-weekday" aria-hidden="true">
                  {name}
                </span>
              ))}
              {monthGrid(month).map((d, i) =>
                d ? (
                  <button
                    key={d}
                    type="button"
                    className={d === today ? "month-day today" : "month-day"}
                    aria-label={shortDate(d)}
                    aria-current={d === today ? "date" : undefined}
                    aria-pressed={d === day}
                    disabled={d > today}
                    onClick={() => pick(d)}
                  >
                    {Number(d.slice(8))}
                  </button>
                ) : (
                  <span key={`blank-${i}`} />
                ),
              )}
            </div>
            <button type="button" className="month-today" onClick={() => pick(today)}>
              Today
            </button>
          </>
        );
      }}
    </Sheet>
  );
}
