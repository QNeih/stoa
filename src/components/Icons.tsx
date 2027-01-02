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
export const CloudOffIcon = () => <Cloud><path d="M3 3l18 18" /></Cloud>;

/** Tab icons: a rising chart (Goals), a loop (Routines) and a hammer (Builds). */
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

export const BuildsIcon = () => (
  <Icon size={22}>
    <path d="M15 12l-8.5 8.5a2.1 2.1 0 0 1-3-3L12 9" />
    <path d="M17.6 15L22 10.6" />
    <path d="M20.9 11.7l-1.3-1.3a2 2 0 0 1-.6-1.4V7.9l-2.3-2.3a6 6 0 0 0-4.2-1.8H9.4l.9.8a6.2 6.2 0 0 1 1.9 4.4v1.4l2 2h1.2a2 2 0 0 1 1.4.6l1.3 1.3" />
  </Icon>
);

export const HourglassIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M6 3h12M6 21h12" />
    <path d="M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />
  </Icon>
);

export const CrossIcon = () => (
  <Icon size={18}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

export const CheckIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);

export const LampIcon = () => (
  <Icon size={18}>
    <path d="M9 18h6M10 21.5h4" />
    <path d="M8.5 14.5A6.5 6.5 0 1 1 15.5 14.5c-.4.4-.5.9-.5 1.5H9c0-.6-.1-1.1-.5-1.5z" />
  </Icon>
);

export const SpecIcon = () => (
  <Icon size={18}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Icon>
);

export const PcIcon = () => (
  <Icon size={18}>
    <rect x="3" y="4" width="18" height="12.5" rx="2" />
    <path d="M12 16.5V20M8 20.5h8" />
  </Icon>
);

export const PullRequestIcon = () => (
  <Icon size={18}>
    <circle cx="6" cy="5.5" r="2.5" />
    <circle cx="6" cy="18.5" r="2.5" />
    <circle cx="18" cy="18.5" r="2.5" />
    <path d="M6 8v8M18 16V9a3 3 0 0 0-3-3h-4M13.5 3L10.5 6l3 3" />
  </Icon>
);

export const GripIcon = () => (
  <Icon size={18}>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
  </Icon>
);

export const OpenIcon = () => (
  <Icon size={18}>
    <circle cx="12" cy="12" r="8" />
  </Icon>
);

export const FlameIcon = () => (
  <Icon size={15}>
    <path d="M12 3c.5 3.5 6 6 6 11a6 6 0 0 1-12 0c0-2.5 1.2-4 2.5-5.5.3 1.7 1 2.5 2 3C10.3 8.5 10.5 5.5 12 3z" />
  </Icon>
);

export const ClockIcon = () => (
  <Icon size={15}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Icon>
);

export const NextIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 12h16M13 5l7 7-7 7" />
  </Icon>
);

export const ForkIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 2v8M12 10l-7 5v7M12 10l7 5v7" />
  </Icon>
);

export const CalendarIcon = () => (
  <Icon size={18}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 2.5v4M16 2.5v4" />
  </Icon>
);

export const PreviousIcon = () => (
  <Icon>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);

export const FollowingIcon = () => (
  <Icon>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);

export const HandIcon = () => (
  <Icon>
    <path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V11M13 10.5V6a1.5 1.5 0 0 1 3 0v6M16 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.7L3.6 14a1.5 1.5 0 0 1 2.4-1.8L7 13.5" />
  </Icon>
);

export const ResultIcon = () => (
  <Icon>
    <path d="M6 3h8l5 5v13H6zM14 3v5h5M9 14.5l2.2 2.2 4-4.4" />
  </Icon>
);

export const QuestionIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.7v.1" />
  </Icon>
);

export const LoopIcon = ({ size = 15 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M17 2l3 3-3 3" />
    <path d="M4 11V9a4 4 0 0 1 4-4h12" />
    <path d="M7 22l-3-3 3-3" />
    <path d="M20 13v2a4 4 0 0 1-4 4H4" />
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
