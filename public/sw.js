// public/sw.js
// Auth-safe Service Worker caching only immutable static assets and serving /offline fallback.
// Strictly bypasses all mutations and authenticated/transactional routes (/api, /auth, /admin, /chef, /checkout, /orders).

const CACHE_NAME = "marketplace-static-v1";
const OFFLINE_URL = "/offline";
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/assets/brand/icon.svg",
  "/assets/brand/logo.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];

const BYPASSED_EXACT_AND_PREFIXES = [
  "/api/",
  "/auth/",
  "/admin",
  "/chef",
  "/checkout",
  "/orders",
  "/subscriptions",
  "/partner/apply",
  "/addresses",
  "/account",
  "/profile",
];

function isBypassedPath(pathname) {
  for (const prefix of BYPASSED_EXACT_AND_PREFIXES) {
    if (prefix.endsWith("/")) {
      if (pathname === prefix.slice(0, -1) || pathname.startsWith(prefix)) {
        return true;
      }
    } else if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/assets/brand/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/favicon.ico"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(PRECACHE_ASSETS.map((assetUrl) => cache.add(assetUrl).catch(() => undefined)))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  if (isBypassedPath(requestUrl.pathname)) {
    return;
  }

  if (isStaticAssetPath(requestUrl.pathname)) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const networkFetch = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
              const copy = networkResponse.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse || Response.error());

        return cachedResponse || networkFetch;
      })
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlineFallback = await caches.match(OFFLINE_URL);
        return offlineFallback || Response.error();
      })
    );
  }
});
