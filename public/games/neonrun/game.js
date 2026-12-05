/* game.js — Giving Directions v3.0 */
'use strict';

/* ── Constantes del mapa ── */
const COLS = 15, ROWS = 11, T = 64;
const TILT = 42; // grados de inclinación isométrica

/* ── Lugares (19 total) ── */
const P = {
  library:    { x:0,  y:0,  color:'#4a7fcb', h:52, label:'Public Library',    icon:'📚' },
  gas:        { x:2,  y:0,  color:'#e8a020', h:36, label:'Gas Station',       icon:'⛽' },
  post:       { x:4,  y:0,  color:'#cc4444', h:44, label:'Post Office',       icon:'📮' },
  gym:        { x:6,  y:0,  color:'#2a9d4a', h:48, label:'Gym',               icon:'💪' },
  bank:       { x:0,  y:2,  color:'#8b6914', h:60, label:'Bank',              icon:'🏦' },
  park:       { x:3,  y:2,  color:'#3a9a4a', h:0,  label:'City Park',        icon:'🌳' },
  grocery:    { x:6,  y:2,  color:'#d44a2a', h:40, label:'Grocery Store',    icon:'🛒' },
  drugstore:  { x:8,  y:2,  color:'#1a7ec8', h:38, label:'Drugstore',        icon:'💊' },
  shoes:      { x:10, y:2,  color:'#b04898', h:36, label:'Shoe Store',       icon:'👟' },
  dept:       { x:12, y:2,  color:'#c84828', h:56, label:'Department Store', icon:'🏬' },
  market:     { x:0,  y:6,  color:'#e87820', h:42, label:'Market',           icon:'🏪' },
  hotel:      { x:2,  y:6,  color:'#4878c8', h:72, label:'Hotel',            icon:'🏨' },
  restaurant: { x:5,  y:6,  color:'#c83820', h:46, label:'Restaurant',       icon:'🍽️' },
  cafe:       { x:8,  y:6,  color:'#8b4a14', h:34, label:'Coffee Shop',      icon:'☕' },
  cinema:     { x:10, y:6,  color:'#481898', h:52, label:'Cinema',           icon:'🎬' },
  bus:        { x:0,  y:10, color:'#28787a', h:38, label:'Bus Station',      icon:'🚌' },
  houses:     { x:4,  y:10, color:'#9a5a28', h:0,  label:'Houses',           door:null },
  hospital:   { x:8,  y:10, color:'#cc2222', h:58, label:'Hospital',         icon:'🏥' },
  school:     { x:12, y:10, color:'#4a8a28', h:48, label:'School',           icon:'🏫' },
};

/* ── Rutas (10) ── */
const R = [
  { from:'library',  to:'restaurant', q:'How do I get to the restaurant?',         qes:'¿Cómo llego al restaurante?' },
  { from:'bank',     to:'hospital',   q:'Can you tell me how to get to the hospital?', qes:'¿Puedes decirme cómo llegar al hospital?' },
  { from:'bus',      to:'cinema',     q:'Which way is the cinema?',                qes:'¿Por dónde queda el cine?' },
  { from:'post',     to:'hotel',      q:'How do I get to the hotel from here?',    qes:'¿Cómo llego al hotel desde aquí?' },
  { from:'gym',      to:'grocery',    q:'Is the grocery store nearby?',            qes:'¿Está cerca la tienda de abarrotes?' },
  { from:'cafe',     to:'bank',       q:'Where\'s the bank?',                      qes:'¿Dónde está el banco?' },
  { from:'dept',     to:'bus',        q:'How do I get to the bus station?',        qes:'¿Cómo llego a la estación de buses?' },
  { from:'shoes',    to:'library',    q:'Could you direct me to the library?',     qes:'¿Podría indicarme cómo llegar a la biblioteca?' },
  { from:'market',   to:'school',     q:'Can you tell me the way to the school?',  qes:'¿Puedes decirme cómo ir a la escuela?' },
  { from:'hospital', to:'gas',        q:'Where\'s the nearest gas station?',       qes:'¿Dónde está la gasolinera más cercana?' },
];

