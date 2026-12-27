'use strict';
/* Online-Sync mit Firebase (REST, ohne SDK). Die App speichert immer zuerst auf dem Gerät;
   ohne Netz oder ohne Anmeldung passiert hier nichts. Pro Eintrag gewinnt die neuere Änderung.
   Im Repository steht kein Schlüssel: die Konfiguration wird in der App eingefügt. */
const stored = (k, d) => { try { return JSON.parse(localStorage[k]); } catch { return d; } };
const fbConfig = () => stored('fbConfig', null), fbUser = () => stored('fbUser', null);
let token = null, running = false, again = false, timer, syncMsg = '';

function parseConfig(text) {
  const get = k => text.match(new RegExp(k + `["']?\\s*:\\s*["']([^"']+)["']`))?.[1];
  const apiKey = get('apiKey'), projectId = get('projectId');
  return apiKey && projectId ? {apiKey, projectId} : null;
}
async function call(url, opts) {
  const r = await fetch(url, opts), body = await r.json().catch(() => ({}));
  if (r.ok) return body;
  const err = (Array.isArray(body) ? body[0] : body).error || {};
  throw Object.assign(new Error(err.message || 'Fehler ' + r.status), {status:r.status});
}
const json = data => ({method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});

async function login(email, password) {
  const r = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${fbConfig().apiKey}`, json({email, password, returnSecureToken:true}));
  /* Gespeichert wird nur das Anmelde-Token, nie das Passwort. */
  localStorage.fbUser = JSON.stringify({uid:r.localId, email, refresh:r.refreshToken});
  token = null;
}
async function idToken() {
  if (token && Date.now() < token.until) return token.id;
  const u = fbUser();
  const r = await call(`https://securetoken.googleapis.com/v1/token?key=${fbConfig().apiKey}`,
    {method:'POST', body:new URLSearchParams({grant_type:'refresh_token', refresh_token:u.refresh})});
  localStorage.fbUser = JSON.stringify({...u, refresh:r.refresh_token});
  token = {id:r.id_token, until:Date.now() + (r.expires_in - 60) * 1000};
  return token.id;
}
const root = () => `projects/${fbConfig().projectId}/databases/(default)/documents`;
const userPath = () => `${root()}/users/${fbUser().uid}`;
async function api(path, data) {
  const auth = {Authorization:'Bearer ' + await idToken()};
  const o = data ? json(data) : {headers:{}};
  Object.assign(o.headers, auth);
  return call('https://firestore.googleapis.com/v1/' + path, o);
}
const write = (kind, id, fields) => api(root() + ':commit', {writes:[{
  update:{name:`${userPath()}/${kind}/${id}`, fields:Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, {stringValue:v}]))},
  updateTransforms:[{fieldPath:'syncedAt', setToServerValue:'REQUEST_TIME'}]}]});

/* Alles, was seit dem letzten Abgleich online neu ist, in Häppchen. */
async function changes(kind, since) {
  const out = []; let last = null;
  for (;;) {
    const q = {from:[{collectionId:kind}], limit:100,
      where:{fieldFilter:{field:{fieldPath:'syncedAt'}, op:'GREATER_THAN_OR_EQUAL', value:{timestampValue:since}}},
      orderBy:['syncedAt', '__name__'].map(f => ({field:{fieldPath:f}, direction:'ASCENDING'}))};
    if (last) q.startAt = {values:[last.fields.syncedAt, {referenceValue:last.name}], before:false};
    const docs = (await api(userPath() + ':runQuery', {structuredQuery:q})).filter(x => x.document).map(x => x.document);
    out.push(...docs);
    if (docs.length < 100) return out;
    last = docs[docs.length - 1];
  }
}

/* Fotos liegen einzeln online (ein Eintrag darf höchstens 1 MB groß sein). */
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function pack(rec, state) {
  const out = structuredClone(rec);
  const up = async data => {
    if (!data?.startsWith?.('data:')) return data;
    const h = await hash(data);
    if (!state.photos[h]) { await write('photos', h, {data}); state.photos[h] = 1; }
    return 'ph:' + h;
  };
  if (out.photo) out.photo = await up(out.photo);
  if (out.photos) for (let i = 0; i < out.photos.length; i++) out.photos[i] = await up(out.photos[i]);
  return out;
}
async function unpack(rec, local, state) {
  const known = new Map();
  for (const d of [local?.photo, ...(local?.photos || [])]) if (d) known.set('ph:' + await hash(d), d);
  const down = async ref => {
    if (!ref?.startsWith?.('ph:')) return ref;
    const data = known.get(ref) || (await api(`${userPath()}/photos/${ref.slice(3)}`)).fields.data.stringValue;
    state.photos[ref.slice(3)] = 1;
    return data;
  };
  if (rec.photo) rec.photo = await down(rec.photo);
  if (rec.photos) for (let i = 0; i < rec.photos.length; i++) rec.photos[i] = await down(rec.photos[i]);
  return rec;
}

