/* Giving Directions — juego de orientación (pestaña 2). Mapa y personaje originales. */
(() => {
'use strict';
const T = 64, COLS = 15, ROWS = 11, TILT = 52;
const HS = { 1: 'Main Street', 5: 'Pine Street', 9: 'Elm Street' };
const VS = { 1: 'First Avenue', 7: 'Second Avenue', 13: 'Maple Avenue' };
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
const isRoad = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && (y in HS || x in VS);
const isCross = (x, y) => (y in HS) && (x in VS);

const P = {
  library:   { en: 'public library', es: 'la biblioteca', x: 2, y: 0, w: 2, h: 1, c: '#c9734a', z: 43, door: [3, 1] },
  gas:       { en: 'gas station', es: 'la gasolinera', x: 4, y: 0, w: 3, h: 1, c: '#e8b931', z: 16, door: [5, 1] },
  post:      { en: 'post office', es: 'la oficina de correos', x: 8, y: 0, w: 2, h: 1, c: '#2f63c9', z: 37, door: [8, 1] },
  gym:       { en: 'gym', es: 'el gimnasio', x: 10, y: 0, w: 3, h: 1, c: '#e0663c', z: 31, door: [11, 1] },
  bank:      { en: 'bank', es: 'el banco', x: 0, y: 2, w: 1, h: 3, c: '#d8c48a', z: 50, door: [1, 3] },
  park:      { en: 'park', es: 'el parque', x: 2, y: 2, w: 5, h: 3, c: '#3f9a5a', z: 0, door: [4, 5] },
  grocery:   { en: 'grocery store', es: 'la tienda de víveres', x: 8, y: 2, w: 2, h: 3, c: '#3aa57c', z: 29, door: [7, 3] },
  drugstore: { en: 'drugstore', es: 'la droguería', x: 10, y: 2, w: 2, h: 3, c: '#f1eee6', z: 40, door: [10, 5] },
  shoes:     { en: 'shoe store', es: 'la zapatería', x: 12, y: 2, w: 1, h: 3, c: '#7ec3e6', z: 25, door: [12, 5] },
  dept:      { en: 'department store', es: 'el almacén', x: 14, y: 2, w: 1, h: 3, c: '#f0a5c0', z: 56, door: [13, 3] },
  market:    { en: 'supermarket', es: 'el supermercado', x: 0, y: 6, w: 1, h: 3, c: '#ef6f5e', z: 27, door: [1, 7] },
  hotel:     { en: 'hotel', es: 'el hotel', x: 2, y: 6, w: 5, h: 3, c: '#4a7bd8', z: 68, door: [4, 9] },
  restaurant:{ en: 'restaurant', es: 'el restaurante', x: 8, y: 6, w: 2, h: 3, c: '#f2c14e', z: 32, door: [8, 5] },
  cafe:      { en: 'café', es: 'el café', x: 10, y: 6, w: 3, h: 3, c: '#2bb3a7', z: 36, door: [11, 9] },
  cinema:    { en: 'cinema', es: 'el cine', x: 14, y: 6, w: 1, h: 3, c: '#7d4fd1', z: 52, door: [13, 7] },
  bus:       { en: 'bus station', es: 'la estación de bus', x: 2, y: 10, w: 3, h: 1, c: '#8a96ad', z: 21, door: [2, 9] },
  houses:    { en: 'houses', es: 'casas', x: 5, y: 10, w: 2, h: 1, c: '#c98f6b', z: 24, door: null },
  hospital:  { en: 'hospital', es: 'el hospital', x: 8, y: 10, w: 5, h: 1, c: '#eef2f7', z: 60, door: [9, 9] }
};
const TREES = [[0, 0], [14, 0], [0, 10], [14, 10], [2.5, 2.5], [6.4, 2.6], [2.6, 4.4], [6.4, 4.4], [3.3, 3.6], [5.7, 3.4]];

// rutas: inicio, destino, puntos de giro (el primero es la puerta de inicio) y pista final
const R = [
  { from: 'cafe', to: 'library', pts: [[11, 9], [7, 9], [7, 1], [3, 1]], hint: ['It\'s next to the gas station.', 'Queda al lado de la gasolinera.'] },
  { from: 'hotel', to: 'bank', pts: [[4, 9], [1, 9], [1, 3]], hint: ['It\'s across from the park.', 'Queda al frente del parque.'] },
  { from: 'bus', to: 'post', pts: [[2, 9], [7, 9], [7, 1], [8, 1]], hint: ['It\'s next to the gym.', 'Queda al lado del gimnasio.'] },
  { from: 'bank', to: 'cinema', pts: [[1, 3], [1, 5], [13, 5], [13, 7]], hint: ['It\'s across from the café.', 'Queda al frente del café.'] },
  { from: 'library', to: 'hospital', pts: [[3, 1], [7, 1], [7, 9], [9, 9]], hint: ['It\'s across from the restaurant.', 'Queda al frente del restaurante.'] },
  { from: 'gym', to: 'market', pts: [[11, 1], [7, 1], [7, 5], [1, 5], [1, 7]], hint: ['It\'s across from the hotel.', 'Queda al frente del hotel.'] },
  { from: 'cinema', to: 'gas', pts: [[13, 7], [13, 1], [5, 1]], hint: ['It\'s next to the library.', 'Queda al lado de la biblioteca.'] },
  { from: 'restaurant', to: 'bus', pts: [[8, 5], [7, 5], [7, 9], [2, 9]], hint: ['It\'s across from the hotel.', 'Queda al frente del hotel.'] },
  { from: 'post', to: 'park', pts: [[8, 1], [7, 1], [7, 5], [4, 5]], hint: ['It\'s across from the hotel. Look for the fountain!', 'Queda al frente del hotel. ¡Busca la fuente!'] },
  { from: 'dept', to: 'cafe', pts: [[13, 3], [13, 9], [11, 9]], hint: ['It\'s next to the restaurant and across from the hospital.', 'Queda al lado del restaurante y al frente del hospital.'] }
];

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five'];
const dirOf = (a, b) => b[0] > a[0] ? 1 : b[0] < a[0] ? 3 : b[1] > a[1] ? 2 : 0;
const streetOf = (a, b) => a[1] === b[1] ? HS[a[1]] : VS[a[0]];
const cap = s => s[0].toUpperCase() + s.slice(1);

function build(r) {
  const tiles = [r.pts[0].slice()], segEnd = [], steps = [];
  let prev = null;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1], d = dirOf(a, b), st = streetOf(a, b);
    let n = 0, cur = a.slice();
    while (cur[0] !== b[0] || cur[1] !== b[1]) {
      cur = [cur[0] + DIRS[d][0], cur[1] + DIRS[d][1]];
      if (!isRoad(cur[0], cur[1])) throw new Error('Ruta fuera de la calle ' + r.from + '→' + r.to + ' en ' + cur);
      tiles.push(cur);
      if (isCross(cur[0], cur[1])) n++;
    }
    segEnd.push(tiles.length - 1);
    const half = n && !isCross(b[0], b[1]);
    let go = n ? (half ? ` for ${NUM[n]} and a half blocks` : ` for ${NUM[n]} block${n > 1 ? 's' : ''}`) : '';
    let goEs = n ? (half ? ` ${n} cuadra${n > 1 ? 's' : ''} y media` : ` ${n} cuadra${n > 1 ? 's' : ''}`) : '';
    if (prev === null && n === 1 && !half && !isCross(a[0], a[1])) { go = ' to the corner'; goEs = ' hasta la esquina'; }
    if (prev === null) steps.push({ en: `Go straight ahead on ${st}${go || ' for half a block'}.`, es: `Sigue derecho por ${st}${goEs || ' media cuadra'}.` });
    else {
      const t = (d - prev + 4) % 4, lr = t === 1 ? 'right' : 'left', lrEs = t === 1 ? 'derecha' : 'izquierda';
      steps.push(n ? { en: `Turn ${lr} onto ${st} and go straight${go}.`, es: `Gira a la ${lrEs} en ${st} y sigue derecho${goEs}.` }
                   : { en: `Turn ${lr} onto ${st} and walk half a block.`, es: `Gira a la ${lrEs} en ${st} y camina media cuadra.` });
    }
    prev = d;
  }
  const dest = P[r.to], door = dest.door, f = prev;
  const bx = Math.min(Math.max(door[0], dest.x), dest.x + dest.w - 1), by = Math.min(Math.max(door[1], dest.y), dest.y + dest.h - 1);
  const v = [Math.sign(bx - door[0]), Math.sign(by - door[1])];
  const right = DIRS[(f + 1) % 4], left = DIRS[(f + 3) % 4];
  const side = v[0] === right[0] && v[1] === right[1] ? ['on your right', 'a tu derecha'] : v[0] === left[0] && v[1] === left[1] ? ['on your left', 'a tu izquierda'] : ['in front of you', 'al frente'];
  steps.push({ en: `The ${dest.en} is ${side[0]}. ${r.hint[0]}`, es: `${cap(dest.es)} queda ${side[1]}. ${r.hint[1]}`, final: true });
  return { tiles, segEnd, steps, startDir: dirOf(r.pts[0], r.pts[1]) };
}
const ROUTES = R.map(r => Object.assign({}, r, build(r)));
if (typeof window === 'undefined') { module.exports = { ROUTES, P }; return; }

