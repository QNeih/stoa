import type { ReactNode } from "react";
import { OUTCOME_LABELS, outcomeState } from "../outcome";

/** A 24×24 line icon in the current text colour; decorative, so the button or text beside it names it. */
function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="glyph"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PenIcon = () => (
  <Icon>
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    <path d="M14.5 5.5l3 3" />
  </Icon>
);

export const ArchiveIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="5" rx="1" />
    <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9" />
    <path d="M10 13h4" />
  </Icon>
);

/** Chart types: bars side by side, stacked bars, lines. */
export const GroupedBarsIcon = () => (
  <Icon size={18}>
    <path d="M4 20V10M8 20V6M14 20V12M18 20V8" />
  </Icon>
);

export const StackedBarsIcon = () => (
  <Icon size={18}>
    <rect x="5" y="11" width="5" height="9" rx="1" />
    <rect x="14" y="5" width="5" height="15" rx="1" />
    <path d="M5 15h5M14 11h5" />
  </Icon>
);

export const LinesIcon = () => (
  <Icon size={18}>
    <path d="M3 17l5-5 4 3 9-9" />
    <path d="M3 20l6-3 5 1 7-5" />
  </Icon>
);

/** Shown in the chart / hidden from it. */
export const EyeIcon = () => (
  <Icon>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);

export const EyeOffIcon = () => (
  <Icon>
    <path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    <path d="M3 3l18 18" />
  </Icon>
);

/** A cloud: the sync state in the top bar, with a tick (synced), arrows (syncing), a dot (to sync) or a cross (issue). */
const Cloud = ({ children }: { children?: ReactNode }) => (
  <Icon>
    <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5z" />
    {children}
  </Icon>
);

export const CloudDoneIcon = () => <Cloud><path d="M9.5 13.5l2 2 3.5-3.5" /></Cloud>;
export const CloudSyncIcon = () => <Cloud><path d="M9.5 12.5a2.5 2.5 0 0 1 4.5-1M14.5 14a2.5 2.5 0 0 1-4.5 1" /></Cloud>;
export const CloudPendingIcon = () => <Cloud><path d="M12 11v3" /><path d="M12 16.5h.01" /></Cloud>;
export const CloudIssueIcon = () => <Cloud><path d="M10 11.5l4 4M14 11.5l-4 4" /></Cloud>;

export const GearIcon = () => (
  <Icon size={22}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Icon>
);

/** Tab icons: a rising chart (Goals) and a loop (Routines). */
export const TrendIcon = () => (
  <Icon size={22}>
    <path d="M3 3v18h18" />
    <path d="M7 15l4-4 3 3 6-6" />
    <path d="M15 8h5v5" />
  </Icon>
);

export const RepeatIcon = () => (
  <Icon size={22}>
    <path d="M17 2l3 3-3 3" />
    <path d="M4 11V9a4 4 0 0 1 4-4h12" />
    <path d="M7 22l-3-3 3-3" />
    <path d="M20 13v2a4 4 0 0 1-4 4H4" />
  </Icon>
);

export const HourglassIcon = () => (
  <Icon size={18}>
    <path d="M6 3h12M6 21h12" />
    <path d="M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />
  </Icon>
);

export const CrossIcon = () => (
  <Icon size={18}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon size={18}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);

export function OutcomeIcon({ outcome }: { outcome: string }) {
  const state = outcomeState(outcome);
  if (!state) return outcome ? <span className="muted">{outcome}</span> : null;
  const glyph = state === "waiting" ? <HourglassIcon /> : state === "rejected" ? <CrossIcon /> : <CheckIcon />;
  return (
    <span className={`outcome ${state}`} role="img" aria-label={OUTCOME_LABELS[state]}>
      {glyph}
    </span>
  );
}
