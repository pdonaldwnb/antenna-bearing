// Keeps a copy of the page on the device so it works without signal.
// Change CACHE whenever any file below changes, so devices pick up the update.
const CACHE = "ab-v2";
const FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "js/calc.js",
  "js/format.js",
  "js/geodesic.js",
  "js/map.js",
  "js/parse.js",
  "js/picker.js",
  "js/sites.js",
  "js/wmm.js",
  "js/wmm2025.js",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Page files: from the saved copy first. Map tiles and anything else: straight to the network.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
