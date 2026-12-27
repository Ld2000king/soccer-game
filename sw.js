const CACHE_NAME = "star-striker-v27-tutorial";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./ink.css",
  "./manifest.json",
  "./js/data.js",
  "./js/crest.js",
  "./js/engine.js",
  "./js/comic.js",
  "./js/lowpoly.js",
  "./js/lowpoly-pose.js",
  "./js/ink.js",
  "./js/ink-fx.js",
  "./js/arena.js",
  "./js/arena-game.js",
  "./js/arena-entry.js",
  "./js/entry.js",
  "./js/vendor/three.module.min.js",
  "./models/players.bin",
  "./js/pitch.js",
  "./js/situation.js",
  "./js/look.js",
  "./js/tutorial.js",
  "./js/swipe.js",
  "./js/aim.js",
  "./js/pass.js",
  "./js/dribble.js",
  "./js/corner.js",
  "./js/casino.js",
  "./js/career.js",
  "./js/match.js",
  "./js/ui.js",
  "./js/main.js",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (event)=>{
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache=> cache.addAll(ASSETS)).then(()=> self.skipWaiting())
  );
});

self.addEventListener("activate", (event)=>{
  event.waitUntil(
    caches.keys().then(keys=>
      Promise.all(keys.filter(k=> k!==CACHE_NAME).map(k=> caches.delete(k)))
    ).then(()=> self.clients.claim())
  );
});

// network-first for our own app files, so a new deploy is picked up on the
// next load instead of being stuck behind a stale cache; falls back to the
// cache only when offline.
self.addEventListener("fetch", (event)=>{
  if(event.request.method !== "GET") return;
  // the 3D library never changes under its name, so don't download it again on every visit
  if(new URL(event.request.url).pathname.includes("/js/vendor/")){
    event.respondWith(caches.match(event.request).then(hit=> hit || fetch(event.request)));
    return;
  }
  event.respondWith(
    fetch(event.request).then(resp=>{
      if(resp.ok && resp.type==="basic"){
        const copy = resp.clone();
        caches.open(CACHE_NAME).then(cache=> cache.put(event.request, copy));
      }
      return resp;
    }).catch(()=> caches.match(event.request))
  );
});