/* ── Estado del juego ── */
let routeIdx = 0, stepIdx = 0, moves = 0, errors = 0;
let pos = [0, 0];       // [col, row] actual del jugador
let dir = 0;            // 0=N 1=E 2=S 3=W
let steps = [];         // pasos de la ruta activa
let trailCells = [];
let zoomLevel = 1.0;
let followMode = true;  // true = sigue al personaje, false = vista general
let panX = 0, panY = 0; // pan acumulado en vista general
let isPanning = false;
let panStart = { x: 0, y: 0, px: 0, py: 0 };

const DIRS = ['North','East','South','West'];
const dirVec = [[0,-1],[1,0],[0,1],[-1,0]];

/* ── DOM ── */
const world    = document.getElementById('world');
const vp       = document.getElementById('viewport');
const toast    = document.getElementById('toast');
const popEl    = document.getElementById('pop');
const winEl    = document.getElementById('win');
const chips    = document.getElementById('chips');
const followBtn = document.getElementById('followBtn');
const fitBtn    = document.getElementById('fitBtn');

/* ── Referencia a elementos panel ─ helpers ── */
function qs(id){ return document.getElementById(id); }
function sync(deskId, mobId, val){
  const d = qs(deskId), m = qs(mobId);
  if(d) d.innerHTML = val;
  if(m) m.innerHTML = val;
}
function syncText(deskId, mobId, val){
  const d = qs(deskId), m = qs(mobId);
  if(d) d.textContent = val;
  if(m) m.textContent = val;
}

/* ══════════════════════════════════════════════
   CONSTRUCCIÓN DEL MUNDO
══════════════════════════════════════════════ */
function drawWorld(){
  const mapW = COLS * T, mapH = ROWS * T;
  let html = `<div class="ground" style="width:${mapW}px;height:${mapH}px"></div>`;

  // Calles horizontales (y=1,3,5,7,9) y verticales (x=1,3,5,7,9,11,13)
  for(let r = 1; r < ROWS; r += 2){
    html += `<div class="road h" style="left:0;top:${r*T}px;width:${mapW}px;height:${T}px"></div>`;
    // Nombre de calle horizontal
    html += `<div class="sname" style="left:4px;top:${r*T + T/2 - 7}px">Ave ${(r+1)/2}</div>`;
  }
  for(let c = 1; c < COLS; c += 2){
    html += `<div class="road v" style="left:${c*T}px;top:0;width:${T}px;height:${mapH}px"></div>`;
    html += `<div class="sname vt" style="left:${c*T + T/2}px;top:${mapH - 60}px">St ${(c+1)/2}</div>`;
  }

  // Cruces
  for(let r = 1; r < ROWS; r += 2)
    for(let c = 1; c < COLS; c += 2)
      html += `<div class="cross" style="left:${c*T}px;top:${r*T}px;width:${T}px;height:${T}px"></div>`;

  // Parque especial (place.h === 0 y sin icon = parque)
  const pk = P.park;
  html += `<div class="park" style="left:${pk.x*T+6}px;top:${pk.y*T+6}px;width:${2*T-12}px;height:${2*T-12}px">
    <div class="fountain"></div></div>`;

  // Houses (casas residenciales sin edificio 3D)
  const hs = P.houses;
  html += `<div style="position:absolute;left:${hs.x*T}px;top:${hs.y*T}px;width:${2*T}px;height:${T}px;
    display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px">`;
  for(let i=0;i<4;i++)
    html += `<div style="background:#8b4a2a;border-radius:3px;position:relative;height:100%">
      <div style="position:absolute;left:0;right:0;top:0;height:50%;background:#a85a30;clip-path:polygon(0 100%,50% 0,100% 100%)"></div>
    </div>`;
  html += `</div>`;

  // Edificios 3D
  for(const [key, p] of Object.entries(P)){
    if(key === 'park' || key === 'houses') continue;
    if(!p.h || p.h === 0) continue;
    const isRouteTarget = steps.length > 0 && key === R[routeIdx].to;
    const cls = isRouteTarget ? 'bld dest-bld' : 'bld';
    html += `<div class="${cls}" id="bld-${key}" style="
      left:${p.x*T+6}px;top:${p.y*T+6}px;
      width:${T-12}px;height:${T-12}px;
      --z:${p.h}px;--c:${p.color}">
      <div class="roof" style="${isRouteTarget ? 'outline:3px solid #f25c54;outline-offset:-2px' : ''}"></div>
      <div class="s"></div><div class="n"></div><div class="e"></div><div class="w"></div>
    </div>`;

    // Letrero del edificio
    const isBig = p.h >= 50 || isRouteTarget;
    const signCls = isRouteTarget ? 'sign dest' : (isBig ? 'sign big' : 'sign');
    html += `<div class="${signCls}" id="sign-${key}" style="
      left:${(p.x + .5)*T}px;top:${p.y*T + 2}px;
      --z:${p.h + 10}px">
      <span>${p.icon ? p.icon+' ' : ''}${p.label}</span>
    </div>`;

    // Árboles decorativos
    if(key === 'library' || key === 'hotel' || key === 'hospital' || key === 'school'){
      html += `<div class="tree" style="left:${(p.x-.3)*T}px;top:${(p.y+.7)*T}px;--z:${p.h}px"><i></i></div>`;
      html += `<div class="tree" style="left:${(p.x+1.1)*T}px;top:${(p.y+.8)*T}px;--z:${p.h}px"><i></i></div>`;
    }
  }

  // Pin inicio y destino
  if(steps.length > 0){
    const route = R[routeIdx];
    const sp = P[route.from];
    const ep = P[route.to];
    html += `<div class="pin start" id="startPin" style="left:${(sp.x+.5)*T}px;top:${(sp.y+.7)*T}px;--z:60px">
      <i>START</i></div>`;
    html += `<div class="pin" id="pin" style="left:${(ep.x+.5)*T}px;top:${(ep.y+.7)*T}px;--z:70px">
      <i>GOAL</i></div>`;
  }

  // Personaje
  html += `<div class="player" id="player" style="left:${(pos[0]+.5)*T}px;top:${(pos[1]+.9)*T}px">
    <div class="facing" id="facing" style="transform:rotate(${dir*90}deg) translateX(-50%)"></div>
    <div class="hero" id="hero">
      <svg viewBox="0 0 40 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <ellipse cx="20" cy="12" rx="11" ry="12" fill="#f5c89a"/>
        <rect x="8" y="20" width="24" height="28" rx="6" fill="#3a6ed8"/>
        <rect x="4" y="22" width="9" height="20" rx="4" fill="#3a6ed8"/>
        <rect x="27" y="22" width="9" height="20" rx="4" fill="#3a6ed8"/>
        <rect x="10" y="46" width="8" height="16" rx="4" fill="#222f3a"/>
        <rect x="22" y="46" width="8" height="16" rx="4" fill="#222f3a"/>
      </svg>
    </div>
  </div>`;

  // Camino (trail)
  html += `<div id="trail"></div>`;

  world.innerHTML = html;

  // Aplicar variable CSS --tilt al world
  world.style.setProperty('--tilt', TILT + 'deg');
}

