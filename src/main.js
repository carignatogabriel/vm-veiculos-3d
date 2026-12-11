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
import { buildBuilding, getRooms, getInfo, getNightLights, placeCars, setPlanMode, setNightMaterials, L, HZ, hw, LOT } from './build.js';

const COARSE = matchMedia('(pointer:coarse)').matches;
const NARROW = matchMedia('(max-width:720px)');
let presenting = false;
const compact = () => COARSE || NARROW.matches || presenting;   // cartão fixo no topo quando toque, tela estreita ou apresentação
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
const targetPR = () => (COARSE ? Math.min(devicePixelRatio || 1, 2) : Math.min(Math.max(devicePixelRatio || 1, 1.75), 2.5));
let maxPR = targetPR(), pr = maxPR;
renderer.setPixelRatio(pr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;          // cena estática: sombra calculada só quando algo muda
renderer.toneMapping = THREE.NeutralToneMapping;   // cores fiéis, no espírito do render realista do Revit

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
  if (!night) scene.background = hdr;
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

const { floors, roofG, root } = buildBuilding();
scene.add(root);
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
  if (on) { planeCut.constant = L[flr()] + 1.3; renderer.clippingPlanes = [planeCut]; }
  else renderer.clippingPlanes = [];
  setPlanMode(on, planeCut.constant);
  sun.shadow.intensity = on ? 0 : 1;          // planta de arquitetura: sem sombras projetadas
  wake();
}

/* ---------- estado: vista, pavimento, corte, luz ---------- */
let view = 'fachada', floorSel = 'all', night = false;
const cutEl = document.getElementById('cut'), dimsEl = document.getElementById('dims');
const floorsEl = document.getElementById('floors');
const FL = [['all', 'Todos'], [0, 'Térreo'], [1, '1º'], [2, '2º'], [3, '3º'], [4, 'Cobertura']];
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
  renderer.shadowMap.needsUpdate = true; wake();
}
cutEl.onchange = () => { applyFloors(); hideHover(); };
dimsEl.onchange = () => hideHover();
function refreshUI() {
  document.querySelectorAll('#floors button').forEach(b => b.classList.toggle('on', b.dataset.f === String(floorSel)));
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  document.querySelectorAll('[data-light]').forEach(b => b.classList.toggle('on', (b.dataset.light === 'night') === night));
}
function setNight(on) {
  night = on; const c = on ? NIGHT : DAY;
  scene.background = (on || !skyTex) ? new THREE.Color(c.bg) : skyTex; scene.fog.color.set(c.bg);
  sun.intensity = c.sun; fill.intensity = on ? .08 : .75; hemi.intensity = c.hemi; scene.environmentIntensity = c.env; renderer.toneMappingExposure = c.exp;
  setNightMaterials(on); getNightLights().forEach(l => { l.intensity = on ? l.userData.I : 0; }); renderer.shadowMap.needsUpdate = true; refreshUI(); wake();
}
document.querySelectorAll('[data-light]').forEach(b => b.onclick = () => setNight(b.dataset.light === 'night'));

const HELP_ORBIT = COARSE ? '1 dedo: girar · 2 dedos: zoom e mover · toque num ambiente: medidas' : 'Arraste: girar · Scroll: zoom · Botão direito: mover · Passe o mouse num ambiente: medidas';
const HELP_WALK = COARSE ? 'Joystick: andar · arraste a tela: olhar · toque num ambiente: medidas' : 'Arraste: olhar · W A S D / setas: andar · Shift: correr';
const HELP_LOT = 'Terreno trapezoidal · 13,00 m (rua da loja) × 11,00 m (entrada do condomínio) × 25,00 m de comprimento';
const helpEl = document.getElementById('help');
const flr = () => (floorSel === 'all' ? 0 : floorSel);

/* enquadramento proporcional à tela: afasta a câmera até a meia-largura "need" caber */
const fitState = { base: 20, need: 8.5 };
const fitK = () => THREE.MathUtils.clamp(fitState.need / (fitState.base * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect), 1, 2.6);
let lastK = 1;
const fit = (p, t, need) => { fitState.base = p.distanceTo(t); fitState.need = need; lastK = fitK(); return p.clone().sub(t).multiplyScalar(lastK).add(t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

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
  if (v === 'fachada') { const t = V(0, 6, 12); flyTo(fit(V(7.5, 5.5, 33), t, 8.8), t, ms); }
  if (v === 'entrada') { const t = V(0, 6, -12); flyTo(fit(V(-7, 5.5, -33), t, 7.6), t, ms); }
  if (v === 'iso') { const t = V(0, 5, 0); flyTo(fit(V(34, 24, 32), t, 15), t, ms); }
  if (v === 'planta') {
    if (floorSel === 'all') { floorSel = 3; applyFloors(); }
    const y = L[flr()], t = V(0, y, 0);
    flyTo(fit(V(0, y + 33, 0.08), t, 7.8), t, ms); controls.maxPolarAngle = Math.PI;
  }
  if (v === 'terreno') {
    applyFloors();
    const t = V(0, 0, 0);
    flyTo(fit(V(0, 47, 0.08), t, 10), t, ms); controls.maxPolarAngle = Math.PI;
    startLot(instant ? 0 : 700);
  }
  if (v === 'walk') {
    if (floorSel === 'all') { floorSel = 0; applyFloors(); }
    const y = L[flr()];
    walk.pos.set(0, y + 1.6, flr() === 0 ? 9.5 : 4); walk.yaw = 0; walk.pitch = 0;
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
    walk.pos.addScaledVector(_f, fx * sp).addScaledVector(_r, sx * sp);
    walk.pos.z = THREE.MathUtils.clamp(walk.pos.z, -HZ + .4, HZ - .4);
    const lim = hw(walk.pos.z) - .5; walk.pos.x = THREE.MathUtils.clamp(walk.pos.x, -lim, lim);
  }
  camera.position.copy(walk.pos);
  _d.set(-Math.sin(walk.yaw) * Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw) * Math.cos(walk.pitch));
  controls.target.copy(walk.pos).add(_d); camera.lookAt(controls.target);
  return !!(fx || sx) || dirty;
}

