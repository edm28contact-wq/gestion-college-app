const CACHE = "chambertin-tablet-v2";
const ASSETS = ["./","./index.html","./style.css?v=2","./core.js?v=2","./app.js?v=2","./manifest.webmanifest","./icon-192.png","./icon-512.png","./alarme.mp3"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("chambertin-tablet-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok && response.type === "basic") { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(request, copy)).catch(()=>{}); }
    return response;
  }).catch(async () => (await caches.match(request)) || (request.mode === "navigate" ? await caches.match("./index.html") : Response.error())));
});
