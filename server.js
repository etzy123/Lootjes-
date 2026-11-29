// Lootjes (her)trekken. Iedereen heeft twee namen getrokken. Iedereen vult in
// welke namen hij nog weet (0, 1 of 2); zodra iedereen zich gemeld heeft vult
// de app de ontbrekende lootjes aan uit wat er over is. Regels: nooit
// jezelf, twee verschillende namen, iedereen wordt precies twee keer getrokken.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const NAMES = (process.env.LOOTJES_NAMES || 'Jelle,Rosa,Sylvan,Mascha,Diederik,Hans,Marry,David,Yolanda')
  .split(',').map(s => s.trim()).filter(Boolean);
const ADMIN_CODE = process.env.ADMIN_CODE || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'lootjes.json');

// ---------- opslag ----------
// state.people[name] = { pin, salt, known: [..0-2 namen], got: [a, b] (na trekking) }
let state = { people: {}, drawn: false };
try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(state, null, 2));
  fs.renameSync(FILE + '.tmp', FILE);
}
const hashPin = (pin, salt) => crypto.scryptSync(String(pin).trim().toLowerCase(), salt, 32).toString('hex');
function pinOk(p, pin) {
  const a = Buffer.from(hashPin(pin, p.salt), 'hex'), b = Buffer.from(p.pin, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Hoe vaak is iedereen al getrokken door mensen die het nog weten?
function counts(exclude) {
  const c = Object.fromEntries(NAMES.map(n => [n, 0]));
  for (const [who, p] of Object.entries(state.people))
    if (who !== exclude) p.known.forEach(g => c[g]++);
  return c;
}

// ---------- trekking voor de vergeters ----------
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function drawForgotten() {
  const todo = shuffle(NAMES.filter(n => state.people[n].known.length < 2));
  const cap = counts();
  for (const n of NAMES) cap[n] = 2 - cap[n];
  const result = {};
  // Backtracking in willekeurige volgorde: vindt een geldige verdeling als die bestaat.
  function go(i) {
    if (i === todo.length) return true;
    const me = todo[i], known = state.people[me].known;
    const opts = shuffle(NAMES.filter(n => n !== me && !known.includes(n) && cap[n] > 0));
    const picks = known.length === 1 ? opts.map(x => [x])
      : opts.flatMap((x, a) => opts.slice(a + 1).map(y => [x, y]));
    for (const pick of picks) {
      pick.forEach(x => cap[x]--); result[me] = pick;
      if (go(i + 1)) return true;
      pick.forEach(x => cap[x]++);
    }
    return false;
  }
  if (!go(0)) return false;
  for (const n of NAMES) state.people[n].got = [...state.people[n].known, ...(result[n] || [])];
  return true;
}
let drawError = '';
function maybeDraw() {
  if (state.drawn || !NAMES.every(n => state.people[n])) return;
  const total = Object.values(counts());
  if (total.some(c => c > 2)) { drawError = 'Iemand is vaker dan twee keer gekozen. Controleer de ingevulde namen.'; return; }
  if (drawForgotten()) { state.drawn = true; drawError = ''; save(); }
  else drawError = 'Met de ingevulde namen gaat het niet op (bijv. iemand zou zichzelf moeten trekken). Laat iemand zijn invoer aanpassen.';
}

// ---------- html ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const page = (title, body) => `<!doctype html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{--bg:#f6f1ea;--card:#fff;--ink:#222;--muted:#777;--acc:#b5362b;--ok:#2e7d4f}
@media(prefers-color-scheme:dark){:root{--bg:#1b1918;--card:#272422;--ink:#eee;--muted:#aaa;--acc:#e0645a;--ok:#5fbf86}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;padding:24px 16px}
main{max-width:520px;margin:0 auto}.card{background:var(--card);border-radius:14px;padding:20px;box-shadow:0 2px 12px #0001;margin-bottom:16px}
h1{font-size:1.5rem;margin:0 0 8px}a{color:var(--acc)}
input,select{width:100%;font:inherit;padding:10px;border:1px solid #8886;border-radius:8px;background:transparent;color:inherit;margin:4px 0 10px}
select option{color:#222}button{font:inherit;background:var(--acc);color:#fff;border:0;border-radius:8px;padding:10px 16px;cursor:pointer;margin-top:6px}
.muted{color:var(--muted);font-size:.9rem}.err{color:var(--acc);font-weight:600}
ul.people{list-style:none;padding:0;margin:0}ul.people li a{display:flex;justify-content:space-between;padding:12px 4px;border-bottom:1px solid #8883;text-decoration:none;color:inherit}
.tag{font-size:.85rem;color:var(--muted)}.tag.ok{color:var(--ok)}
label.choice{display:block;border:1px solid #8885;border-radius:10px;padding:12px;margin:8px 0;cursor:pointer}
.names{font-size:2rem;font-weight:700;text-align:center;margin:16px 0}
</style></head><body><main>${body}</main></body></html>`;
const back = '<p><a href="/">← Terug naar overzicht</a></p>';

function home() {
  const done = NAMES.filter(n => state.people[n]).length;
  const rows = NAMES.map(n => {
    const p = state.people[n];
    const tag = !p ? '<span class="tag">nog niet gemeld</span>'
      : p.known.length === 2 ? '<span class="tag ok">✓ ingevuld</span>'
      : state.drawn ? '<span class="tag ok">✓ aangevuld</span>' : '<span class="tag">🎲 wacht op trekking</span>';
    return `<li><a href="/p/${encodeURIComponent(n)}"><b>${esc(n)}</b>${tag}</a></li>`;
  }).join('');
  const status = state.drawn
    ? '<p><b>De trekking is klaar.</b> Wie iets vergeten was: klik op je naam en vul je pincode in.</p>'
    : `<p>${done} van ${NAMES.length} gemeld. Zodra iedereen zich gemeld heeft, vult de app de vergeten lootjes aan.</p>`;
  return page('Lootjes', `<div class="card"><h1>🎁 Lootjes</h1>
<p>Klik op je naam en vul in wie je nog weet: twee, één of geen. Wat je vergeten bent, trekt de app opnieuw voor je uit de namen die over zijn.</p>
${status}${drawError ? `<p class="err">${esc(drawError)}</p>` : ''}<ul class="people">${rows}</ul></div>`);
}

function personForm(name, err = '', keep = {}) {
  const p = state.people[name];
  const opts = sel => `<option value="">— weet ik niet meer —</option>` + NAMES.filter(n => n !== name)
    .map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const e = err ? `<p class="err">${esc(err)}</p>` : '';
  const act = `/p/${encodeURIComponent(name)}`;

  if (p && !keep.edit) {
    const what = state.drawn ? 'Vul je pincode in om je lootjes te zien' : 'Vul je pincode in om je invoer te bekijken of te wijzigen';
    return page(name, `<div class="card"><h1>Hoi ${esc(name)}</h1>${e}<p>${what}.</p>
<form method="post" action="${act}"><input type="hidden" name="action" value="view">
<input name="pin" type="password" inputmode="numeric" placeholder="Pincode" required autofocus><button>Bekijk</button></form>
<p class="muted">Pincode vergeten? Vraag de organisator om je te resetten.</p></div>${back}`);
  }
  if (state.drawn) return page(name, `<div class="card"><h1>De trekking is al gedaan</h1><p>Vraag de organisator om hulp.</p></div>${back}`);

  const pinField = keep.edit
    ? `<input type="hidden" name="pin" value="${esc(keep.pin)}">`
    : `<p><b>Kies een pincode</b> <span class="muted">(zodat alleen jij je lootjes kunt zien)</span></p>
<input name="pin" type="password" inputmode="numeric" minlength="4" placeholder="Minstens 4 tekens" required value="${esc(keep.pin || '')}">`;
  return page(name, `<div class="card"><h1>Hoi ${esc(name)}</h1>${e}
<form method="post" action="${act}"><input type="hidden" name="action" value="save">
<p>Wie had je getrokken? Weet je een naam niet meer, laat die dan op <i>"weet ik niet meer"</i> staan. Dan trekt de app er een nieuwe voor je.</p>
<label>Lootje 1<select name="a">${opts(keep.a ?? p?.known?.[0])}</select></label>
<label>Lootje 2<select name="b">${opts(keep.b ?? p?.known?.[1])}</select></label>
${pinField}<button>Opslaan</button></form></div>${back}`);
}

function result(name, pin = '') {
  const p = state.people[name];
  const edit = state.drawn ? '' : `<form method="post" action="/p/${encodeURIComponent(name)}"><input type="hidden" name="action" value="view"><input type="hidden" name="edit" value="1">
<input type="hidden" name="pin" value="${esc(pin)}"><button>Invoer wijzigen</button></form>`;
  if (p.known.length < 2 && !state.drawn) {
    const k = p.known.length ? `Je weet nog: <b>${esc(p.known[0])}</b>. Je ontbrekende lootje` : 'Je lootjes worden';
    return page(name, `<div class="card"><h1>Nog even geduld, ${esc(name)}</h1>
<p>${k} getrokken zodra iedereen zich gemeld heeft. Kom dan terug en vul je pincode opnieuw in.</p>${edit}</div>${back}`);
  }
  const names = (p.got || p.known).map(g => `${esc(g)}${p.known.includes(g) || p.known.length === 2 ? '' : ' <span class="tag ok">(nieuw)</span>'}`);
  return page(name, `<div class="card" style="text-align:center"><h1>Hoi ${esc(name)} 👋</h1>
<button onclick="this.hidden=true;document.getElementById('r').hidden=false">Toon mijn lootjes</button>
<div id="r" hidden><p>Jouw lootjes:</p><div class="names">${names[0]}<br>&amp;<br>${names[1]}</div></div>${edit}</div>${back}`);
}

function admin(code, msg = '') {
  const rows = NAMES.map(n => `<li style="display:flex;justify-content:space-between;align-items:center;padding:6px 0">${esc(n)} <span class="tag">${state.people[n] ? `weet er ${state.people[n].known.length}` : '—'}</span>
<form method="post" action="/admin" style="margin:0"><input type="hidden" name="code" value="${esc(code)}"><input type="hidden" name="reset" value="${esc(n)}"><button style="padding:4px 10px;margin:0">Reset</button></form></li>`).join('');
  return page('Beheer', `<div class="card"><h1>Beheer</h1>${msg ? `<p>${esc(msg)}</p>` : ''}
<p class="muted">Een reset wist iemands invoer en pincode. Na de trekking zet een reset de trekking terug: alle vergeters krijgen dan later nieuwe namen.</p>
<ul class="people">${rows}</ul>
<form method="post" action="/admin"><input type="hidden" name="code" value="${esc(code)}"><input type="hidden" name="reset" value="__ALL__">
<button onclick="return confirm('Alles wissen?')">Alles wissen</button></form></div>${back}`);
}

// ---------- server ----------
function send(res, status, html) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  res.end(html);
}
function readBody(req, cb) {
  let body = '';
  req.on('data', c => { body += c; if (body.length > 1e4) req.destroy(); });
  req.on('end', () => cb(new URLSearchParams(body)));
}
function undraw() {
  if (!state.drawn) return;
  state.drawn = false;
  for (const p of Object.values(state.people)) delete p.got;
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') return res.end('ok');
  if (req.method === 'GET' && url.pathname === '/') return send(res, 200, home());

  const m = url.pathname.match(/^\/p\/([^/]+)$/);
  const name = m && NAMES.find(n => n === decodeURIComponent(m[1]));
  if (m && !name) return send(res, 404, page('Onbekend', `<div class="card"><h1>Onbekende naam</h1></div>${back}`));
  if (name && req.method === 'GET') return send(res, 200, personForm(name));
  if (name && req.method === 'POST') return readBody(req, f => {
    const p = state.people[name];
    const pin = (f.get('pin') || '').trim();
    if (f.get('action') === 'view') {
      if (!p || !pinOk(p, pin)) return send(res, 403, personForm(name, 'Verkeerde pincode.'));
      if (!state.drawn && f.get('edit') !== null) return send(res, 200, personForm(name, '', { edit: true, pin }));
      return send(res, 200, result(name, pin));
    }
    if (f.get('action') !== 'save' || state.drawn) return send(res, 400, personForm(name));
    const a = f.get('a') || '', b = f.get('b') || '';
    const keep = { a, b, pin, edit: !!p };
    if (p && !pinOk(p, pin)) return send(res, 403, personForm(name, 'Verkeerde pincode.'));
    if (!p && pin.length < 4) return send(res, 400, personForm(name, 'Kies een pincode van minstens 4 tekens.', keep));
    const known = [a, b].filter(Boolean);
    if (known.some(x => !NAMES.includes(x))) return send(res, 400, personForm(name, 'Onbekende naam.', keep));
    if (known.length === 2 && a === b) return send(res, 400, personForm(name, 'Kies twee verschillende namen.', keep));
    if (known.includes(name)) return send(res, 400, personForm(name, 'Je kunt jezelf niet getrokken hebben.', keep));
    const c = counts(name);
    const full = known.filter(x => c[x] >= 2);
    if (full.length) return send(res, 400, personForm(name, `${full.join(' en ')} is al twee keer door anderen ingevuld. Klopt het wel? Overleg even met de groep.`, keep));
    const salt = p?.salt || crypto.randomBytes(16).toString('hex');
    state.people[name] = { salt, pin: p?.pin || hashPin(pin, salt), known };
    save();
    maybeDraw();
    send(res, 200, result(name, pin));
  });

  if (url.pathname === '/admin') {
    if (req.method === 'GET') {
      if (!ADMIN_CODE || url.searchParams.get('code') !== ADMIN_CODE) return send(res, 403, page('Beheer', '<div class="card"><h1>Geen toegang</h1></div>'));
      return send(res, 200, admin(ADMIN_CODE));
    }
    return readBody(req, f => {
      if (!ADMIN_CODE || f.get('code') !== ADMIN_CODE) return send(res, 403, page('Beheer', '<div class="card"><h1>Geen toegang</h1></div>'));
      const r = f.get('reset');
      if (r === '__ALL__') { state = { people: {}, drawn: false }; drawError = ''; }
      else if (NAMES.includes(r)) { undraw(); delete state.people[r]; drawError = ''; }
      save();
      send(res, 200, admin(ADMIN_CODE, r === '__ALL__' ? 'Alles gewist.' : `${r} is gereset.`));
    });
  }
  send(res, 404, page('Niet gevonden', `<div class="card"><h1>Niet gevonden</h1></div>${back}`));
}).listen(PORT, () => console.log(`Lootjes op poort ${PORT}`));