/* ---------------- DOM ---------------- */
const $ = s => document.querySelector(s);
const world = $('#world'), vp = $('#viewport');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function drawWorld() {
  let h = `<div class="ground" style="width:${COLS * T}px;height:${ROWS * T}px"></div>`;
  for (const y in HS) h += `<div class="road h" style="left:0;top:${y * T}px;width:${COLS * T}px;height:${T}px"><span class="sname" style="left:${T * 2.2}px">${HS[y]}</span><span class="sname" style="left:${T * 9.2}px">${HS[y]}</span></div>`;
  for (const x in VS) h += `<div class="road v" style="left:${x * T}px;top:0;width:${T}px;height:${ROWS * T}px"><span class="sname vt" style="top:${T * 3.5}px">${VS[x]}</span><span class="sname vt" style="top:${T * 7.5}px">${VS[x]}</span></div>`;
  for (const y in HS) for (const x in VS) h += `<div class="cross" style="left:${x * T}px;top:${y * T}px;width:${T}px;height:${T}px"></div>`;
  for (const k in P) {
    const b = P[k], z = b.z;
    if (k === 'park') { h += `<div class="park" style="left:${b.x * T + 6}px;top:${b.y * T + 6}px;width:${b.w * T - 12}px;height:${b.h * T - 12}px"><div class="fountain"></div></div><div class="sign" style="left:${(b.x + b.w / 2) * T}px;top:${(b.y + b.h / 2) * T}px;--z:24px"><span>Park</span></div>`; continue; }
    h += `<div class="bld" data-id="${k}" style="left:${b.x * T + 5}px;top:${b.y * T + 5}px;width:${b.w * T - 10}px;height:${b.h * T - 10}px;--c:${b.c};--z:${z}px">
      <i class="f s"></i><i class="f e"></i><i class="f w"></i><i class="f n"></i><i class="roof"></i></div>`;
    if (b.door) h += `<div class="sign" style="left:${(b.x + b.w / 2) * T}px;top:${(b.y + b.h / 2) * T}px;--z:${z + 8}px"><span>${cap(b.en)}</span></div>`;
  }
  TREES.forEach(([x, y]) => h += `<div class="tree" style="left:${(x + .5) * T}px;top:${(y + .5) * T}px"><i></i></div>`);
  h += `<div id="trail"></div><div class="pin" id="pin"><i>FIN</i></div><div class="pin start" id="startPin"><i>INICIO</i></div>
  <div class="player" id="player"><div class="facing" id="facing"></div>
   <div class="hero" id="hero"><svg viewBox="0 0 40 64" aria-hidden="true">
    <ellipse cx="20" cy="61" rx="11" ry="3" fill="#0006"/>
    <rect x="12" y="40" width="6" height="18" rx="3" fill="#1f2a44"/><rect x="22" y="40" width="6" height="18" rx="3" fill="#1f2a44"/>
    <rect x="9" y="22" width="22" height="22" rx="7" fill="#ffcf3f"/><rect x="26" y="24" width="8" height="14" rx="3" fill="#f25c54"/>
    <circle cx="20" cy="14" r="10" fill="#f2c9a0"/><path d="M10 12c0-7 20-9 20 0v-3c0-6-20-6-20 3z" fill="#3b2a20"/>
    <circle cx="16.5" cy="15" r="1.4" fill="#141824"/><circle cx="23.5" cy="15" r="1.4" fill="#141824"/></svg></div></div>
`;
  world.innerHTML = h;
  world.style.width = COLS * T + 'px'; world.style.height = ROWS * T + 'px';
}

