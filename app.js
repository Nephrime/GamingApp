'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const now = () => new Date().toISOString();
const STATUS = {offen:'Noch offen', laeuft:'Spiele ich', durch:'Durchgespielt', abgebrochen:'Abgebrochen'};
const MAKERS = {
  PlayStation:['#2563c9',['PS5','PS4','PS3','PS2','PS1','PSP','PS Vita']],
  Xbox:['#1f8a3b',['Xbox Series X|S','Xbox One','Xbox 360','Xbox']],
  Nintendo:['#d5282f',['Switch 2','Switch','Wii U','Wii','GameCube','N64','SNES','NES','3DS','DS','Game Boy','Game Boy Color','Game Boy Advance','Virtual Boy','Game & Watch']],
  Sega:['#1d5fb8',['Mega Drive','Dreamcast','Saturn','Master System','Game Gear','SG-1000','Mega-CD','32X','Pico']],
  Atari:['#c4620c',['Atari 2600','Atari 7800','Jaguar','Lynx','Atari 5200','Atari XEGS','Jaguar CD']],
  Commodore:['#3459c7',['C64','VC 20','C16','C128','C64 GS']], Amiga:['#8f1d22',['Amiga','Amiga CD32','Amiga CDTV']], 'Neo Geo':['#b91c1c',['Neo Geo','Neo Geo Pocket','Neo Geo CD','Neo Geo Pocket Color']],
  Panasonic:['#1e40af',['3DO']], 'CD-i':['#5b6470',['CD-i']], WonderSwan:['#c4001d',['WonderSwan','WonderSwan Color','SwanCrystal']], Odyssey:['#7c5c12',['Odyssey','Odyssey²']], NEC:['#a3195b',['PC Engine','PC Engine CD','TurboGrafx-16','SuperGrafx','PC-FX']], 'PC & Andere':['#555560',['PC','Andere']]};
const PLATFORMS = Object.values(MAKERS).flatMap(m => m[1]);
let db, games = [], stopScan = null, draft = null;
let tab = 'next', seg = 'spielen', maker = null, filter = '', query = '', sort = 'name';