/* ══════════════════════════════════════════════
   CÁMARA — fit-to-map y seguir personaje
══════════════════════════════════════════════ */
function camera(instant){
  const mapW = COLS * T;
  const mapH = ROWS * T;

  world.classList.toggle('instant', !!instant);

  if(followMode){
    // Modo seguir personaje: centra el personaje en el viewport
    const vw = vp.clientWidth;
    const vh = vp.clientHeight;
    // Auto-escala para que el mapa no se vea demasiado pequeño
    const autoS = Math.max(.55, Math.min(1.4, vw / 700));
    const s = Math.max(.3, Math.min(2.5, autoS * zoomLevel));

    const px = (pos[0] + .5) * T;
    const py = (pos[1] + .5) * T;

    world.style.transform = [
      `rotateX(${TILT}deg)`,
      `scale(${s})`,
      `translate3d(${-(px - mapW/2)}px,${-(py - mapH/2)}px,0)`
    ].join(' ');
  } else {
    // Vista general (fit-to-map): muestra todo el mapa
    fitMap(instant);
  }
}

function fitMap(instant){
  world.classList.toggle('instant', !!instant);
  const vw = vp.clientWidth;
  const vh = vp.clientHeight;
  const mapW = COLS * T;
  const mapH = ROWS * T;

  // Escala proyectada: el mapa rotado con TILT grados ocupa
  // ancho = mapW (igual) y alto = mapH * cos(TILT°)
  const tiltRad = TILT * Math.PI / 180;
  const projH = mapH * Math.cos(tiltRad) + mapW * Math.sin(tiltRad) * .5;
  const projW = mapW;

  const margin = 32;
  const wFit = (vw - margin * 2) / projW;
  const hFit = (vh - margin * 2) / projH;
  const baseS = Math.min(wFit, hFit, 1.2);
  const s = Math.max(.2, baseS * zoomLevel);

  // Centrar mapa en 0,0 → translate de -mitad del mapa + ajuste de pan
  const cx = -mapW / 2 + panX;
  const cy = -mapH / 2 + panY;

  world.style.transform = [
    `rotateX(${TILT}deg)`,
    `scale(${s})`,
    `translate3d(${cx}px,${cy}px,0)`
  ].join(' ');
}

