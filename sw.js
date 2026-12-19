// Keeps a copy of the page on the device so it works without signal.
// Change CACHE whenever any file below changes, so devices pick up the update.
const CACHE = "ab-v15";   // must be "ab-v" + VERSION in js/version.js
const FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/acma.js",
  "js/ask.js",
  "js/acma-ui.js",
  "js/app.js",
  "js/calc.js",
  "js/format.js",
  "js/geodesic.js",
  "js/map.js",
  "js/parse.js",
  "js/picker.js",
  "js/sectors.js",
  "js/sites.js",
  "js/version.js",
  "js/wmm.js",
  "js/wmm2025.js",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  // cache: "reload" fetches fresh files, not the browser's own (up to 10-minute-old) copies,
  // so a new version never stores old files.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ACMA site files (data/): fetched only when first used, from the network
// when there is signal (so updates arrive), else the copy kept last time.
// Page files: from the saved copy first. Map tiles and anything else: straight to the network.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/data/")) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
          return res;
        })
        .catch(() => caches.match(e.request).then((hit) => hit || Promise.reject(new Error("offline")))),
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
