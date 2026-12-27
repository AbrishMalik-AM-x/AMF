/* AMF Food - service worker.
   Network-first for the page (so menu/price updates show immediately),
   cache fallback when offline (page and images). Only same-origin GET requests are handled;
   Firebase / live-update / admin requests are never touched. */
// Images badlein to sirf yeh number barhayein (v9 -> v10)
const CACHE = "amf-pwa-v9";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(CORE.map((u) => c.add(new Request(u, { cache: "no-cache" }))))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== "amf-img").map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Supabase images: cache first (nayi image ka URL bhi naya hota hai)
  if (url.hostname.endsWith(".supabase.co") && url.pathname.startsWith("/storage/v1/object/public/images/")) {
    e.respondWith(caches.open("amf-img").then((c) => c.match(req.url).then((hit) => hit ||
      fetch(req.url, { mode: "cors" }).then((res) => {
        if (res.ok) e.waitUntil(c.put(req.url, res.clone()).catch(() => {}));
        return res;
      })
    )));
    return;
  }
  if (url.origin !== self.location.origin) return;          // leave Firebase etc. alone
  if (req.headers.get("accept") === "text/event-stream") return;

  if (req.mode === "navigate") {                             // page: network first
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put("./index.html", copy)).catch(() => {});
        return res;
      }).catch(() => caches.match("./index.html").then((r) => r || caches.match("./")))
    );
    return;
  }

  // assets (images etc.): cache first, no network once saved.
  // They are fetched again only after the CACHE version above changes.
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(req).then((hit) => hit ||
      fetch(req.url, { cache: "no-cache" }).then((res) => {
        if (res.status === 200) e.waitUntil(c.put(req, res.clone()).catch(() => {}));
        return res;
      })
    ))
  );
});
