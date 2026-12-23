// Digu's offline copy. The website shares its address (huxsiraj-gif.github.io) with other apps,
// so this only ever touches caches whose names start with "shai-digu".
const CACHE = "shai-digu-v105";
const SHELL = ["./", "./index.html", "./app.js", "./lib/digu.js", "./lib/bondi.js", "./lib/score.js", "./lib/lang.js", "./lib/lang-dv.js", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./whatsnew.json", "./fonts/Outfit-600.woff2", "./fonts/Outfit-700.woff2", "./fonts/Barlow-600.woff2", "./fonts/Barlow-700.woff2", "./fonts/ChakraPetch-600.woff2", "./fonts/ChakraPetch-700.woff2", "./fonts/ThaanaNoor-Regular.woff2", "./fonts/ThaanaNoor-Bold.woff2"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("shai-digu") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Network first so updates show up; the saved copy is used when offline.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // Pages and scripts are always checked with the server (GitHub tells browsers to reuse them for 10 minutes).
  const page = req.mode === "navigate" || /(\/|\.html|\.m?js|\.json|\.css)$/.test(new URL(req.url).pathname);
  e.respondWith(fetch(page ? new Request(req.url, { cache: "no-cache", credentials: "same-origin" }) : req).then(res => { const c = res.clone(); caches.open(CACHE).then(k => k.put(req, c)); return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html"))));
});
