// Service worker template; the build fills in the version and the file list.
// Offline-first: the app shell comes from the cache; a new build brings a new cache.
const CACHE = "stoa-__VERSION__";
const PRECACHE = __PRECACHE__;

// The built files the page `html` loads ("./assets/…"), which must all be in the precache.
const assetsOf = (html) => [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);

// Every file is fetched past the browser's HTTP cache: the host lets index.html be cached for 10 minutes,
// so after two quick deploys a cached page from the build before would name files the host no longer
// has (a white screen). If the page fetched still names files outside this build, the install fails and
// the worker before stays; the next check tries again.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache
          .addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })))
          .then(() => cache.match("./"))
          .then((shell) => shell.text())
          .then((html) => {
            const missing = assetsOf(html).filter((a) => !PRECACHE.includes(a));
            if (missing.length) throw new Error(`index.html is from another build: ${missing.join(", ")}`);
          })
          .catch((err) => caches.delete(CACHE).then(() => Promise.reject(err))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ignoreVary: module scripts are requested with an Origin header, the precache was filled without one,
// and a host that answers with "Vary: Origin" (vite preview does) would otherwise miss the cache offline.
const MATCH = { ignoreSearch: true, ignoreVary: true };

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    const shell = new URL("./", self.registration.scope).href;
    event.respondWith(caches.match(shell, MATCH).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, MATCH).then((hit) => hit || fetch(req)));
});
