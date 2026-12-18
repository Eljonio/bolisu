// Bolisu service worker: the app opens from the home screen even on a bad network.
// It never stores API answers, so balances and names stay out of the cache.
const CACHE = "bolisu-shell-1";
const SHELL = ["/", "/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

async function fromNetwork(request, fallback) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(fallback ?? request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(fallback ?? request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/v1/") || url.pathname === "/healthz") return;
  if (request.mode === "navigate") {
    // Fresh page when online; every route is the same index.html, so "/" stands in offline.
    event.respondWith(fromNetwork(request, "/"));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    // File names carry a hash, so a stored copy never goes stale.
    event.respondWith(caches.match(request).then((cached) => cached ?? fromNetwork(request)));
    return;
  }
  // Icons and the manifest: fresh when online, the stored copy offline.
  event.respondWith(fromNetwork(request));
});