/* ── Actualizar brújula ── */
function updateCompass(){
  // Siempre apunta al norte (arriba en el mapa), el TILT ya está aplicado en CSS
  const needle = document.getElementById('compassNeedle');
  if(needle) needle.setAttribute('transform', '');
}

/* ══════════════════════════════════════════════
   CONSTRUCCIÓN DE RUTAS (pasos)
══════════════════════════════════════════════ */
function build(r){
  const from = P[r.from];
  const to   = P[r.to];
  const sx = from.x, sy = from.y;
  const ex = to.x,   ey = to.y;

  let cx = sx, cy = sy;
  const result = [];

  const dirLabel = ['north','east','south','west'];
  const turnLabels = {
    '0→1': 'Turn right',  '1→0': 'Turn left',
    '0→3': 'Turn left',   '3→0': 'Turn right',
    '1→2': 'Turn right',  '2→1': 'Turn left',
    '2→3': 'Turn right',  '3→2': 'Turn left',
    '0→2': 'Turn around', '2→0': 'Turn around',
    '1→3': 'Turn around', '3→1': 'Turn around',
  };

  function addStep(en, es, stepDir, count){
    const place = Object.entries(P).find(([k,p]) => p.x===cx && p.y===cy && k!==r.from);
    result.push({
      en, es,
      direction: dirLabel[stepDir],
      count,
      cx, cy,
      landmark: place ? place[1].label : null
    });
  }

  // Pathfinding simplificado: primero X, luego Y
  let curDir = -1;

  // Paso X
  if(ex !== sx){
    const nd = ex > sx ? 1 : 3; // East o West
    if(curDir !== -1 && curDir !== nd){
      const turn = turnLabels[`${curDir}→${nd}`] || 'Turn';
      addStep(turn + '.', giroEs(curDir, nd) + '.', nd, 0);
    }
    curDir = nd;
    const dist = Math.abs(ex - sx);
    const dLbl = ex > sx ? 'east' : 'west';
    addStep(
      `Go straight ${dist} block${dist>1?'s':''} heading ${dLbl}.`,
      `Avanza ${dist} cuadra${dist>1?'s':''} hacia el ${dLbl==='east'?'este':'oeste'}.`,
      curDir, dist
    );
    cx = ex;
  }

  // Paso Y
  if(ey !== sy){
    const nd = ey > sy ? 2 : 0; // South o North
    if(curDir !== -1 && curDir !== nd){
      const turn = turnLabels[`${curDir}→${nd}`] || 'Turn';
      addStep(turn + '.', giroEs(curDir, nd) + '.', nd, 0);
    }
    curDir = nd;
    const dist = Math.abs(ey - sy);
    const dLbl = ey > sy ? 'south' : 'north';
    addStep(
      `Go straight ${dist} block${dist>1?'s':''} heading ${dLbl}.`,
      `Avanza ${dist} cuadra${dist>1?'s':''} hacia el ${dLbl==='south'?'sur':'norte'}.`,
      curDir, dist
    );
    cy = ey;
  }

  // Paso final
  const dest = P[r.to];
  addStep(
    `Your destination, the ${dest.label}, is on your ${curDir===1?'left':'right'}.`,
    `Tu destino, ${dest.label}, está a tu ${curDir===1?'izquierda':'derecha'}.`,
    curDir, 0
  );

  return result;
}