/* ---------- hover / toque com cotas ---------- */
const rooms = getRooms();
const hitGroup = new THREE.Group(); scene.add(hitGroup);
const hitGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
for (const r of rooms) {
  let geo = hitGeo;
  if (r.poly) { geo = new THREE.ShapeGeometry(new THREE.Shape(r.poly.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2); }
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8b341, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  if (r.poly) m.position.set(0, r.y, 0); else { m.scale.set(r.w, 1, r.d); m.position.set(r.cx, r.y, r.cz); }
  m.userData.room = r; m.visible = false; r.mesh = m; hitGroup.add(m);
}
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
const tip = document.getElementById('tip'), labelsEl = document.getElementById('labels');
let cur = null, dimObj = null, anim = 0;
const dimMat = new THREE.MeshBasicMaterial({ color: 0xe8b341, depthTest: false, transparent: true });
const fmt = (n) => n.toFixed(2).replace('.', ',');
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
    dimObj = makeDims(r); scene.add(dimObj);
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
  if (dimObj) { scene.remove(dimObj); dimObj.userData.labels.forEach(d => d.remove()); dimObj = null; }
  if (!keepTip) tip.classList.remove('show');
  wake();
}
function pick(e) {
  if (presenting) return;
  if (floorSel === 'all' || view === 'terreno') { hideHover(); return; }
  const rect = canvas.getBoundingClientRect();
  ptr.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const cand = rooms.filter(r => r.floor === floorSel).map(r => { r.mesh.visible = true; return r.mesh; });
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
const lotMat = new THREE.MeshBasicMaterial({ color: 0xe8b341, depthTest: false, transparent: true });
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
  const P = LOT.pts, T = 1100;
  const s0 = delayMs;
  lotLine(P[0], P[1], s0, T);                         // 11 m — entrada do condomínio
  lotLine(P[1], P[2], s0 + T, T * 1.3);               // lateral direita
  lotLine(P[2], P[3], s0 + T * 2.3, T * 1.1);         // 13 m — rua da loja
  lotLine(P[3], P[0], s0 + T * 3.4, T * 1.3);         // lateral esquerda
  lotLine([0, -HZ], [0, HZ], s0 + T * 4.7, T * 1.6);  // comprimento 25 m
  for (const sx of [-1, 1]) for (const z of [-HZ, HZ]) { /* marcas nas pontas do eixo */ }
  lotLabel('<b>11,00 m</b><span>frente · entrada do condomínio</span>', [0, .3, -HZ - 1.6], s0 + T * .8, 'big');
  lotLabel('<b>13,00 m</b><span>frente · rua da loja</span>', [0, .3, HZ + 1.6], s0 + T * 3.1, 'big');
  lotLabel('<b>25,00 m</b><span>comprimento</span>', [0, .3, 0], s0 + T * 6.0, 'big');
  lotLabel('<b>25,02 m</b>', [hw(0) + .9, .3, 0], s0 + T * 2.0);
  lotLabel('<b>25,02 m</b>', [-hw(0) - .9, .3, 0], s0 + T * 4.2);
  lotLabel(`<b>Área do terreno</b><span>${LOT.area} m²</span>`, [0, .3, -5.5], s0 + T * 6.6, 'area');
  lotLabel('RUA DA LOJA', [0, .1, HZ + 8], s0 + T * 3.1, 'street');
  lotLabel('RUA DO CONDOMÍNIO', [0, .1, -HZ - 8], s0 + T * .8, 'street');
  lot.fillMat = new THREE.MeshBasicMaterial({ color: 0xe8b341, transparent: true, opacity: 0, depthWrite: false });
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
  lot.fillMat.opacity = .22 * ease(Math.min(1, Math.max(0, (t - 6200) / 1400)));
  return busy || t < 8600;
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
  const sala1 = apt('Sala', 'Apto 01', 1) || { cx: -3, cz: -8, d: 6, w: 4 };
  const y1 = L[1];
  const room03 = (n) => apt(n, 'Apto 03', 1);
  return [
    { d: 6, st: { view: 'fachada', floor: 'all' }, cam: move([12, 5.5, 41], [0, 6, 12], [6, 6.5, 31], [0, 6, 12]), cap: 'VM Veículos · loja no térreo e 3 pavimentos residenciais' },
    { d: 8, st: { view: 'terreno', floor: 'all', lot: true }, cam: move([0, 68, .1], [0, 0, 0], [0, 54, .1], [0, 0, 0]), cap: 'Terreno trapezoidal: 13 m × 11 m × 25 m · 300 m²' },
    { d: 6, st: { view: 'entrada', floor: 'all' }, cam: orbit([0, 0, -12.5], 24, 5, 6, Math.PI + .42, Math.PI - .18, 6), cap: 'Entrada do condomínio pela frente de 11 m' },
    { d: 7, st: { view: 'iso', floor: 'all' }, cam: orbit([0, 0, 0], 46, 24, 18, .55, 2.5, 5), cap: 'Sem janelas nas laterais · aberturas voltadas para o corredor' },
    { d: 8, st: { view: 'planta', floor: 1, plan: true }, cam: move([0, 36, .08], [0, y1, 0], [0, 31, 5], [0, y1, 0]), cap: '6 apartamentos por andar · 35,00 m² úteis cada',
      ev: [[1.0, () => room03('Dormitório')], [3.2, () => room03('Banheiro')], [5.4, () => room03('Sala')]] },
    { d: 6, st: { view: 'iso', floor: 1 }, cam: move([sala1.cx - sala1.w * .22, y1 + 1.55, sala1.cz - sala1.d / 2 + 4.3], [sala1.cx, y1 + 1.2, sala1.cz - sala1.d / 2 - .3], [sala1.cx - sala1.w * .12, y1 + 1.5, sala1.cz - sala1.d / 2 + 2.6], [sala1.cx, y1 + 1.2, sala1.cz - sala1.d / 2 - .3]), cap: 'Interior: sala com cozinha integrada, cortinas e plantas' },
    { d: 5, st: { view: 'planta', floor: 0, plan: true }, cam: move([0, 38, .08], [0, 0, 0], [0, 34, 3], [0, 0, 0]), cap: 'Térreo: loja com carros e hall do condomínio' },
    { d: 7, st: { view: 'iso', floor: 4 }, cam: move([5, 15.2, 37], [0, 13.6, 0], [2.2, 14.4, 25], [0, 13.5, -5]), cap: 'Cobertura: lazer com 3 churrasqueiras, pia, 3 banheiros e telhado de zinco' },
    { d: 7, st: { view: 'entrada', floor: 'all', night: true }, cam: move([-7, 4.6, -36], [0, 6, -12], [-3.2, 3.6, -26.5], [0, 5.6, -12]), cap: 'À noite: arandelas e iluminação acesas' },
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
  floorSel = 'all'; applyFloors(); goView('fachada'); syncPanel(); hideHover();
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
addEventListener('keydown', (e) => { if (e.key === 'Escape') stopPresentation(); });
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
  if (presenting) { presTick(now); need = true; }
  if (cur) {
    const wasAnim = anim < 1; if (wasAnim) need = true;
    anim = Math.min(1, anim + dt * 3.2);
    const e = 1 - Math.pow(1 - anim, 3);
    cur.mesh.material.opacity = .38 * e;      // estabiliza (sem pulsar), para a cena parar e receber o quadro final
    if (dimObj) {
      for (const it of dimObj.userData.items) it.m.scale[it.axis] = Math.max(.001, e);
      dimObj.userData.pts.forEach((pt, i) => {
        v3.copy(pt.p).project(camera);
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
  const still = idle && !presenting && !tween && !lotBusy && !walk.active && !(cur && anim < 1);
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
goView('fachada', true); helpEl.classList.remove('gone');
// atalhos por URL: ?view=fachada|entrada|iso|planta|terreno|walk  &floor=all|0..4  &night=1  &cut=0
{
  const qs = new URLSearchParams(location.search);
  if (qs.get('cut') === '0') { cutEl.checked = false; }
  if (qs.has('floor')) { const f = qs.get('floor'); floorSel = f === 'all' ? 'all' : +f; applyFloors(); refreshUI(); }
  if (qs.get('night') === '1') setNight(true);
  if (qs.has('view')) goView(qs.get('view'), true);
  if (qs.has('cam')) {                      // ?cam=x,y,z,alvoX,alvoY,alvoZ : enquadramento exato (testes/apresentações)
    const v = qs.get('cam').split(',').map(Number);
    tween = null; camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); controls.update(); wake();
  }
}
// os atalhos valem só na carga: limpa a URL para que atualizar a página sempre comece na fachada
if (location.search) history.replaceState(null, '', location.pathname + location.hash);
requestAnimationFrame(loop);
window.__app = { camera, controls, scene, goView, rooms, renderer, INFO, get pr() { return pr; } };
