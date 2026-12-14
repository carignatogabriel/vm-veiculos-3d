import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SSAARenderPass } from 'three/examples/jsm/postprocessing/SSAARenderPass.js';
import { THETA, buildBuilding, getRooms, getInfo, getNightLights, placeCars, carSpots, setPlanMode, setNightMaterials, L, LOJA_Y, LOT, lotCenter, lotContains, getBuilding, getDimWalls, getFurn, DEED } from './build.js';
import { setTechMaterials, EDGE_MATS, M as MATS } from './mats.js';

const COARSE = matchMedia('(pointer:coarse)').matches;
const NARROW = matchMedia('(max-width:720px)');
let presenting = false, covering = false;
const compact = () => COARSE || NARROW.matches || presenting || covering;   // cartão fixo no topo quando toque, tela estreita ou apresentação
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
const targetPR = () => (COARSE ? Math.min(devicePixelRatio || 1, 2) : Math.min(Math.max(devicePixelRatio || 1, 1.75), 2.5));
let maxPR = targetPR(), pr = maxPR;
renderer.setPixelRatio(pr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;          // cena estática: sombra calculada só quando algo muda
renderer.toneMapping = THREE.NeutralToneMapping;   // cores fiéis, no espírito do render realista do Revit

const fmt = (n) => n.toFixed(2).replace('.', ',');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const scene = new THREE.Scene();
const DAY = { bg: '#c3d0de', sun: 2.3, hemi: .45, env: .9, exp: 1.0 };
const NIGHT = { bg: '#0d1424', sun: .22, hemi: .22, env: .16, exp: 1.15 };
scene.background = new THREE.Color(DAY.bg);
scene.fog = new THREE.Fog(DAY.bg, 110, 420);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = DAY.env;
// céu real (HDRI): reflexos e iluminação de ambiente mais naturais; a noite volta ao fundo escuro
let skyTex = null;
new RGBELoader().load(`${import.meta.env.BASE_URL}hdr/sky.hdr`, (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  skyTex = hdr;
  if (!night && !tech) scene.background = hdr;
  renderer.shadowMap.needsUpdate = true; wake();
});

const camera = new THREE.PerspectiveCamera(45, 1, 0.3, 700);
camera.position.set(7, 5.5, 33);

const sun = new THREE.DirectionalLight('#fff1dc', DAY.sun);
sun.position.set(24, 38, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(COARSE ? 2048 : 4096, COARSE ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
const hemi = new THREE.HemisphereLight('#cfe3ff', '#8a7a66', DAY.hemi);
const fill = new THREE.DirectionalLight('#dfe9ff', .75);   // preenchimento do lado oposto ao sol (sem sombra)
fill.position.set(-26, 20, -34);
scene.add(sun, hemi, fill);

/* ---------- qualidade "Revit realista": oclusão ambiental (GTAO) + MSAA, só em desktop e só com a câmera parada ---------- */
let composer = null, rpass = null, ssaaPass = null, gtaoPass = null, ssaaLevel = 4;
if (!COARSE) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Math.min(8, renderer.capabilities.maxSamples), stencilBuffer: true });
  composer = new EffectComposer(renderer, rt);
  rpass = new RenderPass(scene, camera);
  // supersampling: com a câmera parada a cena é renderizada 16x com deslocamentos sub-pixel e combinada = bordas sem serrilhado
  ssaaPass = new SSAARenderPass(scene, camera); ssaaPass.sampleLevel = ssaaLevel; ssaaPass.unbiased = true; ssaaPass.stencilBuffer = true; ssaaPass.enabled = false;
  composer.addPass(rpass); composer.addPass(ssaaPass);
  const gtao = gtaoPass = new GTAOPass(scene, camera, 1, 1);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.updateGtaoMaterial({ radius: .55, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
  gtao.blendIntensity = .85;
  // folhas, vidro e halos de luz (recorte/transparência) ficam fora do cálculo de oclusão, para não gerar manchas
  const ov = gtao.overrideVisibility.bind(gtao);
  gtao.overrideVisibility = () => { ov(); scene.traverse((o) => { if (o.userData.noAO && o.visible) { gtao._visibilityCache.set(o, true); o.visible = false; } }); };
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
}
let planClip = false, lastMove = 0, pendingHQ = false;
const _lp = new THREE.Vector3(), _lq = new THREE.Quaternion();

/* ---------- redesenho sob demanda ---------- */
let dirty = true;
const wake = () => { dirty = true; };
// texturas chegam de forma assíncrona: ao terminar, redesenha
THREE.DefaultLoadingManager.onLoad = () => { renderer.shadowMap.needsUpdate = true; wake(); };

const { floors, roofG, root, B, lojaG } = buildBuilding();
const LV = (f) => (f === -1 ? LOJA_Y : L[f]);          // cota do piso do pavimento (-1 = loja)
scene.add(root);
root.updateMatrixWorld(true);
/** ponto do referencial do prédio (girado) → mundo */
const toW = (x, y, z) => B.localToWorld(new THREE.Vector3(x, y, z));
/** geometria do lote no mundo: pontos médios, normais externas e direções das divisas */
const LP = LOT.pts, FRONT = lotCenter.front, BACK = lotCenter.back;
const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
const DF = unit(LP[0], LP[1]), NF = [-DF[1], DF[0]];             // frente: direção e normal para fora (rua da loja)
const DB = unit(LP[3], LP[2]), NB = [DB[1], -DB[0]];             // fundos: direção e normal para fora (entrada do condomínio)
const atFront = (n, lat, y) => V(FRONT[0] + NF[0] * n + DF[0] * lat, y, FRONT[1] + NF[1] * n + DF[1] * lat);
const atBack = (n, lat, y) => V(BACK[0] + NB[0] * n + DB[0] * lat, y, BACK[1] + NB[1] * n + DB[1] * lat);
const INFO = getInfo();

/* ---------- carros reais: Ferrari 458 Italia (GLB, Draco). Peças internas escondidas para aliviar; cada carro ganha tinta própria ---------- */
{
  const HIDE = new Set(['metal', 'interior_light', 'leather', 'interior_dark', 'carpet', 'steering_wheel', 'brakes', 'brake', 'nuts', 'blue', 'yellow_trim', 'wipers', 'trim', 'leds']);
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/gltf/`);
  new GLTFLoader().setDRACOLoader(draco).load(`${import.meta.env.BASE_URL}models/ferrari.glb`, (gltf) => {
    const tpl = gltf.scene, trash = [];
    tpl.traverse((o) => { if (HIDE.has(o.name)) trash.push(o); });
    trash.forEach((o) => o.parent && o.parent.remove(o));
    const seatMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: .55, metalness: .1 });
    const addBox = (x, y, z, w, h, d) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), seatMat); b.position.set(x, y, z); tpl.add(b); };
    addBox(0, .36, -.05, 1.45, .06, 1.7); addBox(0, .74, -.66, 1.5, .3, .42);                // piso e painel
    for (const sx of [-.38, .38]) { addBox(sx, .52, .08, .5, .22, .6); addBox(sx, .82, .4, .5, .5, .14); }   // bancos
    const glass = new THREE.MeshStandardMaterial({ color: '#0a1118', roughness: .04, metalness: .9, envMapIntensity: 2.2 });
    tpl.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      const n = o.material.name;
      if (n === 'Glass_Gray') o.material = glass;
      if (o.material.map === undefined) o.material.envMapIntensity = 1.3;
    });
    const makeCar = (t, color) => {
      const root = new THREE.Group(), car = t.clone(true);
      const paint = new THREE.MeshPhysicalMaterial({ color, metalness: .85, roughness: .32, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.6 });
      car.traverse((o) => { if (o.isMesh && o.material.name === 'Body_Color') o.material = paint; });
      car.rotation.y = Math.PI;                 // o modelo olha para -z; a vaga espera "frente = +z"
      root.add(car); return root;
    };
    placeCars(tpl, makeCar, COARSE ? 3 : 7);
    renderer.shadowMap.needsUpdate = true; wake();
  }, undefined, (e) => console.warn('Carros não carregaram', e));
}

/* ---------- câmera / controles ---------- */
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.zoomToCursor = true;
controls.minDistance = 2; controls.maxDistance = 120;
controls.maxPolarAngle = Math.PI * 0.499;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.target.set(0, 6, 0);
controls.addEventListener('change', wake);

let tween = null;
function flyTo(pos, target, ms = 900) {
  const p0 = camera.position.clone(), t0 = controls.target.clone(), t1 = performance.now();
  tween = (now) => {
    let k = Math.min(1, (now - t1) / ms); k = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(p0, pos, k);
    controls.target.lerpVectors(t0, target, k);
    if (k >= 1) tween = null;
  };
  wake();
}

/* ---------- corte em planta (plano a 1,30 m do piso, como no Revit) ---------- */
const planeCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
function setPlanCut(on) {
  planClip = on;
  if (on) { planeCut.constant = LV(flr()) + 1.3; renderer.clippingPlanes = [planeCut]; }
  else renderer.clippingPlanes = [];
  setPlanMode(on, planeCut.constant);
  sun.shadow.intensity = on ? 0 : 1;          // planta de arquitetura: sem sombras projetadas
  wake();
}

/* ---------- estado: vista, pavimento, corte, luz ---------- */
let view = 'fachada', floorSel = 'all', night = false;
const cutEl = document.getElementById('cut'), dimsEl = document.getElementById('dims');
const floorsEl = document.getElementById('floors');
const FL = [['all', 'Todos'], [-1, 'Loja'], [1, '1º (nível 0)'], [2, '2º'], [3, '3º'], [4, 'Cobertura']];
for (const [v, label] of FL) {
  const b = document.createElement('button'); b.textContent = label; b.dataset.f = v;
  if (v === 'all') b.classList.add('on');
  b.onclick = () => { floorSel = v === 'all' ? 'all' : +v; if (view === 'terreno') view = 'iso'; applyFloors(); if (view === 'planta' || view === 'walk') goView(view); refreshUI(); hideHover(); };
  floorsEl.appendChild(b);
}
function applyFloors() {
  const cut = cutEl.checked;
  const lotView = view === 'terreno';
  floors.forEach((g, i) => g.visible = !lotView && !(cut && floorSel !== 'all' && i > floorSel));
  roofG.visible = !lotView && !(cut && floorSel !== 'all' && floorSel < 4);
  lojaG.visible = !lotView;
  renderer.shadowMap.needsUpdate = true; wake();
}
cutEl.onchange = () => { applyFloors(); hideHover(); };
dimsEl.onchange = () => hideHover();
/* ---------- COTAS DE TODAS AS PAREDES (nítidas): linha dourada sobre cada parede + rótulo branco com o comprimento ---------- */
const wallDimEl = document.getElementById('walldims');
const wd = { group: null, labels: [], key: '' };
function refreshWallDims() {
  const on = wallDimEl.checked && floorSel !== 'all' && view !== 'terreno' && view !== 'walk' && !covering;
  const key = on ? `${floorSel}|${view}` : '';
  if (key === wd.key) return;
  wd.key = key;
  if (wd.group) { B.remove(wd.group); wd.group = null; }
  wd.labels.forEach((l) => l.el.remove()); wd.labels = [];
  if (!on) { wake(); return; }
  const list = getDimWalls()[floorSel === -1 ? 5 : floorSel] || [], y = LV(floorSel) + .06, g = new THREE.Group(), seen = new Set();
  const mat = new THREE.MeshBasicMaterial({ color: 0xc62828, depthTest: false, transparent: true });
  for (const w of list) {
    const k1 = [w.a[0], w.a[1], w.b[0], w.b[1]].map((v) => v.toFixed(2)).join(), k2 = [w.b[0], w.b[1], w.a[0], w.a[1]].map((v) => v.toFixed(2)).join();
    if (seen.has(k1) || seen.has(k2)) continue; seen.add(k1);
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.len, .015, .04), mat); m.position.set(mx, y, mz); m.rotation.y = Math.atan2(-dz, dx); m.renderOrder = 997; g.add(m);
    for (const e of [w.a, w.b]) { const t = new THREE.Mesh(new THREE.BoxGeometry(.04, .015, .3), mat); t.position.set(e[0], y, e[1]); t.rotation.y = Math.atan2(-dz, dx); t.renderOrder = 997; g.add(t); }
    const el = document.createElement('div'); el.className = 'wl'; el.textContent = fmt(w.len); labelsEl.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    wd.labels.push({ el, p: V(mx, y + .02, mz) });
  }
  wd.group = g; B.add(g); wake();
}
wallDimEl.onchange = () => { wd.key = '~'; refreshWallDims(); };
const VIEW_NAMES = { fachada: 'FACHADA DA LOJA (13 m)', entrada: 'FACHADA DE ENTRADA (11 m)', iso: 'PERSPECTIVA ISOMÉTRICA', planta: 'PLANTA BAIXA', terreno: 'IMPLANTAÇÃO / TERRENO', walk: 'PERCURSO INTERNO' };
function refreshUI() {
  { const el = document.getElementById('tb-view'), fl = document.getElementById('tb-floor'); if (el) el.textContent = VIEW_NAMES[view] || ''; if (fl) fl.textContent = floorSel === 'all' ? 'TODOS' : floorSel === -1 ? 'LOJA (-5,50)' : floorSel === 0 ? 'ENTRADA' : floorSel === 4 ? 'COBERTURA' : floorSel + 'º PAV.'; }
  refreshWallDims();
  document.querySelectorAll('#floors button').forEach(b => b.classList.toggle('on', b.dataset.f === String(floorSel)));
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  document.querySelectorAll('[data-light]').forEach(b => b.classList.toggle('on', (b.dataset.light === 'night') === night));
}
/* ---------- ESTILO TÉCNICO (CAD/ABNT): fundo branco, cores chapadas e arestas em linha fina ---------- */
let tech = new URLSearchParams(location.search).get('style') !== 'real';
const edgeGroups = [];
function ensureEdges() {
  if (edgeGroups.length) return;
  const dark = new THREE.LineBasicMaterial({ color: '#15171a' }), light = new THREE.LineBasicMaterial({ color: '#8d939b' });
  for (const grp of [...floors, roofG]) {
    const lg = new THREE.Group(); lg.userData.noAO = true;
    for (const o of grp.children.filter((c) => c.isMesh && EDGE_MATS.includes(c.material))) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 32), o.material === MATS.graniteBlack ? light : dark);
      e.position.copy(o.position); e.quaternion.copy(o.quaternion); e.scale.copy(o.scale); e.frustumCulled = false; lg.add(e);
    }
    grp.add(lg); edgeGroups.push(lg);
  }
}
function applyLook() {
  setTechMaterials(tech); hemi.color.set(tech ? '#ffffff' : '#cfe3ff'); hemi.groundColor.set(tech ? '#c9cbcf' : '#8a7a66');
  if (tech) ensureEdges();
  edgeGroups.forEach((g) => { g.visible = tech; });
  setNight(night);
  document.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', (b.dataset.style === 'tech') === tech));
  document.body.classList.toggle('tech', tech);
}
function setNight(on) {
  night = on; const c = on ? NIGHT : DAY;
  const bgc = (tech && !on) ? '#f1f2f3' : c.bg;
  scene.background = (on || !skyTex || tech) ? new THREE.Color(bgc) : skyTex; scene.fog.color.set(bgc);
  sun.intensity = c.sun; fill.intensity = on ? .08 : .75; hemi.intensity = c.hemi; scene.environmentIntensity = c.env; renderer.toneMappingExposure = c.exp;
  setNightMaterials(on); getNightLights().forEach(l => { l.intensity = on ? l.userData.I : 0; }); renderer.shadowMap.needsUpdate = true; refreshUI(); wake();
}
document.querySelectorAll('[data-light]').forEach(b => b.onclick = () => setNight(b.dataset.light === 'night'));
document.querySelectorAll('[data-style]').forEach(b => b.onclick = () => { tech = b.dataset.style === 'tech'; applyLook(); });

const HELP_ORBIT = COARSE ? '1 dedo: girar · 2 dedos: zoom e mover · toque num ambiente: medidas' : 'Arraste: girar · Scroll: zoom · Botão direito: mover · Passe o mouse num ambiente: medidas';
const HELP_WALK = COARSE ? 'Joystick: andar · arraste a tela: olhar · toque num ambiente: medidas' : 'Arraste: olhar · W A S D / setas: andar · Shift: correr';
const HELP_LOT = 'Terreno da matrícula 67.124 · 13,00 m (loja) · 11,00 m (entrada do condomínio) · laterais 25,07 m e 21,85 m · 275,00 m²';
const helpEl = document.getElementById('help');
const flr = () => (floorSel === 'all' ? 1 : floorSel);

/* enquadramento proporcional à tela: afasta a câmera até a meia-largura "need" caber */
const fitState = { base: 20, need: 8.5 };
const fitK = () => THREE.MathUtils.clamp(fitState.need / (fitState.base * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect), 1, 2.6);
let lastK = 1;
const fit = (p, t, need) => { fitState.base = p.distanceTo(t); fitState.need = need; lastK = fitK(); return p.clone().sub(t).multiplyScalar(lastK).add(t); };

function goView(v, instant) {
  const wasLot = view === 'terreno';
  view = v;
  helpEl.textContent = v === 'walk' ? HELP_WALK : v === 'terreno' ? HELP_LOT : HELP_ORBIT; helpEl.classList.remove('gone');
  controls.enabled = v !== 'walk';
  walk.active = v === 'walk';
  camera.near = v === 'walk' ? 0.08 : 0.3; camera.updateProjectionMatrix();
  joy.style.display = v === 'walk' && COARSE ? 'block' : 'none';
  if (v !== 'terreno') { stopLot(); if (wasLot) applyFloors(); }
  const ms = instant ? 1 : 900;
  controls.maxPolarAngle = Math.PI * .499;
  if (v === 'fachada') { const t = atFront(-.5, 0, 6); flyTo(fit(atFront(21, 7.5, 5.5), t, 9.2), t, ms); }
  if (v === 'entrada') { const t = atBack(-.5, 0, 6); flyTo(fit(atBack(21, -7, 5.5), t, 7.6), t, ms); }
  if (v === 'iso') { const t = V(0, 5, 0); flyTo(fit(V(34, 24, 32), t, 15), t, ms); }
  if (v === 'planta') {
    if (floorSel === 'all') { floorSel = 3; applyFloors(); }
    const y = LV(flr()), t = V(0, y, 0);
    flyTo(fit(V(0, y + 33, 0.08), t, 7.8), t, ms); controls.maxPolarAngle = Math.PI;
  }
  if (v === 'terreno') {
    applyFloors();
    const t = V(0, 0, 0);
    flyTo(fit(V(0, 47, 0.08), t, 10), t, ms); controls.maxPolarAngle = Math.PI;
    startLot(instant ? 0 : 700);
  }
  if (v === 'walk') {
    if (floorSel === 'all') { floorSel = 1; applyFloors(); }
    const y = LV(flr());
    const sp = toW(INFO.xc, y + 1.6, 0);
    walk.pos.copy(sp); walk.yaw = THETA; walk.pitch = 0;
    flyTo(walk.pos.clone(), walk.pos.clone().add(V(0, 0, -1)), 700);
  }
  setPlanCut(v === 'planta');
  refreshUI();
  clearTimeout(goView.t); goView.t = setTimeout(() => helpEl.classList.add('gone'), v === 'terreno' ? 14000 : 7000);
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => goView(b.dataset.view));

/* ---------- menu recolhível (celular) ---------- */
const panel = document.getElementById('panel'), menuBtn = document.getElementById('menu');
menuBtn.onclick = () => { const open = panel.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', open); };
const syncPanel = () => { panel.classList.toggle('open', !NARROW.matches); menuBtn.setAttribute('aria-expanded', String(!NARROW.matches)); };
syncPanel();
NARROW.addEventListener('change', () => { syncPanel(); hideHover(); });

/* ---------- caminhar (WASD + olhar + joystick) ---------- */
const walk = { active: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, keys: {}, joy: { x: 0, y: 0 } };
addEventListener('keydown', e => { walk.keys[e.code] = true; if (walk.active) wake(); });
addEventListener('keyup', e => { walk.keys[e.code] = false; });
addEventListener('blur', () => { walk.keys = {}; });
const joy = document.getElementById('joy'), knob = document.getElementById('knob');
joy.addEventListener('pointerdown', e => { joy.setPointerCapture(e.pointerId); moveJoy(e); e.stopPropagation(); });
joy.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') moveJoy(e); });
const stopJoy = () => { walk.joy.x = walk.joy.y = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', stopJoy); joy.addEventListener('pointercancel', stopJoy);
function moveJoy(e) {
  const r = joy.getBoundingClientRect(), c = r.width / 2; let x = (e.clientX - r.left - c) / (c * .8), y = (e.clientY - r.top - c) / (c * .8);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  walk.joy.x = x; walk.joy.y = y; knob.style.transform = `translate(${x * c * .6}px,${y * c * .6}px)`;
}
let lookId = null, lookLast = null;
canvas.addEventListener('pointerdown', e => { if (walk.active) { lookId = e.pointerId; lookLast = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => {
  if (walk.active && lookId === e.pointerId && lookLast) {
    walk.yaw -= (e.clientX - lookLast[0]) * .005; walk.pitch = THREE.MathUtils.clamp(walk.pitch - (e.clientY - lookLast[1]) * .004, -1.2, 1.2);
    lookLast = [e.clientX, e.clientY]; wake();
  }
});
const endLook = e => { if (e.pointerId === lookId) { lookId = null; lookLast = null; } };
canvas.addEventListener('pointerup', endLook); canvas.addEventListener('pointercancel', endLook);
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3();
function stepWalk(dt) {
  if (!walk.active || tween) return false;
  const k = walk.keys;
  const fx = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - walk.joy.y;
  const sx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + walk.joy.x;
  if (fx || sx) {
    const sp = (k.ShiftLeft ? 4.5 : 2.2) * dt;
    _f.set(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)); _r.set(Math.cos(walk.yaw), 0, -Math.sin(walk.yaw));
    const prevPos = walk.pos.clone();
    walk.pos.addScaledVector(_f, fx * sp).addScaledVector(_r, sx * sp);
    if (!lotContains(walk.pos.x, walk.pos.z)) walk.pos.copy(prevPos);
  }
  camera.position.copy(walk.pos);
  _d.set(-Math.sin(walk.yaw) * Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw) * Math.cos(walk.pitch));
  controls.target.copy(walk.pos).add(_d); camera.lookAt(controls.target);
  return !!(fx || sx) || dirty;
}

/* ---------- hover / toque com cotas ---------- */
const rooms = getRooms();
const hitGroup = new THREE.Group(); B.add(hitGroup);
const hitGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
for (const r of rooms) {
  let geo = hitGeo;
  if (r.poly) { geo = new THREE.ShapeGeometry(new THREE.Shape(r.poly.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2); }
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xc62828, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  if (r.poly) m.position.set(0, r.y, 0); else { m.scale.set(r.w, 1, r.d); m.position.set(r.cx, r.y, r.cz); }
  m.userData.room = r; m.visible = false; r.mesh = m; hitGroup.add(m);
}
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
const tip = document.getElementById('tip'), labelsEl = document.getElementById('labels');
let cur = null, dimObj = null, anim = 0;
const dimMat = new THREE.MeshBasicMaterial({ color: 0xc62828, depthTest: false, transparent: true });
const areaOf = (r) => r.area ?? r.w * r.d;

function makeDims(r) {
  const g = new THREE.Group();
  const y = r.y + .04, t = .05, hx = r.w / 2, hz = r.d / 2, off = .22;
  const bar = (cx, cz, sx, sz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, t, sz), dimMat); m.position.set(cx, y, cz); m.renderOrder = 999; g.add(m); return m; };
  const bz = r.cz + hz + off, bx = r.cx + hx + off;
  g.userData.items = [
    { m: bar(r.cx, bz, r.w, t), axis: 'x' }, { m: bar(r.cx - hx, bz, t, .3), axis: 'z' }, { m: bar(r.cx + hx, bz, t, .3), axis: 'z' },
    { m: bar(bx, r.cz, t, r.d), axis: 'z' }, { m: bar(bx, r.cz - hz, .3, t), axis: 'x' }, { m: bar(bx, r.cz + hz, .3, t), axis: 'x' },
  ];
  g.userData.pts = [
    { p: V(r.cx, y, bz + .25), txt: `${fmt(r.w)} m` },
    { p: V(bx + .35, y, r.cz), txt: `${fmt(r.d)} m` },
    { p: V(r.cx, y + .1, r.cz), txt: `${areaOf(r).toFixed(1).replace('.', ',')} m²` },
  ];
  return g;
}
function showHover(r, cx, cy) {
  if (cur === r) { placeTip(cx, cy); return; }
  hideHover(true);
  cur = r; anim = 0; r.mesh.visible = true; r.mesh.material.opacity = 0;
  if (dimsEl.checked) {
    dimObj = makeDims(r); B.add(dimObj);
    dimObj.userData.labels = dimObj.userData.pts.map(pt => {
      const d = document.createElement('div'); d.className = 'dl'; d.textContent = pt.txt; labelsEl.appendChild(d);
      requestAnimationFrame(() => d.classList.add('show')); return d;
    });
  }
  tip.innerHTML = `<b>${r.name}</b>${fmt(r.w)} × ${fmt(r.d)} m · ${areaOf(r).toFixed(1).replace('.', ',')} m²<br><small>${r.aptName}</small>`;
  tip.classList.toggle('docked', compact());
  tip.classList.add('show'); placeTip(cx, cy); wake();
}
function placeTip(x, y) {
  if (compact()) return;
  const half = tip.offsetWidth / 2 + 8;
  tip.style.left = Math.min(Math.max(x, half), innerWidth - half) + 'px';
  tip.style.top = Math.max(y, tip.offsetHeight + 24) + 'px';
}
function hideHover(keepTip) {
  if (cur) { cur.mesh.material.opacity = 0; cur.mesh.visible = false; cur = null; }
  if (dimObj) { B.remove(dimObj); dimObj.userData.labels.forEach(d => d.remove()); dimObj = null; }
  if (!keepTip) tip.classList.remove('show');
  wake();
}
function pick(e) {
  if (presenting || covering) return;
  if (floorSel === 'all' || view === 'terreno') { hideHover(); return; }
  const rect = canvas.getBoundingClientRect();
  ptr.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const cand = rooms.filter(r => r.floor === (floorSel === -1 ? 'L' : floorSel)).map(r => { r.mesh.visible = true; return r.mesh; });
  const hits = ray.intersectObjects(cand, false);
  cand.forEach(m => { if (m.userData.room !== cur) m.visible = false; });
  if (hits.length) {
    const best = hits.sort((a, b) => areaOf(a.object.userData.room) - areaOf(b.object.userData.room) || a.distance - b.distance)[0];
    showHover(best.object.userData.room, e.clientX, e.clientY);
  } else hideHover();
}
let lastPick = 0;
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons !== 0 || walk.active) return;
  const now = performance.now(); if (now - lastPick < 40) return; lastPick = now; pick(e);   // limita o raycast a ~25/s
});
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
canvas.addEventListener('pointerup', e => {
  if (e.pointerType !== 'mouse' && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8 && performance.now() - down[2] < 400) pick(e);
});
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideHover(); });

/* ---------- animação das dimensões do TERRENO ---------- */
const lot = { group: null, items: [], labels: [], fill: null, t0: 0, active: false, fillMat: null };
const lotMat = new THREE.MeshBasicMaterial({ color: 0xc62828, depthTest: false, transparent: true });
function lotLine(a, b, t0, dur) {            // linha dourada que "cresce" de a para b
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const pivot = new THREE.Group(); pivot.position.set(a[0], .12, a[1]); pivot.rotation.y = Math.atan2(-dz, dx);
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, .08, .26), lotMat); m.position.x = .5; m.renderOrder = 998; pivot.add(m);
  pivot.scale.x = .0001; lot.group.add(pivot);
  lot.items.push({ pivot, len, t0, dur });
}
function lotLabel(txt, p, t0, cls = '') {
  const el = document.createElement('div'); el.className = 'dl lot ' + cls; el.innerHTML = txt; labelsEl.appendChild(el);
  lot.labels.push({ el, p: V(p[0], p[1], p[2]), t0, shown: false });
}
function startLot(delayMs) {
  stopLot();
  lot.group = new THREE.Group(); scene.add(lot.group);
  const P = LOT.pts, T = 1100, s0 = delayMs;
  lotLine(P[0], P[1], s0, T * 1.3);                   // 13,00 m — frente da matrícula (loja)
  lotLine(P[1], P[2], s0 + T * 1.3, T * 1.6);         // 21,85 m — lado esquerdo
  lotLine(P[2], P[3], s0 + T * 2.9, T * 1.1);         // 11,00 m — frente (entrada do condomínio)
  lotLine(P[3], P[0], s0 + T * 4.0, T * 1.7);         // 25,07 m — lado direito
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], off = (m, n, d) => [m[0] + n[0] * d, .3, m[1] + n[1] * d];
  const nR = unit(P[1], P[2]), nRt = [nR[1], -nR[0]], nL = unit(P[3], P[0]), nLt = [-nL[1], nL[0]];
  lotLabel('<b>13,00 m</b><span>frente (matrícula) · loja</span>', off(mid(P[0], P[1]), NF, 1.8), s0 + T * .9, 'big');
  lotLabel('<b>21,85 m</b><span>lado esquerdo</span>', off(mid(P[1], P[2]), nRt[0] > 0 ? nRt : [-nRt[0], -nRt[1]], 2.2), s0 + T * 2.2);
  lotLabel('<b>11,00 m</b><span>fundos (matrícula) · entrada do condomínio</span>', off(mid(P[2], P[3]), NB, 1.8), s0 + T * 3.4, 'big');
  lotLabel('<b>25,07 m</b><span>lado direito</span>', off(mid(P[3], P[0]), nLt[0] < 0 ? nLt : [-nLt[0], -nLt[1]], 2.2), s0 + T * 5.0);
  lotLabel(`<b>Área do terreno</b><span>${LOT.area.toFixed(2).replace('.', ',')} m²</span>`, [0, .3, 0], s0 + T * 6.4, 'area');
  lotLabel('RUA PADRE SABÓIA DE MEDEIROS', [FRONT[0] + NF[0] * 8, .1, FRONT[1] + NF[1] * 8], s0 + T * .9, 'street');
  lotLabel('RUA DO CONDOMÍNIO', [BACK[0] + NB[0] * 8, .1, BACK[1] + NB[1] * 8], s0 + T * 3.4, 'street');
  lot.fillMat = new THREE.MeshBasicMaterial({ color: 0xc62828, transparent: true, opacity: 0, depthWrite: false });
  const sh = new THREE.Shape(LOT.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  lot.fill = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), lot.fillMat); lot.fill.position.y = .06; lot.group.add(lot.fill);
  lot.t0 = performance.now(); lot.active = true; wake();
}
function stopLot() {
  if (lot.group) { scene.remove(lot.group); lot.group = null; }
  lot.labels.forEach(l => l.el.remove()); lot.labels = []; lot.items = []; lot.active = false;
}
let LOT_SPEED = +(new URLSearchParams(location.search).get('lotspeed') || 1);
const ease = (k) => 1 - Math.pow(1 - k, 3);
function stepLot(now) {
  if (!lot.active) return false;
  const t = (now - lot.t0) * LOT_SPEED; let busy = false;
  for (const it of lot.items) { const k = Math.min(1, Math.max(0, (t - it.t0) / it.dur)); it.pivot.scale.x = Math.max(.0001, it.len * ease(k)); if (k < 1) busy = true; }
  for (const l of lot.labels) {
    if (!l.shown && t >= l.t0) { l.shown = true; l.el.classList.add('show'); }
    v3.copy(l.p).project(camera); l.el.style.left = ((v3.x * .5 + .5) * innerWidth) + 'px'; l.el.style.top = ((-v3.y * .5 + .5) * innerHeight) + 'px';
    l.el.style.display = v3.z < 1 ? '' : 'none';
    if (!l.shown) busy = true;
  }
  lot.fillMat.opacity = .22 * ease(Math.min(1, Math.max(0, (t - 6800) / 1400)));
  return busy || t < 9200;
}

/* ---------- APRESENTAÇÃO AUTOMÁTICA (1 minuto) ---------- */
const presBtn = document.getElementById('present'), presStop = document.getElementById('presstop'), capEl = document.getElementById('caption');
const presFill = document.querySelector('#presbar i'), fadeEl = document.getElementById('fade');
const PRES_DUR = 60;
const eio = (k) => (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const move = (p0, t0, p1, t1) => (k) => ({ p: V(...p0).lerp(V(...p1), eio(k)), t: V(...t0).lerp(V(...t1), eio(k)) });
const orbit = (c, r, h0, h1, a0, a1, ty) => (k) => { const e = eio(k), a = a0 + (a1 - a0) * e, h = h0 + (h1 - h0) * e; return { p: V(c[0] + Math.sin(a) * r, h, c[2] + Math.cos(a) * r), t: V(c[0], ty, c[2]) }; };
const apt = (name, apto, floor) => rooms.find(r => r.floor === floor && r.name.startsWith(name) && r.aptName.startsWith(apto));
let presSegs = null, presT0 = 0, presSeg = -1, presEv = [];

function buildPresentation() {
  const sala1 = apt('Sala', 'Apto 01', 1);
  const y1 = L[1];
  const room03 = (n) => apt(n, 'Apto 03', 1);
  const sc = sala1 ? toW(sala1.cx, y1 + 1.5, sala1.cz) : V(-3, y1 + 1.5, -6), st = sala1 ? toW(sala1.cx - sala1.w * .5, y1 + 1.2, sala1.cz + .3) : V(-6, y1 + 1.2, -6);
  const sc2 = sala1 ? toW(sala1.cx + sala1.w * .3, y1 + 1.55, sala1.cz - .8) : sc;
  const aN = Math.atan2(NB[0], NB[1]);
  const A = (v) => [v.x, v.y, v.z];
  const fr = (n, lat, y) => A(atFront(n, lat, y)), bk = (n, lat, y) => A(atBack(n, lat, y));
  return [
    { d: 6, st: { view: 'fachada', floor: 'all' }, cam: move(fr(29, 11, 5.5), fr(-.5, 0, 6), fr(20, 4, 6.5), fr(-.5, 0, 6)), cap: 'Supremo Veículos · loja na cota -5,50 e 3 pavimentos de apartamentos · fachadas em granito preto' },
    { d: 8, st: { view: 'terreno', floor: 'all', lot: true }, cam: move([0, 68, .1], [0, 0, 0], [0, 54, .1], [0, 0, 0]), cap: 'Terreno da matrícula: 13,00 m (loja) × 11,00 m (entrada) · lados 25,07 m e 21,85 m · 275 m²' },
    { d: 6, st: { view: 'entrada', floor: 'all' }, cam: orbit([BACK[0], 0, BACK[1]], 24, 5, 6, aN + .42, aN - .18, 6), cap: 'Entrada do condomínio pela frente de 11 m · sacadas dentro do lote' },
    { d: 7, st: { view: 'iso', floor: 'all' }, cam: orbit([0, 0, 0], 46, 24, 18, .55, 2.5, 5), cap: 'Laterais em cinza claro · sem janelas nas divisas · telhado de uma água' },
    { d: 8, st: { view: 'planta', floor: 1, plan: true }, cam: move([0, 36, .08], [0, y1, 0], [0, 31, 5], [0, y1, 0]), cap: '6 apartamentos por andar · 2 quartos e jardim de inverno de 0,60 m · cotas em todas as paredes',
      ev: [[1.0, () => room03('Quarto')], [3.2, () => room03('Banheiro')], [5.4, () => room03('Sala')]] },
    { d: 6, st: { view: 'iso', floor: 1 }, cam: move(A(sc), A(st), A(sc2), A(st)), cap: 'Interior: porcelanato polido, cozinha na parede da janela, cortinas e plantas' },
    { d: 5, st: { view: 'planta', floor: -1, plan: true }, cam: move([0, 36, .08], [0, -5.5, 0], [0, 32, 3], [0, -5.5, 0]), cap: 'Loja Supremo Veículos na cota -5,50, sob o apartamento 1: entrada pela rua do lado de 13 m' },
    { d: 7, st: { view: 'iso', floor: 4 }, cam: move(fr(27, 5, 15.2), [0, 10.6, 0], fr(16, 2, 14.4), [0, 10.5, -5]), cap: 'Cobertura: lazer com 3 churrasqueiras, pia, 3 banheiros e telhado de zinco de uma água' },
    { d: 7, st: { view: 'entrada', floor: 'all', night: true }, cam: move(bk(22, -7, 4.6), bk(-.5, 0, 6), bk(14, -3.2, 3.6), bk(-.5, 0, 5.6)), cap: 'À noite: arandelas e iluminação acesas' },
  ];
}
function presState(s) {
  view = s.view; floorSel = s.floor;
  if (s.lot) { LOT_SPEED = 1.15; startLot(0); } else stopLot();
  setNight(!!s.night);
  applyFloors(); setPlanCut(!!s.plan); hideHover(); refreshUI();
}
function startPresentation() {
  if (presenting) return;
  presSegs = buildPresentation(); presenting = true; presSeg = -1; presT0 = performance.now() - (+new URLSearchParams(location.search).get('pt') || 0) * 1000; presEv = [];
  document.body.classList.add('presenting'); controls.enabled = false; walk.active = false; joy.style.display = 'none';
  camera.near = .3; camera.updateProjectionMatrix(); tween = null; panel.classList.remove('open'); wake();
}
function stopPresentation() {
  if (!presenting) return;
  presenting = false; document.body.classList.remove('presenting'); capEl.classList.remove('show'); controls.enabled = true;
  stopLot(); setNight(false); LOT_SPEED = +(new URLSearchParams(location.search).get('lotspeed') || 1);
  floorSel = 'all'; applyFloors(); goView('entrada'); syncPanel(); hideHover();
}
function presTick(now) {
  const t = (now - presT0) / 1000;
  if (t >= PRES_DUR) { stopPresentation(); return; }
  let acc = 0, i = 0; while (i < presSegs.length - 1 && t >= acc + presSegs[i].d) { acc += presSegs[i].d; i++; }
  const seg = presSegs[i], k = Math.min(1, (t - acc) / seg.d);
  if (i !== presSeg) {                                         // troca de cena: corte pelo preto + legenda
    presSeg = i; presState(seg.st); presEv = (seg.ev || []).map(([at, fn]) => ({ at, fn, done: false }));
    fadeEl.style.transition = 'none'; fadeEl.style.opacity = 1; requestAnimationFrame(() => { fadeEl.style.transition = 'opacity .7s'; fadeEl.style.opacity = 0; });
    capEl.classList.remove('show'); setTimeout(() => { if (presenting) { capEl.textContent = seg.cap; capEl.classList.add('show'); } }, 350);
  }
  for (const ev of presEv) if (!ev.done && t - acc >= ev.at) { ev.done = true; const r = ev.fn(); if (r) showHover(r, innerWidth / 2, innerHeight * .3); }
  const c = seg.cam(k); camera.position.copy(c.p); controls.target.copy(c.t); camera.lookAt(c.t);
  presFill.style.width = (t / PRES_DUR * 100).toFixed(2) + '%';
}
presBtn.onclick = startPresentation; presStop.onclick = stopPresentation;

/* ---------- CAPA DE REVISTA 3D: título gigante ATRÁS do prédio (objeto 3D), câmera em baixo ângulo com leve balanço ---------- */
const coverBtn = document.getElementById('coverbtn'), coverClose = document.getElementById('coverclose');
const mastTex = (() => {
  const c = document.createElement('canvas'); c.width = 2400; c.height = 760; const g = c.getContext('2d');
  g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  g.fillStyle = '#e8b341'; g.font = 'italic 900 560px Georgia, "Times New Roman", serif'; g.fillText('VM', 470, 560);
  g.fillStyle = '#f4efe4'; g.font = '700 262px Georgia, "Times New Roman", serif'; g.fillText('VEÍCULOS', 1690, 520);
  g.fillStyle = '#e8b341'; g.fillRect(1040, 586, 1300, 8);
  g.fillStyle = '#f4efe4'; g.font = '600 62px "Segoe UI", Arial, sans-serif'; g.fillText('A R Q U I T E T U R A   ·   M O D E L O   3 D', 1690, 690);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
const mast = new THREE.Mesh(new THREE.PlaneGeometry(46, 46 * 760 / 2400), new THREE.MeshBasicMaterial({ map: mastTex, transparent: true, toneMapped: false, fog: false, depthWrite: false }));
mast.visible = false; mast.renderOrder = -5; scene.add(mast);
let coverT0 = 0;
function coverCam(t) {
  const sway = Math.sin(t * .22), lift = Math.sin(t * .17 + 1);
  // celular em pé: recua a câmera para o prédio caber na largura (quanto mais estreita a tela, mais longe)
  const pf = 1 + Math.max(0, 1 - camera.aspect) * .85;
  return { p: atFront(29 * pf + sway * 1.5, 12 * pf + sway * 3.2, 3.4 + (pf - 1) * 7 + lift * .5), t: atFront(-5, -1.5, 13.4) };
}
function coverTick(now) {
  const c = coverCam((now - coverT0) / 1000);
  camera.position.copy(c.p); controls.target.copy(c.t); camera.lookAt(c.t);
  const dir = c.t.clone().sub(c.p).setY(0).normalize();
  mast.position.copy(c.t).addScaledVector(dir, 15); mast.position.y = 26; mast.lookAt(camera.position.x, mast.position.y, camera.position.z);
  // título 3D: nunca mais largo que 92% da largura visível na distância dele
  const dist = mast.position.distanceTo(camera.position), visW = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const ms = Math.min(1, .92 * visW / 46); mast.scale.set(ms, ms, 1);
}
function startCover() {
  if (covering || presenting) return;
  covering = true; coverT0 = performance.now(); document.body.classList.add('cover'); controls.enabled = false; walk.active = false; joy.style.display = 'none';
  floorSel = 'all'; applyFloors(); setPlanCut(false); stopLot(); hideHover(); setNight(true); mast.visible = true; tween = null; panel.classList.remove('open');
  camera.near = .3; camera.updateProjectionMatrix(); refreshUI(); wake();
}
function stopCover() {
  if (!covering) return;
  covering = false; document.body.classList.remove('cover'); mast.visible = false; controls.enabled = true; setNight(false); goView('entrada'); syncPanel();
}
coverBtn.onclick = startCover; coverClose.onclick = stopCover;
if (new URLSearchParams(location.search).get('cover') === '1') setTimeout(startCover, 600);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { stopPresentation(); stopCover(); } });
if (new URLSearchParams(location.search).get('present') === '1') setTimeout(startPresentation, 800);   // ?present=1 inicia sozinho

/* ---------- tamanho / resolução adaptativa ---------- */
function resize() {
  const w = innerWidth, h = innerHeight;
  const nmax = targetPR();       // zoom do navegador / troca de monitor
  if (nmax !== maxPR) { maxPR = nmax; pr = Math.min(pr, maxPR); renderer.setPixelRatio(pr); }
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); }
  camera.aspect = w / h;
  camera.fov = h > w ? 58 : 45;
  camera.updateProjectionMatrix();
  // reenquadra mantendo a posição relativa escolhida pelo usuário
  const k = fitK();
  if (!walk.active && !tween && Math.abs(k - lastK) > .002) {
    camera.position.sub(controls.target).multiplyScalar(k / lastK).add(controls.target);
    lastK = k;
  }
  wake();
}
let rz = 0;
const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(resize); };
addEventListener('resize', onResize); addEventListener('orientationchange', () => setTimeout(resize, 250));
if (window.visualViewport) visualViewport.addEventListener('resize', onResize);
resize();
let ft = 0, fn = 0;
function adaptRes(dt) {
  ft += dt; fn++; if (fn < 45) return;
  const avg = ft / fn; ft = 0; fn = 0;
  const floorPR = Math.min(1, devicePixelRatio || 1);       // nunca abaixo da resolução nativa
  if (avg > .03 && pr > floorPR) { pr = Math.max(floorPR, pr - .25); renderer.setPixelRatio(pr); resize(); }
  else if (avg < .013 && pr < maxPR) { pr = Math.min(maxPR, pr + .25); renderer.setPixelRatio(pr); resize(); }
}

/* ---------- loop ---------- */
const clock = new THREE.Clock(), v3 = new THREE.Vector3();
let hidden = document.hidden;
document.addEventListener('visibilitychange', () => { hidden = document.hidden; if (!hidden) { clock.getDelta(); wake(); } });
function loop(now) {
  requestAnimationFrame(loop);
  if (hidden) return;
  const dt = Math.min(clock.getDelta(), .05);
  let need = dirty; dirty = false;
  if (tween) { tween(now); need = true; }
  if (walk.active) { if (stepWalk(dt)) need = true; }
  else if (controls.update()) need = true;
  const lotBusy = stepLot(now); if (lotBusy) need = true;
  if (wd.labels.length) {
    for (const l of wd.labels) { v3.copy(l.p); B.localToWorld(v3); v3.project(camera); l.el.style.left = ((v3.x * .5 + .5) * innerWidth) + 'px'; l.el.style.top = ((-v3.y * .5 + .5) * innerHeight) + 'px'; l.el.style.display = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 ? '' : 'none'; }
  }
  if (covering) { coverTick(now); need = true; }
  if (presenting) { presTick(now); need = true; }
  if (cur) {
    const wasAnim = anim < 1; if (wasAnim) need = true;
    anim = Math.min(1, anim + dt * 3.2);
    const e = 1 - Math.pow(1 - anim, 3);
    cur.mesh.material.opacity = .38 * e;      // estabiliza (sem pulsar), para a cena parar e receber o quadro final
    if (dimObj) {
      for (const it of dimObj.userData.items) it.m.scale[it.axis] = Math.max(.001, e);
      dimObj.userData.pts.forEach((pt, i) => {
        v3.copy(pt.p); B.localToWorld(v3); v3.project(camera);
        const lab = dimObj.userData.labels[i];
        lab.style.left = ((v3.x * .5 + .5) * innerWidth) + 'px'; lab.style.top = ((-v3.y * .5 + .5) * innerHeight) + 'px';
        lab.style.display = v3.z < 1 ? '' : 'none';
      });
    }
  }
  // refinamento progressivo: câmera em movimento = quadro leve; parou = quadro completo com oclusão ambiental
  if (!camera.position.equals(_lp) || !camera.quaternion.equals(_lq)) { _lp.copy(camera.position); _lq.copy(camera.quaternion); lastMove = now; pendingHQ = true; need = true; }
  const idle = now - lastMove > 160;
  if (pendingHQ && idle) { need = true; pendingHQ = false; }
  if (!need) return;
  const still = idle && !presenting && !covering && !tween && !lotBusy && !walk.active && !(cur && anim < 1);
  if (composer && (idle || (presenting && pr >= 1))) {
    rpass.enabled = !still; ssaaPass.enabled = still; gtaoPass.enabled = !planClip;
    const t0 = performance.now(); composer.render(); const ms = performance.now() - t0;
    if (still) {                                                    // ajusta a qualidade do quadro final à velocidade da máquina
      if (ms > 450 && ssaaLevel > 2) ssaaPass.sampleLevel = --ssaaLevel; else if (ms < 70 && ssaaLevel < 4) ssaaPass.sampleLevel = ++ssaaLevel;
    }
  } else renderer.render(scene, camera);
  adaptRes(dt);
}
applyFloors(); refreshUI(); setPlanCut(false);
applyLook(); goView('entrada', true); helpEl.classList.remove('gone');
// atalhos por URL: ?view=fachada|entrada|iso|planta|terreno|walk  &floor=all|0..4  &night=1  &cut=0
{
  const qs = new URLSearchParams(location.search);
  if (qs.get('cut') === '0') { cutEl.checked = false; }
  if (qs.has('floor')) { const f = qs.get('floor'); floorSel = f === 'all' ? 'all' : f === 'loja' ? -1 : +f; applyFloors(); refreshUI(); }
  if (qs.get('night') === '1') setNight(true);
  if (qs.has('view')) goView(qs.get('view'), true);
  if (qs.has('cam')) {                      // ?cam=x,y,z,alvoX,alvoY,alvoZ : enquadramento exato (testes/apresentações)
    const v = qs.get('cam').split(',').map(Number);
    tween = null; camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); controls.update(); wake();
  }
}
// os atalhos valem só na carga: limpa a URL para que atualizar a página sempre comece na fachada
// ?dump=1: escreve os dados do modelo (paredes, ambientes, informações) como JSON no DOM (usado para gerar as plantas em PDF)
if (new URLSearchParams(location.search).get('dump')) {
  const pre = document.createElement('pre'); pre.id = 'dump';
  pre.textContent = JSON.stringify({ cars: carSpots.filter((c) => c.y < -5).map(({ x, z, yaw, color }) => ({ x, z, yaw, color })), furn: getFurn(), dimWalls: getDimWalls(), rooms: getRooms().map(({ mesh, ...r }) => r), info: getInfo() });
  document.body.appendChild(pre);
}
if (location.search) history.replaceState(null, '', location.pathname + location.hash);
requestAnimationFrame(loop);
window.__app = { camera, controls, scene, goView, rooms, renderer, INFO, B, toW, dimWalls: getDimWalls(), THETA, LOT, get pr() { return pr; } };

