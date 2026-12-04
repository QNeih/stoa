// New versions: the service worker installs a new build in the background and takes over the page
// at once (sw.js), but the open page keeps running the old code until it reloads. This module notices
// that takeover so the app can offer a reload, and asks for a new build whenever the app comes back
// to the foreground, since a phone may keep the app open for days.

type Listener = () => void;
let ready = false;
const listeners = new Set<Listener>();

/** Whether a new version has taken over and a reload would show it. */
export const updateReady = () => ready;

/** Calls `listener` when `updateReady` changes; returns the unsubscribe. */
export function onUpdateReady(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Registers the service worker at `url` and watches for new versions. The first install of all takes
 * over a page that had no worker yet; that is not a new version, so it raises nothing.
 */
export async function watchForUpdates(sw: ServiceWorkerContainer, doc: Document, url: string): Promise<void> {
  const hadWorker = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    if (!hadWorker || ready) return;
    ready = true;
    listeners.forEach((l) => l());
  });
  const registration = await sw.register(url);
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "visible") registration.update().catch(() => undefined);
  });
}

/** For tests: forget a raised update. */
export function resetUpdateForTest(): void {
  ready = false;
  listeners.clear();
}
