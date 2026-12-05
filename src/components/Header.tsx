import type { ReactNode } from "react";
import { useStoa } from "../state";
import { CloudDoneIcon, CloudIssueIcon, CloudPendingIcon, CloudSyncIcon, GearIcon } from "./Icons";

/**
 * Screen title with the sync state as a cloud icon and the Settings gear on the right; the icon's name
 * says the state, a count of changes to sync stands beside it, and it turns into a sign-in button when
 * one is needed.
 */
export function Header({ title, children }: { title: string; children?: ReactNode }) {
  const { syncing, account, signInNeeded, signIn, syncStatus, pending } = useStoa();
  const issue = !!account && !!syncStatus && !syncStatus.ok;
  const badge = syncing ? "Syncing…"
    : issue ? "Sync issue"
    : pending ? `${pending} to sync`
    : "Synced";
  return (
    <header className="top">
      <h1>{title}</h1>
      {children}
      {!account ? (
        <button className="sync-badge link" onClick={() => (location.hash = "#/settings")}>
          Sign in
        </button>
      ) : signInNeeded && !syncing ? (
        <button className="sync-badge link warn" onClick={() => void signIn()}>
          Sign in again
        </button>
      ) : (
        <span className={issue ? "sync-badge warn" : "sync-badge"} role="img" aria-label={badge} title={badge}>
          {syncing ? <CloudSyncIcon /> : issue ? <CloudIssueIcon /> : pending ? <CloudPendingIcon /> : <CloudDoneIcon />}
          {!syncing && !issue && pending > 0 && <span aria-hidden="true">{pending}</span>}
        </span>
      )}
      <a className="gear" href="#/settings" aria-label="Settings">
        <GearIcon />
      </a>
    </header>
  );
}
