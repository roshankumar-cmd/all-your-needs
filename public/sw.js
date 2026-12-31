const CACHE_NAME = "ayn-shell-v4";

const STATIC_ASSET_PREFIXES = [
  "/_next/static/",
  "/icon",
  "/apple-touch-icon",
  "/og-image",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Only intercept immutable/static assets (cache-first).
// Let page navigations and Next.js App Router _rsc/prefetch requests bypass the
// Service Worker completely so tab switching never stalls on SW wake-up or cache writes.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.mode === "navigate") return;
  if (req.headers.get("RSC") === "1" || req.headers.get("Next-Router-Prefetch") === "1") {
    return;
  }

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has("_rsc")) return;

  const isStaticAsset = STATIC_ASSET_PREFIXES.some((prefix) =>
    url.pathname.startsWith(prefix)
  );
  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

// ----------------------------------------------------------------------------
// Web Push Notification Handler
// ----------------------------------------------------------------------------
self.addEventListener("push", (event) => {
  let payload = {
    title: "All Your Needs",
    body: "You have a new academic notification.",
    url: "/",
    tag: "ayn-notification",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title : payload.title,
        body: typeof parsed.body === "string" ? parsed.body : "",
        url: typeof parsed.url === "string" && parsed.url.trim() ? parsed.url : "/",
        tag: typeof parsed.tag === "string" && parsed.tag.trim() ? parsed.tag : payload.tag,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png?v=2",
      badge: "/icon-192.png?v=2",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const resolvedUrl = new URL(targetUrl, self.location.origin).href;
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client && client.url !== resolvedUrl) {
              return client.navigate(resolvedUrl).then(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(resolvedUrl);
      })
  );
});
