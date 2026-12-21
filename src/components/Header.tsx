import type { ReactNode } from "react";
import { useStoa } from "../state";
import { CloudDoneIcon, CloudIssueIcon, CloudOffIcon, CloudPendingIcon, CloudSyncIcon } from "./Icons";

export function Header({ title, children }: { title: string; children?: ReactNode }) {
  const { syncing, account, signInNeeded, syncStatus, pending } = useStoa();
  const issue = !!account && !!syncStatus && !syncStatus.ok;
  const state = !account ? "Not signed in"
    : signInNeeded && !syncing ? "Sign in again"
    : syncing ? "Syncing…"
    : issue ? "Sync issue"
    : pending ? `${pending} to sync`
    : "Synced";
  const icon = !account ? <CloudOffIcon />
    : signInNeeded && !syncing ? <CloudIssueIcon />
    : syncing ? <CloudSyncIcon />
    : issue ? <CloudIssueIcon />
    : pending ? <CloudPendingIcon />
    : <CloudDoneIcon />;
  const warn = (signInNeeded && !syncing) || issue;
  return (
    <header className="top">
      <h1>{title}</h1>
      {children}
      <a href="#/settings" className={warn ? "sync-badge warn" : "sync-badge"} aria-label={`Settings, ${state}`} title={state}>
        {icon}
        {account && !syncing && !warn && pending > 0 && <span aria-hidden="true">{pending}</span>}
      </a>
    </header>
  );
}
