// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { onUpdateReady, resetUpdateForTest, updateReady, watchForUpdates } from "../src/update";

/** A service worker container that only knows what update.ts uses. */
function fakeContainer(controlled: boolean) {
  const target = new EventTarget();
  const update = vi.fn(async () => undefined);
  const sw = {
    controller: controlled ? {} : null,
    addEventListener: target.addEventListener.bind(target),
    register: vi.fn(async () => ({ update })),
  };
  return { sw: sw as unknown as ServiceWorkerContainer, takeOver: () => target.dispatchEvent(new Event("controllerchange")), update };
}

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("new versions", () => {
  afterEach(resetUpdateForTest);

  it("are offered once a new worker takes over a page that already had one", async () => {
    const f = fakeContainer(true);
    const seen = vi.fn();
    onUpdateReady(seen);
    await watchForUpdates(f.sw, document, "./sw.js");
    expect(updateReady()).toBe(false);
    f.takeOver();
    expect(updateReady()).toBe(true);
    expect(seen).toHaveBeenCalledOnce();
  });

  it("are not offered on the very first install", async () => {
    const f = fakeContainer(false);
    await watchForUpdates(f.sw, document, "./sw.js");
    f.takeOver();
    expect(updateReady()).toBe(false);
  });

  it("are looked for each time the app comes back to the foreground", async () => {
    const f = fakeContainer(true);
    await watchForUpdates(f.sw, document, "./sw.js");
    setVisibility("hidden");
    expect(f.update).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(f.update).toHaveBeenCalledOnce();
  });
});