function giroEs(from, to){
  const key = `${from}→${to}`;
  const map = {
    '0→1':'Gira a la derecha','1→0':'Gira a la izquierda',
    '0→3':'Gira a la izquierda','3→0':'Gira a la derecha',
    '1→2':'Gira a la derecha','2→1':'Gira a la izquierda',
    '2→3':'Gira a la derecha','3→2':'Gira a la izquierda',
    '0→2':'Date la vuelta','2→0':'Date la vuelta',
    '1→3':'Date la vuelta','3→1':'Date la vuelta',
  };
  return map[key] || 'Gira';
}

/* ══════════════════════════════════════════════
   CARGA DE RUTA
══════════════════════════════════════════════ */
function load(i){
  routeIdx = i;
  stepIdx  = 0;
  moves    = 0;
  errors   = 0;
  panX     = 0;
  panY     = 0;

  const route = R[i];
  const sp    = P[route.from];
  pos         = [sp.x, sp.y];
  dir         = 1; // comienza mirando al este

  steps = build(route);

  drawWorld();
  renderUI();

  // Chips
  chips.querySelectorAll('.chip').forEach((c, j) => {
    c.classList.toggle('on', j === i);
  });

  if(followMode){
    camera(true);
  } else {
    fitMap(true);
  }

  updateCompass();

  // Ocultar victoria
  winEl.hidden = true;
}

/* ══════════════════════════════════════════════
   RENDER UI (panel lateral + drawer móvil)
══════════════════════════════════════════════ */
function renderUI(){
  const route = R[routeIdx];
  const pct   = steps.length ? Math.round((stepIdx / steps.length) * 100) : 0;

  // Ruta número
  const rnumTxt = `Ruta ${routeIdx+1} de ${R.length}`;
  syncText('rnum', 'rnum-mob', rnumTxt);

  // Pregunta
  sync('q', 'q-mob', `<strong>${route.q}</strong>`);
  sync('qes', 'qes-mob', route.qes);

  // Barra progreso
  const pbar = qs('pbar'), pbarm = qs('pbar-mob');
  if(pbar) pbar.style.width = pct + '%';
  if(pbarm) pbarm.style.width = pct + '%';
  syncText('pct', 'pct-mob', pct + '%');

  // Stats
  syncText('moves', 'moves-mob', moves);
  syncText('errs',  'errs-mob',  errors);
  const compassEl = qs('compass');
  if(compassEl) compassEl.textContent = DIRS[dir];

  // Lista de pasos
  const stepsHtml = steps.map((s, i) => {
    const cls = i < stepIdx ? 'ok' : (i === stepIdx ? 'now' : '');
    return `<li class="${cls}"><b>${s.en}</b><span>${s.es}</span></li>`;
  }).join('');
  const stepsMobHtml = steps.map((s, i) => {
    const cls = i < stepIdx ? 'ok' : (i === stepIdx ? 'now' : '');
    return `<li class="${cls}"><b>${s.en}</b><span>${s.es}</span></li>`;
  }).join('');

  const stepsEl = qs('steps');
  if(stepsEl) stepsEl.innerHTML = stepsHtml;
  const stepsMobEl = qs('steps-mob');
  if(stepsMobEl) stepsMobEl.innerHTML = stepsMobHtml;

  // Trail
  renderTrail();
}

function renderTrail(){
  const showT = qs('showTrail')?.checked || qs('showTrail-mob')?.checked;
  const trailEl = world.querySelector('#trail');
  if(!trailEl) return;
  if(!showT){ trailEl.innerHTML = ''; return; }
  trailEl.innerHTML = trailCells.map(([cx,cy]) =>
    `<i style="left:${(cx+.5)*T}px;top:${(cy+.5)*T}px"></i>`).join('');
}

