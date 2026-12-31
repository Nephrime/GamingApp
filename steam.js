'use strict';
/* Steam-Bibliothek: Die App darf Steam nicht selbst abfragen (CORS), deshalb öffnet man die Liste im Browser
   und liest sie hier ein. Schlüssel und Steam-ID werden nirgends gespeichert.
   Steam-Spiele sind normale Spiele ohne Exemplar mit digital:'steam'; so zählen sie nicht zur Sammlung im Regal. */
const steamGames = () => alive().filter(g => g.digital === 'steam');
const hours = g => g.playtime >= 60 ? `${Math.round(g.playtime / 60)} Std.` : g.playtime ? `${g.playtime} Min.` : '';
const lastPlayed = g => g.lastPlayed > 946684800 ? 'zuletzt ' + new Date(g.lastPlayed * 1000).toLocaleDateString('de', {month:'2-digit', year:'numeric'}) : '';

/* Cover kommen von Steam über die Spielnummer. Sie werden nicht beim Spiel gespeichert, sondern vom
   Service Worker im Cache „covers“ behalten und sind danach offline da. Ein eigenes Foto hat Vorrang. */
const coverUrl = (g, file = 'library_600x900.jpg') => `https://cdn.cloudflare.steamstatic.com/steam/apps/${+g.appid}/${file}`;
const steamCover = g => `<img data-steam src="${coverUrl(g)}" data-next="${coverUrl(g, 'header.jpg')}" alt="">`;
/* Nicht jedes Spiel hat ein Hochformat-Bild: dann das Querformat, sonst der leere Platzhalter.
   Fehlschläge fliegen aus dem Cache, damit sie später neu versucht werden. */
function coverFailed(img, show = true) {
  if (navigator.onLine && window.caches) caches.open('covers').then(c => c.delete(img.src));
  if (img.dataset.next) { img.src = img.dataset.next; delete img.dataset.next; }
  else if (show) img.replaceWith(Object.assign(document.createElement('div'), {className:'ph'}));
}
document.addEventListener('error', e => { if (e.target.matches?.('img[data-steam]')) coverFailed(e.target); }, true);
/* Alle Cover im Hintergrund holen, damit sie auch ohne vorheriges Ansehen offline vorhanden sind. */
const warmed = new Set();
let warming = false;
async function warmCovers() {
  if (warming || !navigator.onLine || !navigator.serviceWorker?.controller) return;
  warming = true;
  for (const g of steamGames()) {
    if (g.photo || warmed.has(g.appid) || !navigator.onLine) continue;
    warmed.add(g.appid);
    await new Promise(done => {
      const img = new Image();
      img.onload = done;
      img.onerror = () => { if (img.dataset.next) coverFailed(img); else { coverFailed(img, false); done(); } };
      img.dataset.next = coverUrl(g, 'header.jpg'); img.src = coverUrl(g);
    });
  }
  warming = false;
}
addEventListener('online', warmCovers);
const steamUrl = (key, id) => `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${key}&steamid=${id}&include_appinfo=1&include_played_free_games=1&format=json`;

function steamTile(color) {
  const logo = logos()['p:Steam'];
  return `<button class="tile" data-filter="@steam" style="color:${color}"><span class="plate">${logo ? `<img src="${esc(logo)}" alt="Steam">` : 'Steam'}</span><small>${steamGames().length} Spiele</small></button>`;
}
function steamList() {
  return `<h1>Steam</h1><div class="chips"><button data-act="steam">Liste einlesen</button></div>`
    + cards(sorted(steamGames()), empty('list', 'Noch keine Steam-Spiele', 'Tippe auf „Liste einlesen“.'));
}
function steamPage() {
  page('Steam einlesen', `<h2>1. Deine Zugangsdaten</h2>
  <p class="hint">Schlüssel: <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noopener noreferrer">steamcommunity.com/dev/apikey</a> (bei „Domainname“ reicht localhost). Deine Steam-ID (17 Ziffern) steht in Steam unter „Accountdetails“. Beides wird nicht gespeichert. Gib den Schlüssel niemandem.</p>
  <div class="group"><label><input id="skey" type="password" autocomplete="off" placeholder="API-Schlüssel"></label><label><input id="sid" inputmode="numeric" autocomplete="off" placeholder="Steam-ID (17 Ziffern)"></label></div>
  <h2>2. Liste holen</h2><div class="group"><a class="action" id="slink" target="_blank" rel="noopener noreferrer">Liste bei Steam öffnen</a></div>
  <p class="hint">iPhone: lange auf den Text drücken → „Alles auswählen“ → „Kopieren“, dann oben auf ✕.<br>PC: Strg+A, dann Strg+C. Oder mit Strg+S als Datei speichern.</p>
  <h2>3. Hier einlesen</h2><div class="group"><label><textarea id="stext" rows="4" placeholder="Hier einfügen" aria-label="Steam-Liste"></textarea></label>
  <button class="action" id="sgo">Eingefügten Text einlesen</button><label class="action">Datei wählen<input id="sfile" type="file" accept=".json,.txt,application/json,text/plain" hidden></label></div>`);
  const link = () => {
    const key = $('#skey').value.trim(), id = $('#sid').value.trim(), ok = /^[0-9a-f]{32}$/i.test(key) && /^\d{17}$/.test(id);
    if (ok) $('#slink').href = steamUrl(key, id); else $('#slink').removeAttribute('href');
    $('#slink').style.opacity = ok ? 1 : .45;
  };
  link();
  $('#skey').oninput = $('#sid').oninput = link;
  $('#slink').onclick = () => { if (!$('#slink').href) alert('Bitte zuerst den Schlüssel (32 Zeichen) und die Steam-ID (17 Ziffern) eintragen.'); };
  $('#sgo').onclick = () => steamImport($('#stext').value);
  $('#sfile').onchange = async e => steamImport(await e.target.files[0].text());
}
async function steamImport(text) {
  let list;
  try {
    const data = JSON.parse(text), r = data.response;
    if (r && !r.games) return alert('Steam hat eine leere Liste geschickt. Prüfe die Steam-ID und stelle in Steam unter Profil → Privatsphäre die „Spieldetails“ auf öffentlich.');
    list = r.games;
    if (!list.every(x => Number.isInteger(x.appid) && typeof x.name === 'string')) throw 0;
  } catch { return alert('Das ist keine Steam-Liste. Kopiere die ganze Seite, die sich über „Liste bei Steam öffnen“ geöffnet hat.'); }
  const had = new Map(games.map(g => [g.id, g])), changed = [];
  let added = 0;
  for (const x of list) {
    const id = 'steam-' + x.appid, old = had.get(id), playtime = x.playtime_forever || 0, played = x.rtime_last_played || 0;
    /* Vorhandene behalten Status, Notizen usw.; gelöschte bleiben gelöscht. */
    if (!old) { added++; changed.push({id, name:x.name.trim() || 'App ' + x.appid, digital:'steam', appid:x.appid, playtime, lastPlayed:played, status:'offen', next:null, copies:[], createdAt:now(), updatedAt:now()}); }
    else if (!old.deletedAt && (old.playtime !== playtime || (old.lastPlayed || 0) !== played)) changed.push({...old, playtime, lastPlayed:played, updatedAt:now()});
  }
  try { await put(changed); } catch (e) { return alert('Speichern fehlgeschlagen: ' + e); }
  closeDlg(); await load();
  alert(`${added} neue Steam-Spiele übernommen (${list.length} in der Liste).`);
}
