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
const VERSION = "v2";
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


/* ------------------------------------------------------------------------- *
 * Meal alarms (Web Push)
 * The server sends a small JSON message shortly before the cutoff. We show it
 * as a loud, sticky notification with two buttons so the employee can answer
 * without even opening the app. The notification SOUND is the phone's own
 * notification sound for this app (the employee picks any tone, including an
 * alarm tone, in Android Settings -> Apps -> Smile Meals -> Notifications).
 * ------------------------------------------------------------------------- */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "Smile Meals", body: event.data ? event.data.text() : "" };
  }
  const urgent = !!data.urgent;
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/favicon-48.png",
    tag: data.tag || "smile-meal",
    renotify: true, // every new alert on the same meal rings / vibrates again
    requireInteraction: true, // stays on screen until the employee reacts
    vibrate: urgent ? [400, 150, 400, 150, 800] : [250, 100, 250],
    timestamp: Date.now(),
    data: { url: data.url || "/dashboard", mealTypeId: data.mealTypeId || null },
    actions: data.mealTypeId
      ? [
          { action: "take", title: "✅ Yes, I'll take it" },
          { action: "skip", title: "✖ No" }
        ]
      : []
  };
  event.waitUntil(self.registration.showNotification(data.title || "Smile Meals", options));
});

function openApp(url) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if ("focus" in client) {
        if ("navigate" in client) {
          try {
            client.navigate(url);
          } catch (e) {
            /* ignore */
          }
        }
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  });
}

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  notification.close();

  if ((event.action === "take" || event.action === "skip") && data.mealTypeId) {
    const status = event.action === "take" ? "TAKING" : "NOT_TAKING";
    event.waitUntil(
      fetch("/api/meal-response", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealTypeId: data.mealTypeId, status: status })
      })
        .then((r) => r.json())
        .then((res) => {
          if (res && res.success) {
            return self.registration.showNotification(status === "TAKING" ? "✅ Marked as taking" : "Marked as not taking", {
              tag: (notification.tag || "meal") + "-done",
              icon: "/icons/icon-192.png",
              body: "Your answer is saved.",
              silent: true
            });
          }
          return openApp(data.url || "/dashboard"); // e.g. the login expired: let them answer in the app
        })
        .catch(() => openApp(data.url || "/dashboard"))
    );
    return;
  }
  event.waitUntil(openApp(data.url || "/dashboard"));
});