/* ══════════════════════════════════════════════
   MOVIMIENTO
══════════════════════════════════════════════ */
function act(a){
  if(winEl && !winEl.hidden) return;

  const step = steps[stepIdx];
  if(!step) return;

  const hero = world.querySelector('#hero');
  const player = world.querySelector('#player');
  const facing = world.querySelector('#facing');

  if(a === 'fwd'){
    // Verificar dirección correcta
    if(dir !== ['north','east','south','west'].indexOf(step.direction)){
      // Dirección incorrecta si step.count > 0
      if(step.count > 0){
        errors++;
        showPop('bad', '✗ Wrong way!', 'Dirección incorrecta');
        hero && hero.classList.add('bump');
        setTimeout(()=>hero&&hero.classList.remove('bump'), 320);
        renderUI();
        return;
      }
    }

    const dv = dirVec[dir];
    const nx = pos[0] + dv[0];
    const ny = pos[1] + dv[1];

    if(nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS){
      errors++;
      showPop('bad', '✗ Out of bounds!', 'Fuera del mapa');
      hero && hero.classList.add('bump');
      setTimeout(()=>hero&&hero.classList.remove('bump'), 320);
      renderUI();
      return;
    }

    trailCells.push([pos[0], pos[1]]);
    pos = [nx, ny];
    moves++;

    // Actualizar posición del personaje en DOM
    if(player){
      player.style.left = `${(pos[0]+.5)*T}px`;
      player.style.top  = `${(pos[1]+.9)*T}px`;
      hero && hero.classList.add('walk');
      setTimeout(()=>hero&&hero.classList.remove('walk'), 300);
    }

    // Avanzar paso si llegamos al destino del step
    const dest = P[R[routeIdx].to];
    if(pos[0] === dest.x && pos[1] === dest.y){
      stepIdx = steps.length; // completo
      renderUI();
      camera();
      setTimeout(()=>showWin(), 500);
      return;
    }

    // Avanzar paso
    const dirName = ['north','east','south','west'][dir];
    if(step.direction === dirName && step.count > 0){
      // Verificar si llegamos al final del step
      const nxt = steps[stepIdx + 1];
      if(nxt && pos[0] === nxt.cx && pos[1] === nxt.cy){
        // No avanzar step todavía, el turn lo hará
      }
      // Checar si completamos la distancia
      let d = step;
      let dv2 = dirVec[dir];
      let sx2 = pos[0] - dv2[0]*1, sy2 = pos[1] - dv2[1]*1;
      // Avanzar step si llegamos al cx,cy destino
    }

    // Avance de paso simplificado: check si alcanzamos el cx,cy del próximo step
    if(stepIdx < steps.length - 1){
      const ns = steps[stepIdx + 1];
      if(pos[0] === ns.cx && pos[1] === ns.cy){
        stepIdx++;
        showPop('turn', steps[stepIdx].en, steps[stepIdx].es);
        autoSayStep();
      }
    }

    renderUI();
    camera();

  } else if(a === 'left'){
    dir = (dir + 3) % 4;
    facing && (facing.style.transform = `rotate(${dir*90}deg) translateX(-50%)`);
    moves++;
    renderUI();
    camera();

    // Verificar giro correcto
    const stepDir = ['north','east','south','west'].indexOf(step.direction);
    if(step.count === 0 && dir === stepDir){
      stepIdx++;
      if(stepIdx < steps.length){
        showPop('turn', steps[stepIdx].en, steps[stepIdx].es);
        autoSayStep();
      }
      renderUI();
    }

  } else if(a === 'right'){
    dir = (dir + 1) % 4;
    facing && (facing.style.transform = `rotate(${dir*90}deg) translateX(-50%)`);
    moves++;
    renderUI();
    camera();

    const stepDir = ['north','east','south','west'].indexOf(step.direction);
    if(step.count === 0 && dir === stepDir){
      stepIdx++;
      if(stepIdx < steps.length){
        showPop('turn', steps[stepIdx].en, steps[stepIdx].es);
        autoSayStep();
      }
      renderUI();
    }

  } else if(a === 'back'){
    dir = (dir + 2) % 4;
    facing && (facing.style.transform = `rotate(${dir*90}deg) translateX(-50%)`);
    moves++;
    renderUI();
    camera();

    const stepDir = ['north','east','south','west'].indexOf(step.direction);
    if(step.count === 0 && dir === stepDir){
      stepIdx++;
      if(stepIdx < steps.length){
        showPop('turn', steps[stepIdx].en, steps[stepIdx].es);
        autoSayStep();
      }
      renderUI();
    }
  }

  // Actualizar compass
  const compassEl = qs('compass');
  if(compassEl) compassEl.textContent = DIRS[dir];
}

