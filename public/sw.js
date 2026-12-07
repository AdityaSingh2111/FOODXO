// public/sw.js
// Auth-safe Service Worker handling static cache v2, network-only user routes, and VAPID push alerts.

const CACHE_NAME = "marketplace-static-v2";
const OFFLINE_URL = "/offline";
const DEFAULT_NOTIFICATION_PATH = "/notifications";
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
  "/settings",
  "/notifications",
  "/support",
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

function isImmutableNextAsset(pathname) {
  return pathname.startsWith("/_next/static/");
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/assets/brand/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/splash/") ||
    pathname.startsWith("/images/meals/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/favicon.ico"
  );
}

function sanitizeSafeActionPath(rawPath) {
  if (typeof rawPath !== "string") return DEFAULT_NOTIFICATION_PATH;
  const trimmed = rawPath.trim();
  if (trimmed === "/") return "/";
  if (/^\/(?!\/|\\)/.test(trimmed) && trimmed.length <= 250) {
    return trimmed;
  }
  return DEFAULT_NOTIFICATION_PATH;
}

function parsePushPayload(event) {
  const fallback = {
    title: "New notification",
    body: "Tap to view your latest update.",
    actionUrl: DEFAULT_NOTIFICATION_PATH,
    tag: undefined,
    urgent: false,
  };
  if (!event || !event.data) return fallback;

  try {
    const parsed = event.data.json();
    if (!parsed || typeof parsed !== "object") return fallback;
    return {
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : fallback.title,
      body: typeof parsed.body === "string" ? parsed.body.trim() : fallback.body,
      actionUrl: sanitizeSafeActionPath(parsed.actionUrl),
      tag: typeof parsed.tag === "string" && parsed.tag.trim() ? parsed.tag.trim() : undefined,
      urgent: parsed.urgent === true,
    };
  } catch {
    try {
      const rawText = event.data.text();
      return {
        ...fallback,
        body:
          typeof rawText === "string" && rawText.trim()
            ? rawText.trim().slice(0, 300)
            : fallback.body,
      };
    } catch {
      return fallback;
    }
  }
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
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (isBypassedPath(requestUrl.pathname)) return;

  if (isImmutableNextAsset(requestUrl.pathname)) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
              const copy = networkResponse.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => Response.error());
      })
    );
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

self.addEventListener("push", (event) => {
  const data = parsePushPayload(event);
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      vibrate: data.urgent ? [200, 100, 200] : [120, 60, 120],
      tag: data.tag,
      renotify: Boolean(data.urgent && data.tag),
      data: { actionUrl: data.actionUrl },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const safePath = sanitizeSafeActionPath(event.notification?.data?.actionUrl);
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          if ("navigate" in client && client.url !== targetUrl) {
            return client
              .navigate(targetUrl)
              .then((navigated) => (navigated ? navigated.focus() : client.focus()));
          }
          return client.focus();
        }
      }
      if ("openWindow" in self.clients) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