/* ---------------- estado ---------------- */
let zoomLevel = 1.0; // factor de zoom manual (multiplicador sobre el zoom automático)
let ri = 0, route, pos, dir, maxIdx, moves, errs, busy = false, showTrail = false, doneSet = new Set();
try { doneSet = new Set(JSON.parse(localStorage.getItem('gd-done') || '[]')); } catch (e) {}

function load(i) {
  ri = i; route = ROUTES[i]; pos = route.tiles[0].slice(); dir = route.startDir; maxIdx = 0; moves = 0; errs = 0; busy = false;
  const d = P[route.to].door, s = route.tiles[0];
  $('#pin').style.cssText = `left:${(d[0] + .5) * T}px;top:${(d[1] + .5) * T}px`;
  $('#startPin').style.cssText = `left:${(s[0] + .5) * T}px;top:${(s[1] + .5) * T}px`;
  $('#q').textContent = `How can I get from the ${P[route.from].en} to the ${P[route.to].en}?`;
  $('#qes').textContent = `¿Cómo llego desde ${P[route.from].es} hasta ${P[route.to].es}?`;
  $('#rnum').textContent = `Ruta ${i + 1} de ${ROUTES.length}`;
  $('#win').hidden = true;
  drawTrail(); renderChips(); render(true); update();
}
function renderChips() {
  $('#chips').innerHTML = ROUTES.map((r, i) => `<button class="chip${i === ri ? ' on' : ''}${doneSet.has(i) ? ' done' : ''}" data-r="${i}" aria-label="Ruta ${i + 1}${doneSet.has(i) ? ', completada' : ''}">${i + 1}</button>`).join('');
}
function drawTrail() {
  $('#trail').innerHTML = showTrail ? route.tiles.map(([x, y]) => `<i style="left:${(x + .5) * T}px;top:${(y + .5) * T}px"></i>`).join('') : '';
}
function curStep() { let k = route.segEnd.findIndex(e => maxIdx < e); return k === -1 ? route.steps.length - 1 : k; }
function update() {
  const k = curStep(), pct = Math.round(maxIdx / (route.tiles.length - 1) * 100);
  $('#steps').innerHTML = route.steps.map((s, i) => `<li class="${i < k ? 'ok' : i === k ? 'now' : ''}"><b>${esc(s.en)}</b><span>${esc(s.es)}</span></li>`).join('');
  $('#pct').textContent = pct + '%'; $('#pbar').style.width = pct + '%';
  $('#moves').textContent = moves; $('#errs').textContent = errs;
  const nowEl = $('#steps .now'); if (nowEl) nowEl.scrollIntoView({ inline: 'nearest', behavior: 'smooth' });
}
function render(instant) {
  const p = $('#player');
  p.classList.toggle('instant', !!instant);
  p.style.left = (pos[0] + .5) * T + 'px'; p.style.top = (pos[1] + .5) * T + 'px';
  $('#facing').style.transform = `translate(-50%,-50%) rotate(${dir * 90}deg)`;
  $('#compass').textContent = ['North', 'East', 'South', 'West'][dir];
  camera(instant);
}
function camera(instant) {
  const w = vp.clientWidth, autoS = Math.max(.5, Math.min(1.1, w / 820));
  const s = Math.max(.3, Math.min(2.0, autoS * zoomLevel));
  world.classList.toggle('instant', !!instant);
  world.style.transform = `rotateX(${TILT}deg) scale(${s}) translate3d(${-(pos[0] + .5) * T}px,${-(pos[1] + .5) * T}px,0)`;
}

