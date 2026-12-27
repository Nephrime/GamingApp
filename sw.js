// Bei jeder Änderung an der App die Version erhöhen.
const V = 'spiele-v19';
const FILES = ['./','index.html','style.css','app.js','sync.js', 'steam.js','zxing.js','manifest.webmanifest','icon-180.png','icon-512.png','holz.jpg','tuer.jpg','brett.jpg','schild.jpg','karte.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('spiele-') && x !== V).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, {ignoreSearch:true}).then(r => r || fetch(e.request)));
});