/* Die drei Bereiche: Spiele, Geräte, Logos. */
const rawPut = put, rawPutItems = putItems;
const localOne = (database, store, id) => req(database.transaction(store).objectStore(store).get(id));
const KINDS_SYNC = {
  games:{all:() => req(db.transaction('games').objectStore('games').getAll()), one:id => localOne(db, 'games', id), put:r => rawPut([r]),
    ok:r => r.id && typeof r.name === 'string' && Array.isArray(r.copies)},
  items:{all:() => req(idb.transaction('items').objectStore('items').getAll()), one:id => localOne(idb, 'items', id), put:r => rawPutItems([r]),
    ok:r => r.id && typeof r.name === 'string'}
};

async function syncKind(kind, state) {
  const k = KINDS_SYNC[kind]; let pulled = 0, pushed = 0;
  let newest = state.cursor[kind];
  const since = newest ? new Date(Date.parse(newest) - 60000).toISOString() : '1970-01-01T00:00:00Z';
  for (const doc of await changes(kind, since)) {
    const remote = JSON.parse(doc.fields.json.stringValue), key = kind + '/' + remote.id;
    if (k.ok(remote)) {
      const before = await k.one(remote.id), mine = before?.updatedAt || '', theirs = remote.updatedAt || '';
      if (!before || theirs > mine) {
        const full = await unpack(remote, before, state);
        /* Nicht überschreiben, falls inzwischen hier gespeichert wurde. */
        if (((await k.one(remote.id))?.updatedAt || '') === mine) { await k.put(full); state.versions[key] = theirs; pulled++; }
      } else if (theirs === mine) state.versions[key] = mine;
      else delete state.versions[key];
    }
    const at = doc.fields.syncedAt.timestampValue;
    if (!newest || Date.parse(at) > Date.parse(newest)) newest = at;
  }
  state.cursor[kind] = newest; saveState(state);
  for (const rec of await k.all()) {
    const key = kind + '/' + rec.id, version = rec.updatedAt || '';
    if (state.versions[key] === version) continue;
    await write(kind, rec.id, {json:JSON.stringify(await pack(rec, state)), updatedAt:version});
    state.versions[key] = version; pushed++; saveState(state);
  }
  return pulled + pushed ? {pulled, pushed} : null;
}
async function syncLogos(state) {
  let pulled = 0;
  for (const doc of await changes('logos', '1970-01-01T00:00:00Z')) {
    const name = decodeURIComponent(doc.name.split('/').pop()), data = doc.fields.data.stringValue;
    if (!MAKERS[name] || !data.startsWith('data:image/')) continue;
    const mine = logos()[name], key = 'logos/' + name, remote = await hash(data);
    if (mine === data) state.versions[key] = remote;
    else if (!mine || state.versions[key] === await hash(mine)) {
      localStorage.logos = JSON.stringify({...logos(), [name]:data}); state.versions[key] = remote; pulled++;
    }
  }
  for (const [name, data] of Object.entries(logos())) {
    const key = 'logos/' + name, h = await hash(data);
    if (state.versions[key] === h) continue;
    await write('logos', encodeURIComponent(name), {data}); state.versions[key] = h;
  }
  saveState(state);
  return pulled;
}
const owner = () => fbConfig().projectId + '/' + fbUser().uid;
const freshState = () => ({owner:owner(), versions:{}, cursor:{}, photos:{}});
const loadState = () => { const s = stored('syncState', null); return s?.owner === owner() ? s : freshState(); };
const saveState = s => { localStorage.syncState = JSON.stringify(s); };

