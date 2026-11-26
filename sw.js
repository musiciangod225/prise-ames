/* Service worker : permet d'ouvrir l'application sans réseau après un premier lancement en ligne. */
var CACHE = "prise-d-ames-v3";
var FB = "10.13.2";

var CORE = [
  "./", "index.html", "app.css", "app.js", "demo-db.js", "config.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "apple-touch-icon.png", "favicon.png"
];
var EXTRA = [
  "https://www.gstatic.com/firebasejs/" + FB + "/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/" + FB + "/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/" + FB + "/firebase-firestore-compat.js",
  "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&display=swap"
];
var CDN_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com"];

self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(CACHE);
    await Promise.all(CORE.map(function (u) { return cache.add(u).catch(function () { /* fichier absent : on continue */ }); }));
    await Promise.all(EXTRA.map(function (u) {
      return cache.add(new Request(u, { mode: "cors", credentials: "omit" })).catch(function () { /* hors ligne : mis en cache plus tard */ });
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

/* Fichiers de l'application : réseau d'abord (4 s maximum), sinon copie en cache. */
async function networkFirst(event, req) {
  var cache = await caches.open(CACHE);
  var net = fetch(req).then(function (res) {
    if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  });
  event.waitUntil(net.catch(function () { }));
  try {
    return await Promise.race([net, new Promise(function (_, rej) { setTimeout(function () { rej(new Error("lent")); }, 4000); })]);
  } catch (err) {
    var hit = await cache.match(req, { ignoreSearch: true });
    if (!hit && req.mode === "navigate") hit = await cache.match("index.html");
    if (hit) return hit;
    try { return await net; } catch (e) {
      return new Response("Hors connexion", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  }
}

/* Polices et bibliothèque Firebase : copie en cache tout de suite, mise à jour en arrière-plan. */
async function staleWhileRevalidate(event, req) {
  var cache = await caches.open(CACHE);
  var hit = await cache.match(req);
  var net = fetch(req).then(function (res) {
    if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
    return res;
  }).catch(function () { return null; });
  if (hit) { event.waitUntil(net); return hit; }
  var res = await net;
  return res || Response.error();
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) { event.respondWith(networkFirst(event, req)); return; }
  if (CDN_HOSTS.indexOf(url.hostname) >= 0) { event.respondWith(staleWhileRevalidate(event, req)); return; }
  /* Tout le reste (Firestore, connexion) est géré directement par Firebase. */
});
