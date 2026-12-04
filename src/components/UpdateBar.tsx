import { useSyncExternalStore } from "react";
import { onUpdateReady, updateReady } from "../update";

/** A bar at the top once a new version has taken over, with Reload to show it. Data is safe: it lives on the phone. */
export function UpdateBar() {
  const ready = useSyncExternalStore(onUpdateReady, updateReady);
  if (!ready) return null;
  return (
    <div className="toast update-bar" role="status">
      <span>New version ready</span>
      <button className="link" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
