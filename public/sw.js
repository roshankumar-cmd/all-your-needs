const CACHE_NAME = "ayn-shell-v3";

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
