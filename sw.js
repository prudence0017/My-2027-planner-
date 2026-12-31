const CACHE = "the-steward-shell-v15";
const FILES = ["./", "./index.html", "./styles.css", "./app.js", "./dashboard.js", "./voice.js", "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-180.png", "./icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const network = fetch(request, { cache: "no-cache" }).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    });
    event.waitUntil(network.catch(() => {}));
    const cached = await caches.match(request);
    try {
      // On a slow connection, open from the saved copy after 3 seconds.
      if (!cached) return await network;
      return await Promise.race([
        network,
        new Promise((resolve) => setTimeout(() => resolve(cached), 3000))
      ]);
    } catch (error) {
      if (cached) return cached;
      if (request.mode === "navigate") return caches.match("./index.html");
      return new Response("Offline", { status: 503, statusText: "Offline" });
    }
  })());
});