/* ---------------- feedback ---------------- */
let popTimer;
function pop(txt, kind) {
  const el = $('#pop'); el.className = 'pop'; void el.offsetWidth; el.className = 'pop show ' + kind; el.innerHTML = '<span>' + txt + '</span>';
    clearTimeout(popTimer); popTimer = setTimeout(() => el.className = 'pop', kind === 'bad' ? 1500 : 1100);
}
let toastTimer;
function toast(txt, kind) {
  const el = $('#toast'); el.className = 'toast show ' + (kind || ''); el.textContent = txt;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.className = 'toast', 1800);
}
const GOOD = ['¡Vas bien!', 'Great job!', 'Keep going!', '¡Así es!', 'Nice!'];
function say(t) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = .92; speechSynthesis.speak(u); } catch (e) {} }

/* ---------------- movimiento ---------------- */
function act(a) {
  if (busy || !route || !$('#win').hidden) return;
  if (a === 'left') { dir = (dir + 3) % 4; render(); pop('Turn left', 'turn'); return; }
  if (a === 'right') { dir = (dir + 1) % 4; render(); pop('Turn right', 'turn'); return; }
  if (a === 'back') { dir = (dir + 2) % 4; render(); pop('Turn around', 'turn'); return; }
  const nx = pos[0] + DIRS[dir][0], ny = pos[1] + DIRS[dir][1];
  if (!isRoad(nx, ny)) { bump(); pop('¡Ups! Ahí hay un edificio. Gira primero.', 'bad'); return; }
  const prev = pos.slice(); pos = [nx, ny]; moves++;
  walk(); render();
  const idx = route.tiles.findIndex(t => t[0] === nx && t[1] === ny);
  if (idx === -1) {
    errs++; busy = true; update();
    pop('Por aquí no es.<br><small>Devuélvete e inténtalo de nuevo</small>', 'bad');
    vp.classList.add('shake'); setTimeout(() => vp.classList.remove('shake'), 400);
    setTimeout(() => { pos = prev; render(); busy = false; }, 1100);
    return;
  }
  const before = curStep();
  if (idx > maxIdx) maxIdx = idx;
  const after = curStep();
  if (maxIdx === route.tiles.length - 1) { update(); return win(); }
  if (after > before) { const g = GOOD[(moves + errs) % GOOD.length]; pop(`${g} <small>${Math.round(maxIdx / (route.tiles.length - 1) * 100)}%</small>`, 'good'); toast('Paso ' + (before + 1) + ' completado'); if ($('#autoSay').checked) say(route.steps[after].en); }
  else if (idx === maxIdx && moves % 3 === 0) pop('¡Vas bien!', 'good');
  update();
}
function walk() { const h = $('#hero'); h.classList.remove('walk'); void h.offsetWidth; h.classList.add('walk'); }
function bump() { const h = $('#hero'); h.classList.remove('bump'); void h.offsetWidth; h.classList.add('bump'); }
function win() {
  busy = true; doneSet.add(ri); try { localStorage.setItem('gd-done', JSON.stringify([...doneSet])); } catch (e) {}
  const opt = route.tiles.length - 1, stars = errs === 0 ? 3 : errs <= 2 ? 2 : 1;
  const fin = route.steps[route.steps.length - 1];
  $('#winStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('#winTxt').textContent = fin.en; $('#winEs').textContent = fin.es;
  $('#winStats').textContent = `${moves} pasos (mínimo ${opt}) · ${errs} error${errs === 1 ? '' : 'es'}`;
  $('#winNext').textContent = ri < ROUTES.length - 1 ? 'Siguiente ruta' : 'Volver a la ruta 1';
  $('#win').hidden = false; renderChips(); say('You made it! ' + fin.en);
  setTimeout(() => $('#winNext').focus(), 50);
}

/* ---------------- controles ---------------- */
const KEY = { ArrowUp: 'fwd', ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'back', w: 'fwd', a: 'left', d: 'right', s: 'back' };
document.addEventListener('keydown', e => {
  const t2 = $('#tab2'); if (t2.hidden || t2.style.display === 'none' || e.target.closest('input,select,textarea')) return;
  const a = KEY[e.key]; if (!a) return; e.preventDefault(); act(a);
});
/* ---------------- info drawer ---------------- */
function openDrawer() {
  const d = document.getElementById('infoDrawer');
  if (d) d.classList.add('open');
}
function closeDrawer() {
  const d = document.getElementById('infoDrawer');
  if (d) d.classList.remove('open');
}

document.addEventListener('click', e => {
  const c = e.target.closest('[data-act]'); if (c) act(c.dataset.act);
  const ch = e.target.closest('[data-r]');
  if (ch) {
    load(+ch.dataset.r);
    openDrawer();
    return;
  }
  const cl = e.target.closest('#closeDrawer'); if (cl) closeDrawer();
});
$('#winNext').addEventListener('click', () => { load((ri + 1) % ROUTES.length); openDrawer(); });
$('#winAgain').addEventListener('click', () => { load(ri); openDrawer(); });
$('#restart').addEventListener('click', () => load(ri));
$('#hear').addEventListener('click', () => say(route.steps[curStep()].en));
$('#hearQ').addEventListener('click', () => say($('#q').textContent));
$('#showTrail').addEventListener('change', e => { showTrail = e.target.checked; drawTrail(); });
new ResizeObserver(() => route && camera(true)).observe(vp);

/* ---------------- zoom + / − ---------------- */
document.getElementById('zoomIn').addEventListener('click', () => { zoomLevel = Math.min(2.0, zoomLevel + 0.15); camera(true); });
document.getElementById('zoomOut').addEventListener('click', () => { zoomLevel = Math.max(0.35, zoomLevel - 0.15); camera(true); });
// Rueda del ratón sobre el viewport
vp.addEventListener('wheel', e => { e.preventDefault(); zoomLevel = Math.max(0.35, Math.min(2.0, zoomLevel - e.deltaY * 0.001)); camera(true); }, { passive: false });

/* ---------------- pestañas ---------------- */
// El control de visibilidad de tabs lo maneja el script inline del HTML
// (soporta ?tab=, postMessage y clicks). Aquí solo recalculamos la cámara
// cuando el tab de Giving Directions queda visible.
function onTabVisible(id) {
  if (id === 'mapa' && route) setTimeout(() => camera(true), 0);
}
// Escuchar el postMessage que envía el tab-switcher del HTML
window.addEventListener('message', e => {
  if (e.data && e.data.tab) onTabVisible(e.data.tab);
});
// Detectar cuando tab2 pasa de oculto a visible vía MutationObserver
// (el script de tabs cambia el atributo hidden y el estilo display)
const tab2El = document.getElementById('tab2');
if (tab2El) {
  new MutationObserver(() => {
    if (!tab2El.hidden && tab2El.style.display !== 'none') onTabVisible('mapa');
  }).observe(tab2El, { attributes: true, attributeFilter: ['hidden', 'style'] });
}
drawWorld(); load(0);
})();