/* ══════════════════════════════════════════════
   FEEDBACK VISUAL
══════════════════════════════════════════════ */
let popTimer = null;
function showPop(type, en, es){
  popEl.className = 'pop ' + type;
  popEl.innerHTML = `<span>${en}<small>${es}</small></span>`;
  popEl.classList.add('show');
  clearTimeout(popTimer);
  popTimer = setTimeout(()=>popEl.classList.remove('show'), 2200);
}

let toastTimer = null;
function showToast(msg){
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toast.classList.remove('show'), 2000);
}

function showWin(){
  const route = R[routeIdx];
  const stars = errors === 0 ? '★★★' : errors <= 2 ? '★★☆' : '★☆☆';
  qs('winStars').textContent = stars;
  qs('winTxt').textContent   = `You reached the ${P[route.to].label}!`;
  qs('winEs').textContent    = `¡Llegaste a ${P[route.to].label}!`;
  qs('winStats').textContent = `${moves} moves · ${errors} errors`;
  winEl.hidden = false;

  // Marcar chip como done
  const ch = chips.children[routeIdx];
  if(ch){ ch.classList.remove('on'); ch.classList.add('done'); }
}

/* ══════════════════════════════════════════════
   VOZ
══════════════════════════════════════════════ */
function speak(text){
  if(!window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US'; u.rate = .88; u.pitch = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function autoSayStep(){
  if(!qs('autoSay')?.checked && !qs('autoSay-mob')?.checked) return;
  const s = steps[stepIdx];
  if(s) speak(s.en);
}

/* ══════════════════════════════════════════════
   MODO CÁMARA
══════════════════════════════════════════════ */
function setFollowMode(val){
  followMode = val;
  if(followBtn) followBtn.classList.toggle('active', val);
  if(fitBtn)    fitBtn.classList.toggle('active', !val);
  camera();
}

/* ══════════════════════════════════════════════
   PAN (arrastrar mapa en vista general)
══════════════════════════════════════════════ */
function onPanStart(e){
  if(followMode) return;
  isPanning = true;
  vp.classList.add('grabbing');
  const pt = e.touches ? e.touches[0] : e;
  panStart = { x: pt.clientX, y: pt.clientY, px: panX, py: panY };
}
function onPanMove(e){
  if(!isPanning) return;
  e.preventDefault();
  const pt = e.touches ? e.touches[0] : e;
  const dx = (pt.clientX - panStart.x);
  const dy = (pt.clientY - panStart.y);
  // Convertir delta pantalla a delta mapa (aproximado)
  const tiltRad = TILT * Math.PI / 180;
  const s = parseFloat(world.style.transform.match(/scale\(([\d.]+)\)/)?.[1] || 1);
  panX = panStart.px + dx / s;
  panY = panStart.py + dy / s;
  fitMap(false);
}
function onPanEnd(){
  isPanning = false;
  vp.classList.remove('grabbing');
}

vp.addEventListener('mousedown',  onPanStart);
vp.addEventListener('mousemove',  onPanMove);
vp.addEventListener('mouseup',    onPanEnd);
vp.addEventListener('mouseleave', onPanEnd);
vp.addEventListener('touchstart', onPanStart, { passive: true });
vp.addEventListener('touchmove',  onPanMove,  { passive: false });
vp.addEventListener('touchend',   onPanEnd);

/* ══════════════════════════════════════════════
   ZOOM
══════════════════════════════════════════════ */
qs('zoomIn')?.addEventListener('click', ()=>{
  zoomLevel = Math.min(2.5, zoomLevel * 1.2);
  camera();
});
qs('zoomOut')?.addEventListener('click', ()=>{
  zoomLevel = Math.max(.3, zoomLevel / 1.2);
  camera();
});
vp.addEventListener('wheel', e=>{
  e.preventDefault();
  zoomLevel = Math.max(.3, Math.min(2.5, zoomLevel * (e.deltaY < 0 ? 1.12 : .88)));
  camera();
}, { passive: false });

/* ── Seguir / Vista general ── */
followBtn?.addEventListener('click', ()=> setFollowMode(!followMode));
fitBtn?.addEventListener('click', ()=>{
  panX = 0; panY = 0;
  setFollowMode(false);
});

/* ══════════════════════════════════════════════
   BOTONES DE ACCIÓN
══════════════════════════════════════════════ */
// Pad de dirección
document.querySelectorAll('.pad button[data-act]').forEach(b => {
  b.addEventListener('click', ()=> act(b.dataset.act));
});

// Reiniciar
function handleRestart(){ load(routeIdx); }
qs('restart')?.addEventListener('click', handleRestart);
qs('restart-mob')?.addEventListener('click', handleRestart);

// Escuchar pregunta
function handleHearQ(){ speak(R[routeIdx].q); }
qs('hearQ')?.addEventListener('click', handleHearQ);
qs('hearQ-mob')?.addEventListener('click', handleHearQ);

// Escuchar paso actual
function handleHear(){
  const s = steps[stepIdx];
  if(s) speak(s.en);
}
qs('hear')?.addEventListener('click', handleHear);
qs('hear-mob')?.addEventListener('click', handleHear);

// Drawer (móvil)
qs('closeDrawer')?.addEventListener('click', ()=>{
  qs('infoDrawer')?.classList.remove('open');
});

// Chips abren drawer en móvil
function openDrawer(){
  const d = qs('infoDrawer');
  if(d) d.classList.toggle('open');
}

// Sincronizar checkboxes
function syncCheckbox(srcId, dstId){
  const src = qs(srcId), dst = qs(dstId);
  if(!src || !dst) return;
  src.addEventListener('change', ()=>{ dst.checked = src.checked; renderTrail(); });
  dst.addEventListener('change', ()=>{ src.checked = dst.checked; renderTrail(); });
}
syncCheckbox('showTrail', 'showTrail-mob');
syncCheckbox('autoSay',   'autoSay-mob');

// Victoria
qs('winNext')?.addEventListener('click', ()=>{
  load((routeIdx + 1) % R.length);
});
qs('winAgain')?.addEventListener('click', ()=>{
  load(routeIdx);
});

/* ══════════════════════════════════════════════
   TECLADO
══════════════════════════════════════════════ */
document.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  switch(e.key){
    case 'ArrowUp':    case 'w': e.preventDefault(); act('fwd');  break;
    case 'ArrowLeft':  case 'a': e.preventDefault(); act('left'); break;
    case 'ArrowRight': case 'd': e.preventDefault(); act('right');break;
    case 'ArrowDown':  case 's': e.preventDefault(); act('back'); break;
    case 'f': case 'F': setFollowMode(!followMode); break;
    case 'v': case 'V': panX=0; panY=0; setFollowMode(false); break;
    case 'r': case 'R': handleRestart(); break;
    case '+': case '=': zoomLevel=Math.min(2.5,zoomLevel*1.2); camera(); break;
    case '-': zoomLevel=Math.max(.3,zoomLevel/1.2); camera(); break;
  }
});