async function syncNow() {
  if (!fbConfig() || !fbUser()) return;
  if (!navigator.onLine) return status('Offline. Abgleich folgt, sobald du wieder Netz hast.');
  if (running) { again = true; return; }
  running = true; status('Abgleich läuft …');
  let changed = false;
  try {
    const state = loadState();
    for (const kind of Object.keys(KINDS_SYNC)) if ((await syncKind(kind, state))?.pulled) changed = true;
    if (await syncLogos(state)) changed = true;
    localStorage.lastSync = now();
    status('');
  } catch (e) {
    status(e instanceof TypeError ? 'Server nicht erreichbar. Abgleich wird später wiederholt.'
      : e.status === 403 ? 'Zugriff verweigert. Prüfe die Regeln in Firebase.'
      : /TOKEN|USER_/.test(e.message) ? 'Bitte melde dich neu an.' : 'Abgleich fehlgeschlagen: ' + e.message);
  }
  running = false;
  if (changed) {
    games = await KINDS_SYNC.games.all(); await loadItems();
    /* Nicht neu zeichnen, während getippt wird. */
    if (!draft && !document.activeElement?.matches('input,textarea,select')) render();
  }
  if (again) { again = false; schedule(); }
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(syncNow, 1500); };
put = async list => { await rawPut(list); schedule(); };
putItems = async list => { await rawPutItems(list); schedule(); };

/* Abschnitt in den Einstellungen */
const statusText = () => syncMsg || (localStorage.lastSync ? `Zuletzt abgeglichen: ${new Date(localStorage.lastSync).toLocaleString('de-DE', {dateStyle:'short', timeStyle:'short'})}` : 'Noch nicht abgeglichen.');
function status(msg) { syncMsg = msg; if ($('#syncstatus')) $('#syncstatus').textContent = statusText(); }
const syncSection = () => `<h2>Online-Sync</h2><div id="sync">${syncBody()}</div>`;
function syncBody() {
  if (!fbConfig()) return `<form id="cfg" class="group"><label><textarea name="config" rows="4" placeholder="Firebase-Codeblock hier einfügen" aria-label="Firebase-Codeblock"></textarea></label><button class="action">Übernehmen</button></form>`;
  if (!fbUser()) return `<form id="login" class="group"><label><input name="email" type="email" autocomplete="username" placeholder="E-Mail" aria-label="E-Mail" required></label>
    <label><input name="password" type="password" autocomplete="current-password" placeholder="Passwort" aria-label="Passwort" required></label><button class="action">Anmelden</button></form>
    <p class="hint" id="syncstatus">${esc(syncMsg)}</p><div class="group"><button class="action" data-sync="reset">Firebase-Codeblock ändern</button></div>`;
  return `<div class="group"><button class="action" data-sync="now">Jetzt abgleichen</button><button class="action" data-sync="logout">Abmelden</button></div>
    <p class="hint">Angemeldet als ${esc(fbUser().email)}</p><p class="hint" id="syncstatus">${esc(statusText())}</p>`;
}
const redraw = () => { if ($('#sync')) $('#sync').innerHTML = syncBody(); };
document.addEventListener('submit', async e => {
  const f = e.target; if (f.id !== 'cfg' && f.id !== 'login') return;
  e.preventDefault();
  if (f.id === 'cfg') {
    const c = parseConfig(f.elements.config.value);
    if (!c) return alert('Im Text fehlen apiKey oder projectId. Kopiere den ganzen Codeblock.');
    localStorage.fbConfig = JSON.stringify(c); return redraw();
  }
  status('Anmeldung läuft …');
  try { await login(f.elements.email.value.trim(), f.elements.password.value); }
  catch (err) {
    return status(err instanceof TypeError ? 'Keine Verbindung. Versuche es mit Internet noch einmal.'
      : /CREDENTIALS|PASSWORD|EMAIL/.test(err.message) ? 'E-Mail oder Passwort ist falsch.' : 'Anmeldung fehlgeschlagen: ' + err.message);
  }
  syncMsg = ''; redraw(); syncNow();
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-sync]')?.dataset.sync;
  if (a === 'now') syncNow();
  if (a === 'logout' && confirm('Abmelden? Deine Spiele bleiben auf diesem Gerät.')) { delete localStorage.fbUser; token = null; syncMsg = ''; redraw(); }
  if (a === 'reset') { delete localStorage.fbConfig; syncMsg = ''; redraw(); }
});
addEventListener('online', syncNow);
addEventListener('offline', () => status('Offline. Abgleich folgt, sobald du wieder Netz hast.'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
document.addEventListener('change', e => { if (e.target.dataset.logo) setTimeout(schedule, 1500); });
ready.then(syncNow);
