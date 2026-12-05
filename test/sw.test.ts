import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const PRECACHE = ["./", "./assets/index-new.js", "./assets/index-new.css"];

/** Runs the service worker template's install against a host serving `index` as index.html. */
async function install(index: string) {
  const stores = new Map<string, Map<string, string>>();
  const requests: { url: string; cache: string }[] = [];
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, string>();
      stores.set(name, store);
      return {
        addAll: async (reqs: { url: string; cache: string }[]) => {
          for (const r of reqs) {
            requests.push(r);
            store.set(r.url, r.url === "./" ? index : "file");
          }
        },
        match: async (url: string) => ({ text: async () => store.get(url) ?? "" }),
      };
    },
    delete: async (name: string) => stores.delete(name),
  };
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn), skipWaiting: vi.fn() };
  class FakeRequest {
    constructor(public url: string, init: { cache: string }) {
      this.cache = init.cache;
    }
    cache: string;
  }
  const source = readFileSync("sw/sw.js", "utf8").replace("__VERSION__", "v2").replace("__PRECACHE__", JSON.stringify(PRECACHE));
  new Function("self", "caches", "Request", source)(self, caches, FakeRequest);
  let done!: Promise<unknown>;
  handlers.install({ waitUntil: (p: Promise<unknown>) => (done = p) });
  const result = await done.then(() => "installed", (e: Error) => e.message);
  return { result, requests, cached: stores.has("stoa-v2"), skipWaiting: self.skipWaiting };
}

describe("service worker install", () => {
  it("fetches every file past the HTTP cache and takes over when the page matches the build", async () => {
    const run = await install('<script src="./assets/index-new.js"></script><link href="./assets/index-new.css">');
    expect(run.result).toBe("installed");
    expect(run.requests.map((r) => r.cache)).toEqual(["reload", "reload", "reload"]);
    expect(run.skipWaiting).toHaveBeenCalled();
  });

  it("fails and drops its cache when the page fetched is from another build, so the worker before stays", async () => {
    const run = await install('<script src="./assets/index-old.js"></script>');
    expect(run.result).toContain("./assets/index-old.js");
    expect(run.cached).toBe(false);
    expect(run.skipWaiting).not.toHaveBeenCalled();
  });
});
