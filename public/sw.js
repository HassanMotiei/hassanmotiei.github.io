/* English Passport V3 service worker.
 * - Pages: network first (cached copy after 1.2 s on slow networks), cached per URL, so offline you get the page you asked for
 *   (or the home page if that page was never opened online).
 * - Hashed build files (/assets/*) and icons: cache first; they never change in place.
 * - Everything else (data files, dev modules, API calls, backups): always from the network.
 */
const CACHE_NAME = "english-passport-v3-shell-28";
const APP_SHELL = ["/", "/manifest.webmanifest", "/favicon.ico", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const results = await Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
    const shellResponse = await cache.match("/");
    if (shellResponse) {
      const html = await shellResponse.clone().text();
      const assets = new Set([...html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g)].map((match) => new URL(match[1], self.location.origin).href));
      await Promise.allSettled([...assets].map((asset) => cache.add(asset)));
    }
    if (results[0].status === "rejected") throw new Error("App shell could not be cached");
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("english-passport-") && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

const isImmutableAsset = (url) => url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname === "/favicon.ico" || url.pathname === "/manifest.webmanifest";

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/backup.json") || url.pathname.includes("/api/") || url.pathname.startsWith("/_serverFn")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const update = fetch(request).then(async (response) => {
        if (response.ok && response.type === "basic") await cache.put(url.pathname + url.search, response.clone());
        return response;
      });
      // Keep updating the cached page even when we answer from the cache below.
      event.waitUntil(update.catch(() => undefined));
      const cached = (await cache.match(url.pathname + url.search)) || (await cache.match(url.pathname)) || (await cache.match("/"));
      try {
        // Fresh page when the network answers quickly; on a slow network show the cached page after 1.2 s
        // instead of leaving the OS splash screen up until the server responds.
        if (!cached) return await update;
        return await Promise.race([update, new Promise((resolve) => setTimeout(() => resolve(cached), 1200))]);
      } catch {
        return cached || new Response("<!doctype html><html lang=fa dir=rtl><meta name=viewport content='width=device-width,initial-scale=1'><title>English Passport</title><body><main><h1>English Passport</h1><p>برای استفاده آفلاین، برنامه را یک‌بار هنگام اتصال اینترنت باز کنید.</p></main></body></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
    return;
  }

  if (!isImmutableAsset(url)) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return new Response("Offline", { status: 503, statusText: "Offline" });
    }
  })());
});