/* Speicher: IndexedDB auf dem Gerät. updatedAt/deletedAt sind für den späteren Sync. */
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function open() {
  const r = indexedDB.open('spiele', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('games', {keyPath:'id'});
  return req(r);
}
function put(list) {
  return new Promise((ok, no) => {
    const t = db.transaction('games', 'readwrite');
    list.forEach(g => t.objectStore('games').put(g));
    t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
  });
}
async function load() { games = await req(db.transaction('games').objectStore('games').getAll()); render(); setTimeout(warmCovers); }
async function save(g) {
  g.updatedAt = now();
  try { await put([g]); } catch (e) { alert('Speichern fehlgeschlagen: ' + e); throw e; }
  await load();
}
const alive = () => games.filter(g => !g.deletedAt);
const owned = g => g.copies.length > 0;
const lent = g => (g.lentTo || '').trim();
const dupe = g => new Set(g.copies.map(c => c.platform)).size < g.copies.length;
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  star:icon('<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.8 6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>'),
  list:icon('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  search:icon('<circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L21 21"/>'),
  camera:icon('<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  gear:icon('<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
  sort:icon('<circle cx="12" cy="12" r="10"/><path d="M9 17V7l-2.5 3M15 7v10l2.5-3"/>'),
  scan:icon('<path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M8 8v8M11 8v8M13.5 8v8M16 8v8"/>')};
const SORTS = {name:'Name', year:'Erscheinungsjahr', rating:'Bewertung', date:'Zuletzt hinzugefügt'};
const SHELFSORTS = {count:'Anzahl der Spiele', name:'Alphabetisch'};
const shelfSort = () => localStorage.shelfSort === 'name' ? 'name' : 'count';
/* Erscheinungsjahr der Konsolen (für die Sortierung nach Alter). */
const YEARS = {PS5:2020,PS4:2013,PS3:2006,PS2:2000,PS1:1994,PSP:2004,'PS Vita':2011,'Xbox Series X|S':2020,'Xbox One':2013,'Xbox 360':2005,Xbox:2001,
  'Switch 2':2025,Switch:2017,'Wii U':2012,Wii:2006,GameCube:2001,N64:1996,SNES:1990,NES:1983,'3DS':2011,DS:2004,'Game Boy':1989,
  'Mega Drive':1988,Dreamcast:1998,Saturn:1994,'Master System':1985,'Game Gear':1990,'Atari 2600':1977,'Atari 7800':1986,Jaguar:1993,Lynx:1989,
  C64:1982,'VC 20':1980,Amiga:1985,'Amiga CD32':1993,'Neo Geo':1990,'Neo Geo Pocket':1998,'3DO':1993,'CD-i':1991,WonderSwan:1999,'WonderSwan Color':2000,Odyssey:1972,'Odyssey²':1978,
  'Game Boy Color':1998,'Game Boy Advance':2001,'Virtual Boy':1995,'Game & Watch':1980,'SG-1000':1983,'Mega-CD':1991,'32X':1994,Pico:1993,
  'Atari 5200':1982,'Atari XEGS':1987,'Jaguar CD':1995,C16:1984,C128:1985,'C64 GS':1990,'Amiga CDTV':1991,'Neo Geo CD':1994,'Neo Geo Pocket Color':1999,SwanCrystal:2002,
  'PC Engine':1987,'PC Engine CD':1988,'TurboGrafx-16':1989,SuperGrafx:1989,'PC-FX':1994};
const CONSOLESORTS = {new:'Neueste zuerst', old:'Älteste zuerst', az:'Name A–Z', za:'Name Z–A', many:'Meiste Spiele', few:'Wenigste Spiele'};
const consoleSort = () => CONSOLESORTS[localStorage.consoleSort] ? localStorage.consoleSort : 'new';
const byName = (a, b) => a.localeCompare(b, 'de', {numeric:true});
/* Konsolen-Ebene gibt es nur bei Herstellern mit mehr als einer Konsole. */
const consoleLevel = () => tab === 'liste' && MAKERS[maker]?.[1].length > 1 && !filter;
function consoleList(mine) {
  const count = p => mine.filter(g => g.copies.some(c => c.platform === p)).length, how = consoleSort();
  const age = p => YEARS[p] ?? (how === 'old' ? 9999 : 0);
  const order = {new:(a, b) => age(b) - age(a), old:(a, b) => age(a) - age(b), az:byName, za:(a, b) => byName(b, a),
    many:(a, b) => count(b) - count(a) || byName(a, b), few:(a, b) => count(a) - count(b) || byName(a, b)}[how];
  const [color, ps] = MAKERS[maker];
  return `<h1>${maker}</h1><div class="chips"><button data-filter="*">Alle ${maker === 'PC & Andere' ? '' : maker + '-'}Spiele</button></div>
    <div class="tiles">${[...ps].sort(order).map(p => (p => `<button class="tile" data-filter="${esc(p)}" style="color:${color}"><span class="plate">${logos()['p:' + p] ? `<img src="${esc(logos()['p:' + p])}" alt="${esc(p)}">` : esc(p)}</span><small>${count(p)} Spiele</small></button>`)(p) + (p === 'PC' ? steamTile(color) : '')).join('')}</div>`;
}
const sorted = l => l.sort((a, b) => sort === 'year' ? (b.releaseYear || 0) - (a.releaseYear || 0) : sort === 'rating' ? (b.rating || 0) - (a.rating || 0)
  : sort === 'date' ? b.createdAt.localeCompare(a.createdAt) : a.name.localeCompare(b.name, 'de'));
const queue = () => alive().filter(g => g.next != null).sort((a, b) => a.next - b.next);
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('');
const same = a => a.map(x => [x, x]);

function card(g, i, moving) {
  return `<div class="card" data-id="${esc(g.id)}">${g.photo ? `<img src="${esc(g.photo)}" alt="">` : g.digital ? steamCover(g) : '<div class="ph"></div>'}
  <div class="info"><b>${moving ? i + 1 + '. ' : ''}${esc(g.name)}</b>${g.subtitle ? `<small>${esc(g.subtitle)}</small>` : ''}
  <small>${g.digital ? ['Steam', STATUS[g.status], hours(g), lastPlayed(g)].filter(Boolean).join(' · ') : `${esc([...new Set(g.copies.map(c => c.platform))].join(', ') || 'Wunschzettel')}${g.copies.length > 1 ? ' · ' + g.copies.length + '×' : ''}${g.copies.length ? ' · ' + STATUS[g.status] : ''}`}</small></div>
  ${moving ? '<div class="mv"><button data-mv="-1" aria-label="nach oben">▲</button><button data-mv="1" aria-label="nach unten">▼</button></div>' : ''}
  <button class="star ${g.next != null ? 'on' : ''}" data-star aria-label="Als Nächstes">★</button></div>`;
}
/* Verliehene Spiele nach Person gruppiert; Groß-/Kleinschreibung des Namens zählt nicht. */
function lentList(list) {
  const people = new Map();
  for (const g of list) { const k = lent(g).toLocaleLowerCase('de'); if (!people.has(k)) people.set(k, []); people.get(k).push(g); }
  return [...people.keys()].sort((a, b) => a.localeCompare(b, 'de')).map(k => `<h2>${esc(lent(people.get(k)[0]))} (${people.get(k).length})</h2>${cards(people.get(k))}`).join('')
    || empty('list', 'Nichts verliehen', 'Trage beim Spiel unter „Verliehen an“ einen Namen ein.');
}
const empty = (i, title, text) => `<div class="empty">${I[i]}<b>${title}</b>${text}</div>`;
const cards = (l, none, moving) => l.length ? `<div class="cards">${l.map((g, i) => card(g, i, moving)).join('')}</div>` : none;

function matches() {
  const q = query.trim().toLowerCase();
  return sorted(alive().filter(g => [g.name, g.subtitle, g.publisher, g.developer, g.digital, ...g.copies.flatMap(c => [c.platform, c.barcode])]
    .some(x => String(x || '').toLowerCase().includes(q))));
}
const results = () => query.trim() ? cards(matches(), empty('search', 'Nichts gefunden', 'Versuche einen anderen Begriff.'))
  : empty('search', 'Suche', 'Suche nach Spielname oder Konsole. Auch unvollständige Eingaben werden gefunden.');

function render() {
  $('#tabs').innerHTML = [['next','star','Next'],['liste','list','Liste'],['suche','search','Suche'],['neu','camera','Hinzufügen']]
    .map(([k, i, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${I[i]}${t}</button>`).join('');
  if (tab === 'neu') return renderForm();
  const gear = `<button class="round" data-act="settings" aria-label="Einstellungen">${I.gear}</button>`;
  const sortBtn = `<button class="round" data-act="sort" aria-label="Sortieren">${I.sort}</button>`;
  $('#top').innerHTML = `<div class="bar">${maker && tab === 'liste' ? '<button class="round" data-act="back" aria-label="Zurück">‹</button>' : gear}${maker === '@geraete' && tab === 'liste' ? '' : sortBtn}</div>`;
  let h = '';
  if (tab === 'next') {
    h = `<h1>Next</h1>${reminder()}<div class="seg">${[['spielen','Spielen'],['wunsch','Wunschzettel'],['pile','Pile of Shame']].map(([k, t]) => `<button data-seg="${k}" class="${seg === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    if (seg === 'spielen') {
      const playing = sorted(alive().filter(g => g.status === 'laeuft' && g.next == null));
      h += `<p class="hint">⭐ ${queue().length} Spiele</p>` + cards(queue(), playing.length ? '' : empty('star', 'Keine Spiele markiert', 'Markiere ein Spiel mit dem Stern, um es hier als Nächstes anzuzeigen.'), true);
      if (playing.length) h += '<h2>Spiele ich gerade</h2>' + cards(playing, '');
    } else if (seg === 'wunsch') h += cards(sorted(alive().filter(g => !owned(g) && !g.digital)), empty('star', 'Wunschzettel leer', 'Wähle beim Spiel unter „Status“ den Wunschzettel.'));
    else h += cards(sorted(alive().filter(g => owned(g) && g.status === 'offen')), empty('star', 'Nichts offen', 'Alle Spiele sind angefangen.'));
  } else if (tab === 'liste') {
    const mine = alive().filter(owned);
    if (!maker) {
      h = `<h1>Konsolen</h1><div class="chips"><button data-maker="@geraete">Geräte (${liveItems().length})</button>${[['@alle','Alle'],['@verliehen',`Verliehen (${mine.filter(lent).length})`],['@durch','Durchgespielt'],['@doppelt','Doppelt'],['@verkauf','Verkauf']].map(([k, t]) => `<button data-maker="${k}">${t}</button>`).join('')}</div>
      <div class="tiles">${Object.entries(MAKERS).map(([n, [color, ps]]) => [n, color, mine.filter(g => g.copies.some(c => ps.includes(c.platform))).length]).sort((a, b) => shelfSort() === 'name' ? a[0].replace('Panasonic', '3DO').localeCompare(b[0].replace('Panasonic', '3DO'), 'de') : b[2] - a[2]).map(([n, color, count]) => `<button class="tile" data-maker="${n}" style="color:${color}" aria-label="${n}"><span class="plate">${logos()[n] ? `<img src="${esc(logos()[n])}" alt="">` : n}</span><small>${count} Spiele</small></button>`).join('')}</div>`;
    } else if (maker === '@geraete') h = itemList();
    else if (consoleLevel()) h = consoleList(mine);
    else if (filter === '@steam') h = steamList();
    else {
      const special = {'@alle':['Alle Spiele', () => true], '@durch':['Durchgespielt', g => g.status === 'durch'], '@doppelt':['Doppelt', dupe], '@verkauf':['Verkauf', g => g.copies.some(c => c.forSale)], '@verliehen':['Verliehen', lent]}[maker];
      const ps = special ? [] : MAKERS[maker][1];
      const list = mine.filter(special ? special[1] : g => g.copies.some(c => filter && filter !== '*' ? c.platform === filter : ps.includes(c.platform)));
      h = `<h1>${special ? special[0] : maker}</h1>${special ? '' : `<div class="chips">${(ps.length > 1 ? ['*', ...ps] : ps).map(p => `<button data-filter="${esc(p)}" class="${filter === p ? 'on' : ''}">${esc(p === '*' ? 'Alle' : p)}</button>`).join('')}</div>`}`
        + (maker === '@verliehen' ? lentList(sorted(list)) : cards(sorted(list), empty('list', 'Keine Spiele', 'Hier ist noch nichts.')));
    }
  } else h = `<h1>Suche</h1><div id="results">${results()}</div><div class="search"><input id="q" type="search" placeholder="Name oder Konsole" value="${esc(query)}"><button class="round" data-act="check" aria-label="Barcode prüfen">${I.scan}</button></div>`;
  $('#view').innerHTML = h;
}

/* Geräte (Konsolen, Zubehör, Figuren): eigene Datenbank, damit die Spiele-Datenbank unverändert bleibt
   und eine ältere App-Version sie weiterhin öffnen kann. */
let idb, items = [];
const KINDS = ['Konsole', 'Zubehör', 'amiibo'], BOXES = ['Mit Karton', 'Ohne Karton'];
function openItems() {
  const r = indexedDB.open('geraete', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('items', {keyPath:'id'});
  return req(r);
}
function putItems(list) {
  return new Promise((ok, no) => {
    const t = idb.transaction('items', 'readwrite');
    list.forEach(x => t.objectStore('items').put(x));
    t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
  });
}
const loadItems = async () => { items = await req(idb.transaction('items').objectStore('items').getAll()); };
const liveItems = () => items.filter(x => !x.deletedAt);

function itemList() {
  const all = liveItems().sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.edition || '').localeCompare(b.edition || '', 'de'));
  return `<h1>Geräte</h1><div class="group"><button class="action" data-act="additem">+ Gerät hinzufügen</button></div>`
    + (all.length ? KINDS.map(k => {
      const l = all.filter(x => (KINDS.includes(x.kind) ? x.kind : KINDS[0]) === k);
      return l.length ? `<h2>${k === 'Konsole' ? 'Konsolen' : k} (${l.length})</h2>` + l.map(x => `<div class="card" data-gid="${esc(x.id)}">${x.photo ? `<img src="${esc(x.photo)}" alt="">` : '<div class="ph"></div>'}
        <div class="info"><b>${esc(x.name)}</b>${x.edition ? `<small>${esc(x.edition)}</small>` : ''}<small>${esc(x.box)}</small></div></div>`).join('') : '';
    }).join('') : empty('list', 'Keine Geräte', 'Hier kommen Konsolen, Zubehör und Figuren hin.'));
}
function itemPage(id) {
  const x = items.find(i => i.id === id) || {id:uid(), name:'', edition:'', kind:'Konsole', box:'Ohne Karton', notes:'', photo:null, createdAt:now(), isNew:true};
  let photo = x.photo;
  const preview = () => photo ? `<img src="${esc(photo)}" alt="Foto">` : 'Foto';
  page(x.isNew ? 'Neues Gerät' : 'Gerät', `<form id="g"><div class="group"><div class="photos"><div class="photo" id="gprev">${preview()}</div></div>
    <label class="action">${I.camera}Foto wählen<input type="file" accept="image/*" id="gphoto" hidden></label></div>
    <h2>Angaben</h2><div class="group">${field('name', 'Name', 'text', x)}${field('edition', 'Edition / Farbe', 'text', x)}
    ${pick('kind', 'Art', same(KINDS), x.kind)}${pick('box', 'Umfang', same(BOXES), x.box)}
    <label><textarea name="notes" placeholder="Notizen" aria-label="Notizen">${esc(x.notes)}</textarea></label></div>
    <div class="row"><button class="pill">Speichern</button></div>
    ${x.isNew ? '' : '<button type="button" class="danger" id="gdel">Gerät löschen</button>'}</form>`);
  const store = async extra => {
    const {isNew, ...item} = x, f = $('#g').elements;
    for (const k of ['name', 'edition', 'kind', 'box', 'notes']) item[k] = f.namedItem(k).value.trim();
    if (!item.name) return alert('Bitte gib einen Namen ein.');
    try { await putItems([{...item, photo, ...extra, updatedAt:now()}]); } catch (e) { return alert('Speichern fehlgeschlagen: ' + e); }
    await loadItems(); closeDlg(); render();
  };
  $('#gphoto').onchange = async e => {
    try { photo = await shrink(e.target.files[0]); $('#gprev').innerHTML = preview(); } catch { alert('Das Foto konnte nicht gelesen werden.'); }
  };
  $('#g').onsubmit = e => { e.preventDefault(); store(); };
  if (!x.isNew) $('#gdel').onclick = () => { if (confirm(`„${x.name}“ wirklich löschen?`)) store({deletedAt:now()}); };
}

/* Formular */
const newCopy = (barcode = '') => ({id:uid(), platform:localStorage.lastPlatform || 'PS5', barcode, region:'PAL', condition:'Gut', completeness:'Komplett', price:'', forSale:false, askPrice:''});
function startForm(g, barcode) {
  draft = g ? structuredClone(g) : {id:uid(), name:'', status:'offen', next:null, copies:[newCopy(barcode)], createdAt:now(), isNew:true};
  draft.photos ||= []; draft.wish = !draft.copies.length && !draft.digital; tab = 'neu'; render(); scrollTo(0, 0);
}
function leaveForm() { draft = null; tab = 'liste'; render(); }
const field = (k, t, type = 'text', o = draft) => `<label><input name="${k}" type="${type}" placeholder="${t}" aria-label="${t}" value="${esc(o[k])}"></label>`;
const pick = (name, label, list, val) => `<label><span>${label}</span><select name="${name}">${options(list, val)}</select></label>`;
const num = (name, label, val) => `<label><span>${label}</span><input name="${name}" type="number" min="0" step="0.01" placeholder="–" value="${esc(val)}"></label>`;

function copyHtml(c, i) {
  return `<h2>Exemplar ${i + 1}</h2><div class="group copy" data-cid="${esc(c.id)}">
  ${pick('platform', 'Konsole', same(PLATFORMS), c.platform)}
  <label><input name="barcode" inputmode="numeric" placeholder="Barcode (EAN/UPC)" value="${esc(c.barcode)}"><button type="button" data-scan="${i}" aria-label="Barcode scannen">${I.scan}</button></label>
  ${pick('region', 'Region', same(['PAL','NTSC-U','NTSC-J','Region Free','Unbekannt']), c.region)}
  ${pick('condition', 'Zustand', same(['Neuwertig','Gut','Gebraucht','Schlecht']), c.condition)}
  ${pick('completeness', 'Umfang', same(['Komplett','Mit Hülle, ohne Anleitung','Nur Disc/Modul','Versiegelt']), c.completeness)}
  ${num('price', 'Kaufpreis €', c.price)}
  <label><span>Zum Verkauf</span><input name="forSale" type="checkbox" ${c.forSale ? 'checked' : ''}></label>
  ${num('askPrice', 'Verkaufspreis €', c.askPrice)}
  <button type="button" class="action" data-delcopy="${i}">Exemplar entfernen</button></div>`;
}
function renderForm() {
  if (!draft) return startForm();
  const g = draft;
  $('#top').innerHTML = `<div class="bar"><button class="round" data-act="cancel" aria-label="Abbrechen">✕</button><b>${g.isNew ? 'Neues Spiel' : 'Bearbeiten'}</b><button class="pill" form="f">Speichern</button></div>`;
  const file = (id, extra = '') => `<input type="file" accept="image/*" id="${id}" ${extra} hidden>`;
  $('#view').innerHTML = `<form id="f" novalidate><h2>Bild</h2><div class="group"><div class="photos"><div class="photo">${g.photo ? `<img src="${esc(g.photo)}" alt="Cover"><button type="button" data-delphoto="cover" aria-label="Cover entfernen">✕</button>` : g.digital ? steamCover(g) : 'Cover'}</div>${g.copies[0] ? `<button type="button" class="scan${g.copies[0].barcode ? ' done' : ''}" data-scan="0" aria-label="Barcode scannen" ${g.wish ? 'hidden' : ''}>${I.scan}${g.copies[0].barcode ? '<i>✓</i>' : ''}</button>` : ''}</div>
  <label class="action">${I.camera}Cover-Foto aufnehmen${file('shoot', 'capture="environment"')}</label>
  <label class="action">${I.list}Cover aus Mediathek wählen${file('pickc')}</label></div>
  <h2>Weitere Bilder</h2><div class="group"><div class="photos">${g.photos.map((p, i) => `<div class="photo"><img src="${esc(p)}" alt="Foto"><button type="button" data-delphoto="${i}" aria-label="Foto entfernen">✕</button></div>`).join('')}<label class="photo add">+ Foto${file('more', 'multiple')}</label></div></div>
  <p class="hint">Rückseite, Disc, Anleitung usw.</p>
  <h2>Spiel</h2><div class="group">${field('name', 'Name')}${field('subtitle', 'Zusatz (z. B. Untertitel)')}
  ${pick('status', 'Status', [...Object.entries(STATUS), ...(g.digital ? [] : [['wunsch','Wunschzettel']])], g.wish ? 'wunsch' : g.status)}
  <label><span>Als Nächstes spielen</span><input name="isNext" type="checkbox" ${g.next != null ? 'checked' : ''}></label>
  ${pick('rating', 'Bewertung', [['','–'], ...[1,2,3,4,5].map(n => [String(n), '★'.repeat(n)])], g.rating)}
  ${field('releaseYear', 'Erscheinungsjahr', 'number')}${field('genres', 'Genres')}${field('publisher', 'Publisher')}${field('developer', 'Developer')}${field('lentTo', 'Verliehen an')}
  <label><textarea name="notes" placeholder="Notizen" aria-label="Notizen">${esc(g.notes)}</textarea></label></div>
  ${g.digital ? `<p class="hint">Aus Steam übernommen${hours(g) ? ', gespielt: ' + hours(g) : ''}${lastPlayed(g) ? ', ' + lastPlayed(g) : ''}.</p>` : ''}<div id="ex" ${g.wish || g.digital ? 'hidden' : ''}>${g.copies.map(copyHtml).join('')}
  <div class="group" style="margin-top:16px"><button type="button" class="action" data-act="addcopy">+ Exemplar hinzufügen</button></div></div>
  ${g.isNew ? '' : '<button type="button" class="danger" data-act="del">Spiel löschen</button>'}</form>`;
}
/* Eingaben in den Entwurf übernehmen, bevor neu gezeichnet wird. */
function collect() {
  const f = $('#f'); if (!f || !draft) return;
  const status = f.elements.namedItem('status').value;
  draft.wish = status === 'wunsch'; if (!draft.wish) draft.status = status;
  for (const k of ['name','subtitle','rating','releaseYear','genres','publisher','developer','lentTo','notes']) draft[k] = f.elements.namedItem(k).value;
  draft.next = f.elements.namedItem('isNext').checked ? draft.next ?? Date.now() : null;
  draft.copies = [...f.querySelectorAll('.copy')].map(box => {
    const c = {id:box.dataset.cid};
    box.querySelectorAll('[name]').forEach(i => c[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim());
    return c;
  });
}
async function shrink(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), {width:img.width * s, height:img.height * s});
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75);
}
async function submit() {
  collect();
  let {isNew, wish, ...g} = draft; g.name = g.name.trim();
  if (!g.name) return alert('Bitte gib einen Namen ein.');
  if (wish) {
    const had = games.find(x => x.id === g.id)?.copies.length;
    if (had && !confirm(`Auf den Wunschzettel setzen? Dabei ${had === 1 ? 'wird dein Exemplar' : `werden deine ${had} Exemplare`} mit Barcode, Zustand und Preis entfernt.`)) return;
    g.copies = [];
  }
  if (g.copies[0]) localStorage.lastPlatform = g.copies[0].platform;
  const twin = isNew && alive().find(x => !x.digital && x.name.toLowerCase() === g.name.toLowerCase() && (x.subtitle || '') === g.subtitle);
  if (twin && wish && !confirm(`„${twin.name}“ gibt es schon. Trotzdem auf den Wunschzettel setzen?`)) return;
  if (twin && !wish && confirm(`„${twin.name}“ gibt es schon. Als weiteres Exemplar hinzufügen?`)) g = {...twin, copies:[...twin.copies, ...g.copies]};
  await save(g); leaveForm();
}

/* Unterseiten decken alles ab, die Seite dahinter ist nicht bedienbar. */
function page(title, html) {
  const d = $('#dlg');
  d.innerHTML = `<div class="bar"><button class="round" data-act="close" aria-label="Zurück">‹</button></div><h1 tabindex="-1" autofocus>${title}</h1>${html}`;
  if (!d.open) d.showModal();
  document.documentElement.classList.add('locked');
  d.querySelector('h1').focus(); d.scrollTop = 0;
}

/* Scanner */
function closeDlg() { stopScan?.(); stopScan = null; $('#dlg').close(); document.documentElement.classList.remove('locked'); }
async function scan(done) {
  page('Barcode scannen', `<video id="v" playsinline muted></video><p id="msg">Halte den Barcode ruhig vor die Kamera.</p>
  <form id="m" class="group"><label><input id="code" inputmode="numeric" placeholder="Oder Nummer eintippen"><button class="pill">OK</button></label></form>`);
  let stopped = false, ctl;
  stopScan = () => { stopped = true; ctl?.stop(); };
  const found = code => { closeDlg(); done(code); };
  $('#m').onsubmit = e => { e.preventDefault(); const c = $('#code').value.trim(); if (c) found(c); };
  try {
    const reader = new ZXingBrowser.BrowserMultiFormatOneDReader();
    ctl = await reader.decodeFromConstraints({video:{facingMode:'environment'}}, $('#v'), r => { if (r && !stopped) found(r.getText()); });
    if (stopped) ctl.stop();
  } catch { if (!stopped) $('#msg').textContent = 'Keine Kamera verfügbar. Erlaube den Zugriff oder tippe die Nummer ein.'; }
}
const norm = c => (c || '').replace(/\D/g, '').replace(/^0+/, '');
const byCode = code => alive().filter(g => g.id !== draft?.id && g.copies.some(c => norm(c.barcode) === norm(code)));
function answer(code) {
  const hits = byCode(code);
  page('Ergebnis', (hits.length ? `<p class="big">✅ Hast du schon</p>${hits.map(g => card(g, 0)).join('')}`
    : `<p class="big">❓ Barcode nicht gespeichert</p><p>${esc(code)}</p><p>Prüfe zur Sicherheit auch den Titel.</p>`)
    + `<div class="row"><button class="pill" id="again">Weiter scannen</button>${hits.length ? '' : '<button class="pill" id="create">Erfassen</button>'}</div>`);
  $('#again').onclick = () => scan(answer);
  if (!hits.length) $('#create').onclick = () => { closeDlg(); startForm(null, code); };
}

/* Eigene Logos: PNG behält den transparenten Hintergrund, bleibt privat (nicht im Repository).
   Sie liegen in IndexedDB, weil für viele Logos der Platz in localStorage nicht reicht.
   Schlüssel: Herstellername, oder 'p:' + Konsolenname. */
let ldb, logoCache = {};
const logos = () => logoCache;
const isLogo = k => !!MAKERS[k] || (k.startsWith('p:') && [...PLATFORMS, 'Steam'].includes(k.slice(2)));
function saveLogos(entries) {
  return new Promise((ok, no) => {
    const t = ldb.transaction('logos', 'readwrite');
    for (const [k, v] of Object.entries(entries)) t.objectStore('logos').put(v, k);
    t.oncomplete = () => { Object.assign(logoCache, entries); ok(); }; t.onerror = t.onabort = () => no(t.error);
  });
}
async function openLogos() {
  const r = indexedDB.open('logos', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('logos');
  ldb = await req(r);
  const store = ldb.transaction('logos').objectStore('logos');
  const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
  logoCache = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  /* Alte Logos übernehmen; erst danach am alten Ort löschen. */
  if (localStorage.logos) { await saveLogos({...JSON.parse(localStorage.logos), ...logoCache}); delete localStorage.logos; }
}
async function setLogo(input) {
  try {
    const url = URL.createObjectURL(input.files[0]), img = new Image();
    img.src = url; await img.decode(); URL.revokeObjectURL(url);
    const w = img.naturalWidth || 300, h = img.naturalHeight || 300, k = Math.min(1, 320 / Math.max(w, h));
    const c = Object.assign(document.createElement('canvas'), {width:w * k, height:h * k});
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    await saveLogos({[input.dataset.logo]:c.toDataURL('image/png')});
    input.parentElement.firstChild.textContent = '✓ ' + input.dataset.name; render();
  } catch { alert('Das Logo konnte nicht gespeichert werden.'); }
}

/* Sicherung: Erinnerung, wenn seit der letzten Sicherung genug geändert wurde. */
const REMIND_DAYS = 14, REMIND_CHANGES = 10, SNOOZE_DAYS = 3;
const days = iso => Math.floor((Date.now() - new Date(iso)) / 864e5);
const changed = () => [...games, ...items].filter(g => !localStorage.lastBackup || g.updatedAt > localStorage.lastBackup).length;
function due() {
  const n = changed(), last = localStorage.lastBackup;
  if (!n || Date.now() < +(localStorage.backupSnooze || 0)) return false;
  return last ? n >= REMIND_CHANGES || days(last) >= REMIND_DAYS : alive().length + liveItems().length > 0;
}
function lastText() {
  const last = localStorage.lastBackup;
  if (!last) return 'Noch nie gesichert.';
  const d = days(last), n = changed();
  return `Letzte Sicherung: ${new Date(last).toLocaleDateString('de-DE')}${d > 0 ? ` (vor ${d} ${d === 1 ? 'Tag' : 'Tagen'})` : ''}. ${n ? `Seitdem ${n} ${n === 1 ? 'Änderung' : 'Änderungen'}.` : 'Alles gesichert.'}`;
}
const reminder = () => due() ? `<div class="remind"><b>Zeit für eine Sicherung</b><p>${lastText()}</p><div class="row"><button class="pill" data-act="backup">Jetzt sichern</button><button class="pill" data-act="later">Später</button></div></div>` : '';
/* iPhone: Teilen-Menü („In Dateien sichern“). Sonst normaler Download. */
async function backup() {
  const stamp = now(), name = `ludostash-sicherung-${stamp.slice(0, 10)}.json`;
  const file = new File([JSON.stringify({games, consoles:items, logos:logos()})], name, {type:'application/json'});
  let shared = false;
  if (navigator.canShare?.({files:[file]})) {
    try { await navigator.share({files:[file]}); shared = true; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!shared) {
    const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(file), download:name});
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  localStorage.lastBackup = stamp; delete localStorage.backupSnooze;
  if ($('#last')) $('#last').textContent = lastText();
  if (!draft) render();
}

/* Einstellungen und Sortierung */
function theme() {
  const t = localStorage.theme || 'schrank';
  document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  $('meta[name=theme-color]').content = t === 'schrank' ? '#2a170d' : '#e8d4fb';
}
function settings() {
  const mine = alive().filter(owned), value = mine.flatMap(g => g.copies).reduce((s, c) => s + (+c.price || 0), 0);
  const done = mine.length ? Math.round(mine.filter(g => g.status === 'durch').length / mine.length * 100) : 0;
  page('Einstellungen', `<h2>Statistik</h2><p>${mine.length} Spiele · ${done} % durchgespielt · Kaufwert ${value.toFixed(2)} €${steamGames().length ? ` · dazu ${steamGames().length} auf Steam` : ''}</p>
  <h2>Bilder</h2><div class="group"><button class="action" data-act="logos">Logos ›</button></div>
  <h2>Darstellung</h2><div class="group">${pick('theme', 'Modus', [['schrank','Alter Schrank'],['system','System'],['light','Hell'],['dark','Dunkel']], localStorage.theme || 'schrank')}</div>
  ${syncSection()}
  <h2>Sicherung</h2><div class="group"><button class="action" id="exp">Exportieren</button><label class="action">Sicherung einlesen<input id="imp" type="file" accept=".json,application/json" hidden></label></div>
  <p class="hint" id="last">${lastText()}</p>
  <p class="hint">Der Sync ersetzt keine Sicherung. Speichere sie außerhalb der App, z. B. in iCloud Drive.</p>`);
  $('[name=theme]').onchange = e => { localStorage.theme = e.target.value; theme(); };
  $('#exp').onclick = backup;
  $('#imp').onchange = async e => {
    try {
      const file = JSON.parse(await e.target.files[0].text()), data = file.games;
      if (!Array.isArray(data) || !data.every(g => g.id && typeof g.name === 'string' && Array.isArray(g.copies) && STATUS[g.status] && typeof g.createdAt === 'string')) throw 0;
      /* Geräte gibt es erst in neueren Sicherungen. */
      const things = file.consoles || [];
      if (!Array.isArray(things) || !things.every(x => x.id && typeof x.name === 'string' && typeof x.createdAt === 'string')) throw 0;
      const had = new Map(items.map(x => [x.id, x.updatedAt]));
      const newer = things.filter(x => !had.has(x.id) || x.updatedAt > had.get(x.id));
      const have = new Map(games.map(g => [g.id, g.updatedAt]));
      const fresh = data.filter(g => !have.has(g.id) || g.updatedAt > have.get(g.id));
      await put(fresh);
      await putItems(newer); await loadItems();
      /* Logos nur ergänzen, vorhandene bleiben. Ältere Sicherungen haben keine. */
      const extra = Object.entries(file.logos || {}).filter(([k, v]) => isLogo(k) && String(v).startsWith('data:image/'));
      const missing = extra.filter(([k]) => !logos()[k]);
      let added = 0;
      try { await saveLogos(Object.fromEntries(missing)); added = missing.length; } catch {}
      await load(); closeDlg(); alert(`${fresh.length + newer.length} Einträge übernommen.` + (added ? ` ${added} ${added === 1 ? 'Logo' : 'Logos'} ergänzt.` : ''));
    } catch { alert('Diese Datei ist keine gültige Sicherung.'); }
  };
}
function logoPage() {
  const row = (key, name) => `<label class="action">${logos()[key] ? '✓' : '+'} ${esc(name)}<input type="file" accept="image/*" data-logo="${esc(key)}" data-name="${esc(name)}" hidden></label>`;
  page('Logos', `<p class="hint">✓ = Logo vorhanden. Antippen zum Hinzufügen oder Ersetzen.</p>` + Object.entries(MAKERS).map(([n, [, ps]]) =>
    `<h2>${n}</h2><div class="group">${row(n, ps.length > 1 ? 'Hersteller-Logo' : 'Logo')}${ps.length > 1 ? ps.flatMap(p => p === 'PC' ? [p, 'Steam'] : [p]).map(p => row('p:' + p, p)).join('') : ''}</div>`).join(''));
  /* Zurück führt wieder zu den Einstellungen. */
  $('#dlg [data-act=close]').dataset.act = 'settings';
}
function sortMenu() {
  /* Auf der Schrank-Übersicht werden die Schränke sortiert, sonst die Spiele. */
  const shelves = tab === 'liste' && !maker, consoles = consoleLevel(), cur = consoles ? consoleSort() : shelves ? shelfSort() : sort;
  page('Sortieren', `<div class="group">${Object.entries(consoles ? CONSOLESORTS : shelves ? SHELFSORTS : SORTS).map(([k, t]) => `<button class="action" data-sort="${k}">${cur === k ? '✓ ' : ''}${t}</button>`).join('')}</div>`);
}

/* Bedienung */
document.addEventListener('click', async e => {
  const t = e.target.closest('button, .card'); if (!t) return;
  const d = t.dataset, cardEl = t.closest('.card');
  if (d.tab) { if (draft) { collect(); if (draft.name.trim() && !confirm('Eingaben ohne Speichern verwerfen?')) return; } if (d.tab === 'neu') return startForm(); draft = null; if (d.tab === 'liste') { maker = null; filter = ''; } tab = d.tab; render(); return scrollTo(0, 0); }
  if (d.gid) return itemPage(d.gid);
  if (d.act === 'additem') return itemPage();
  if (cardEl) {
    const g = games.find(x => x.id === cardEl.dataset.id);
    if ('star' in d) { await save({...g, next:g.next == null ? Date.now() : null}); if ($('#dlg').open) closeDlg(); return; }
    if (d.mv) {
      const q = queue(), i = q.findIndex(x => x.id === g.id), j = i + +d.mv;
      if (j < 0 || j >= q.length) return;
      [q[i], q[j]] = [q[j], q[i]]; q.forEach((x, n) => { x.next = n; x.updatedAt = now(); });
      await put(q); return load();
    }
    if ($('#dlg').open) closeDlg();
    return startForm(g);
  }
  if (d.seg) { seg = d.seg; render(); }
  else if (d.maker) { maker = d.maker; filter = ''; render(); scrollTo(0, 0); }
  else if (d.filter !== undefined) { const enter = consoleLevel(); filter = d.filter; render(); if (enter) scrollTo(0, 0); }
  else if (d.sort) { if (consoleLevel()) localStorage.consoleSort = d.sort; else if (tab === 'liste' && !maker) localStorage.shelfSort = d.sort; else sort = d.sort; closeDlg(); render(); }
  else if (d.scan !== undefined) {
    collect(); const c = draft.copies[+d.scan];
    scan(code => { c.barcode = code; render(); const hit = byCode(code)[0]; if (hit) alert(`Hast du schon: ${hit.name}`); });
  }
  else if (d.delcopy !== undefined) { collect(); draft.copies.splice(+d.delcopy, 1); render(); }
  else if (d.delphoto !== undefined) { collect(); d.delphoto === 'cover' ? draft.photo = null : draft.photos.splice(+d.delphoto, 1); render(); }
  else if (d.act === 'addcopy') { collect(); draft.copies.push(newCopy()); render(); }
  else if (d.act === 'del') { if (confirm(`„${draft.name}“ wirklich löschen?`)) { const {isNew, wish, ...g} = draft; await save({...g, deletedAt:now()}); leaveForm(); } }
  else if (d.act === 'cancel') leaveForm();
  else if (d.act === 'back') { if (filter && MAKERS[maker]?.[1].length > 1) filter = ''; else { maker = null; filter = ''; } render(); }
  else if (d.act === 'check') scan(answer);
  else if (d.act === 'backup') await backup();
  else if (d.act === 'later') { localStorage.backupSnooze = Date.now() + SNOOZE_DAYS * 864e5; render(); }
  else if (d.act === 'settings') settings();
  else if (d.act === 'logos') logoPage();
  else if (d.act === 'steam') steamPage();
  else if (d.act === 'sort') sortMenu();
  else if (d.act === 'close') closeDlg();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; $('#results').innerHTML = results(); } });
document.addEventListener('submit', e => { if (e.target.id === 'f') { e.preventDefault(); submit(); } });
document.addEventListener('change', async e => {
  const t = e.target; if (t.dataset.logo && t.files[0]) return setLogo(t);
  if (t.name === 'status' && t.closest('#f')) {
    collect();
    if (!draft.wish && !draft.copies.length && !draft.digital) { draft.copies = [newCopy()]; return render(); }
    $('#ex').hidden = draft.wish; const tile = $('#f .scan'); if (tile) tile.hidden = draft.wish;
    return;
  }
  if (!['shoot','pickc','more'].includes(t.id)) return;
  try {
    const imgs = await Promise.all([...t.files].map(shrink));
    if (!imgs.length) return;
    collect(); if (t.id === 'more') draft.photos.push(...imgs); else draft.photo = imgs[0];
    render();
  } catch { alert('Das Foto konnte nicht gelesen werden.'); }
});
$('#dlg').addEventListener('cancel', e => { e.preventDefault(); closeDlg(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
theme();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
const ready = Promise.all([open(), openItems(), openLogos()]).then(async ([d, g]) => { db = d; idb = g; await loadItems(); return load(); }).catch(e => alert('Speicher nicht verfügbar: ' + e));
