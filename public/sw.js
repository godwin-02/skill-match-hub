/**
 * SkillSync Service Worker
 *
 * Strategy:
 *  - Navigation requests (HTML)  → Network first, fall back to cached /index.html
 *  - Static assets (/assets/*)   → Cache first, update in background (stale-while-revalidate)
 *  - Everything else             → Network first
 *
 * Cache busting: the CACHE_VERSION constant must be updated on every deploy.
 * Vercel injects a unique build hash into /assets/* filenames automatically,
 * so those are always fresh. index.html uses network-first so it self-updates.
 */

const CACHE_VERSION = "v1";
const STATIC_CACHE  = `skillsync-static-${CACHE_VERSION}`;
const NAV_CACHE     = `skillsync-nav-${CACHE_VERSION}`;

// Assets to pre-cache on install
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// ── Install: pre-cache shell ─────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(NAV_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  // Take control immediately — don't wait for old SW to become idle
  self.skipWaiting();
});

// ── Activate: purge old caches ───────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== NAV_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  // Claim all clients immediately so new SW applies without reload
  self.clients.claim();
});

// ── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // ── Static assets: cache-first (Vite hashes filenames → safe forever) ──
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // ── Navigation requests: network-first, fall back to /index.html ────────
  if (request.mode === "navigate") {
    event.respondWith(networkFirstNav(request));
    return;
  }

  // ── Everything else: network-first ──────────────────────────────────────
  event.respondWith(networkFirst(request));
});

// ── Strategies ───────────────────────────────────────────────────────────────

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response("Asset unavailable offline", { status: 503 });
  }
}

async function networkFirstNav(request) {
  const cache = await caches.open(NAV_CACHE);
  try {
    // Always try the network first for navigation
    const response = await fetch(request);
    if (response.ok) {
      // Refresh the cached index.html on every successful navigation
      cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    // Offline: serve cached index.html — React Router handles the path client-side
    const cached = await cache.match("/index.html") || await cache.match("/");
    if (cached) return cached;
    return new Response(
      "<!doctype html><html><body><h2>You are offline</h2><p>Please reconnect to use SkillSync.</p></body></html>",
      { headers: { "Content-Type": "text/html" } }
    );
  }
}

async function networkFirst(request) {
  try {
    return await fetch(request);
  } catch {
    const cached = await caches.match(request);
    return cached || new Response("Unavailable offline", { status: 503 });
  }
}
