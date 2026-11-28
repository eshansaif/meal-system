/* Smile Meals service worker.
 *
 * Deliberately small and safe:
 *  - makes the app installable and speeds up repeat visits by caching the
 *    static build files (JS / CSS / fonts / icons / logo) — they never change
 *    for a given URL, so cache-first is correct;
 *  - NEVER caches API responses or pages: they contain private meal, payment
 *    and salary-adjacent data and must always come fresh from the server
 *    (important on shared phones);
 *  - when the network is down, shows a friendly offline page instead of the
 *    browser's dinosaur.
 * Bump VERSION to force every phone to refresh the cached files.
 */
const VERSION = "v1";
const CACHE = "smile-static-" + VERSION;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png", "/brand/logo.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf("smile-") === 0 && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") === 0) return; // private data: always live

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  const isStatic =
    url.pathname.indexOf("/_next/static/") === 0 ||
    url.pathname.indexOf("/icons/") === 0 ||
    url.pathname.indexOf("/brand/") === 0;
  if (!isStatic) return;

  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
      )
    )
  );
});
