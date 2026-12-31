// Bei jeder Änderung an der App die Version erhöhen.
const V = 'spiele-v20';
const FILES = ['./','index.html','style.css','app.js','sync.js', 'steam.js','zxing.js','manifest.webmanifest','icon-180.png','icon-512.png','holz.jpg','tuer.jpg','brett.jpg','schild.jpg','karte.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('spiele-') && x !== V).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  /* Steam-Cover: eigener Cache, der bei neuen Versionen erhalten bleibt. */
  if (new URL(e.request.url).hostname.endsWith('.steamstatic.com')) return e.respondWith(caches.open('covers').then(async c => {
    const hit = await c.match(e.request);
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()).catch(() => {});
    return r;
  }));
  e.respondWith(caches.match(e.request, {ignoreSearch:true}).then(r => r || fetch(e.request)));
});
