/* Hand-written Service Worker for The D-Saver (no vite-plugin-pwa required) */
const CACHE_NAME = "d-saver-vanilla-v2";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.json",
  "./favicon.png",
  "./apple-touch-icon.png",
  "./pwa-192x192.png",
  "./pwa-512x512.png",
  "./assets/hero-yard.jpg",
  "./assets/loco-icon.png",
  "./assets/signal-go.png",
  "./assets/signal-stop.png",
  "./assets/telegraph.gif",
  "./assets/track-layout.png",
  "./js/seedData.js",
  "./js/seedData_DriverD.js",
  "./js/icons.js",
  "./js/types.js",
  "./js/trackGraph.js",
  "./js/consistGenerator.js",
  "./js/backupJson.js",
  "./js/repository.js",
  "./js/trackBoard.js",
  "./js/views/switchPuzzleView.js",
  "./js/views/operatingSessionsView.js",
  "./js/views/consistGeneratorView.js",
  "./js/views/rollingStockView.js",
  "./js/pwaInstall.js",
  "./js/app.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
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

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