/* ══════════════════════════════════════════════
   CHIPS DE RUTAS
══════════════════════════════════════════════ */
function buildChips(){
  chips.innerHTML = '';
  R.forEach((r, i)=>{
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = i + 1;
    btn.title = `Ruta ${i+1}: ${r.from} → ${r.to}`;
    btn.setAttribute('aria-label', `Ruta ${i+1}`);
    btn.addEventListener('click', ()=>{
      load(i);
      openDrawer();
    });
    chips.appendChild(btn);
  });
}

/* ══════════════════════════════════════════════
   RESIZE
══════════════════════════════════════════════ */
let resizeTimer;
window.addEventListener('resize', ()=>{
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(()=> camera(true), 120);
});

/* ══════════════════════════════════════════════
   TAB OBSERVER (para cuando se muestra el tab #tab2)
══════════════════════════════════════════════ */
(function(){
  const tab2 = document.getElementById('tab2');
  if(!tab2) return;
  const obs = new MutationObserver((mutations)=>{
    for(const m of mutations){
      if(m.attributeName === 'hidden' && !tab2.hidden){
        setTimeout(()=> camera(true), 50);
      }
    }
  });
  obs.observe(tab2, { attributes: true });
})();

/* ══════════════════════════════════════════════
   INIT
══════════════════════════════════════════════ */
buildChips();
load(0);

// Detectar si se cargó desde ?tab=mapa
(function(){
  const p = new URLSearchParams(location.search);
  if(p.get('tab') === 'mapa'){
    setTimeout(()=> camera(true), 100);
  }
})();
