import * as THREE from 'three';

/* ============ TEXTURAS REAIS (Poly Haven, CC0) — UVs da geometria estão em METROS ============
   desktop: 1024 px · celular (toque): 512 px. Cada material usa cor + relevo + rugosidade + oclusão (mapa ARM). */
const BASE = import.meta.env.BASE_URL;
export const COARSE = matchMedia('(pointer:coarse)').matches;
const DIR = COARSE ? 'lo' : 'hi';
const loader = new THREE.TextureLoader();
const cache = new Map();
function tex(name, ts, srgb) {
  const k = `${name}|${ts}`;
  if (cache.has(k)) return cache.get(k);
  const t = loader.load(`${BASE}tex/${DIR}/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / ts, 1 / ts);
  t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(k, t);
  return t;
}
/** material PBR completo: ts = tamanho (m) que uma repetição da textura cobre */
function pbr(name, ts, o = {}) {
  const arm = tex(`${name}_arm`, ts, false);       // R = oclusão · G = rugosidade · B = metal
  const Mat = o.clear != null ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  return new Mat({
    ...(o.clear != null ? { clearcoat: o.clear, clearcoatRoughness: o.clearRough ?? .05 } : {}),
    map: o.flat ? null : tex(`${name}_diff`, ts, true),
    normalMap: tex(`${name}_nor_gl`, ts, false),
    normalScale: new THREE.Vector2(o.ns ?? 1, o.ns ?? 1),
    aoMap: arm, aoMapIntensity: o.ao ?? 1,
    roughnessMap: arm, roughness: o.rough ?? 1,
    metalnessMap: o.metal ? arm : null, metalness: o.metal ?? 0,
    color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1,
  });
}
/** tecido: cor lisa + trama em relevo */
const fabric = (color, ts = .35, ns = 1.2) => pbr('fabric_pattern_07', ts, { flat: true, color, ns, rough: 1, ao: .6 });
const std = (color, rough = .8, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

/** halo de luz: elipse vertical (arandela) ou círculo (poste/spot) */
function glowTexture(tall) {
  const c = document.createElement('canvas'); c.width = 128; c.height = tall ? 256 : 128;
  const g = c.getContext('2d'); g.translate(64, c.height / 2); if (tall) g.scale(1, 2);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.5)'); gr.addColorStop(.65, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(-64, -128, 128, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** textura de folhagem com recorte (alpha): dezenas de folhas pontiagudas com nervura e variação de verde */
function leafTexture(hue, sat, light, seed) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  let a = seed; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < (pass ? 70 : 90); i++) {
    const x = rnd() * 512, y = rnd() * 512, L = 46 + rnd() * 44, Wd = 15 + rnd() * 13, ang = rnd() * Math.PI * 2;
    const h = hue + (rnd() - .5) * 22, l = light + (rnd() - .5) * 16 + (pass ? 7 : -3);
    for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) {
      if (ox && (x + ox < -60 || x + ox > 572)) continue; if (oy && (y + oy < -60 || y + oy > 572)) continue;
      g.save(); g.translate(x + ox, y + oy); g.rotate(ang);
      const gr = g.createLinearGradient(-Wd, 0, Wd, 0);
      gr.addColorStop(0, `hsl(${h},${sat}%,${l - 6}%)`); gr.addColorStop(.5, `hsl(${h},${sat}%,${l + 5}%)`); gr.addColorStop(1, `hsl(${h},${sat}%,${l - 3}%)`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -L / 2);
      g.bezierCurveTo(Wd, -L / 4, Wd * 1.05, L / 4, 0, L / 2); g.bezierCurveTo(-Wd * 1.05, L / 4, -Wd, -L / 4, 0, -L / 2); g.fill();
      g.strokeStyle = `hsla(${h + 8},${sat - 10}%,${l + 16}%,.55)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -L / 2 + 3); g.lineTo(0, L / 2 - 2); g.stroke();
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
const leafMat = (tx, tint) => { const m = new THREE.MeshStandardMaterial({ map: tx, alphaTest: .42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: .72, metalness: 0, color: tint, envMapIntensity: .8 }); m.userData.noAO = true; return m; };

/** granito polido procedural (grãos de feldspato/mica): preto absoluto ou branco com pintas cinza */
function graniteTexture(base, specks, seed, density, big) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  let a = seed; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < density; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = (big ? .6 : .35) + rnd() * (big ? 2.2 : 1.1);
    g.fillStyle = specks[Math.floor(rnd() * specks.length)];
    for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) {
      if ((ox && Math.abs(x + ox - 256) > 300) || (oy && Math.abs(y + oy - 256) > 300)) continue;
      g.beginPath(); g.ellipse(x + ox, y + oy, r, r * (.6 + rnd() * .7), rnd() * 3.14, 0, 6.29); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const granite = (tx, ts, color, rough = .1) => { const t = tx.clone(); t.needsUpdate = true; t.repeat.set(1 / ts, 1 / ts); return new THREE.MeshPhysicalMaterial({ map: t, color, roughness: rough, metalness: .05, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.5 }); };
const TX_BLACK = graniteTexture('#08090b', ['#1b1d22', '#2c2f36', '#050506', '#3a3d46'], 777, 5200, false);
const TX_WHITE = graniteTexture('#ebe9e3', ['#b9b6ae', '#8c8a85', '#d7d3c9', '#3d3b3a', '#a7a39a'], 4242, 5600, true);

export const M = {
  /* acabamentos pedidos: granito preto absoluto, granito branco, tijolo à vista, porcelanato polido */
  graniteBlack: granite(TX_BLACK, 1.2, '#ffffff', .07),
  graniteWhite: granite(TX_WHITE, 1.2, '#ffffff', .12),
  brickExp: pbr('red_brick_03', 1.4, { color: '#ffffff', ns: 1.3, rough: 1, ao: 1 }),
  porcelain: pbr('marble_01', 1.6, { color: '#f2eee8', rough: .22, env: 1.9, clear: .85, clearRough: .03 }),
  porcelainCorr: pbr('marble_01', 1.6, { color: '#e4ddd2', rough: .22, env: 1.9, clear: .85, clearRough: .03 }),
  doorWood: pbr('dark_wood', 1.0, { color: '#c9a37c', rough: .8 }),
  doorMain: pbr('dark_wood', 1.0, { color: '#8a6a52', rough: .7 }),

  cotton: pbr('painted_plaster_wall', 2.4, { flat: true, color: '#efe6d3', ns: .7, rough: 1, ao: .9 }),   // gesso cor algodão egípcio (sacadas)
  grayLight: pbr('painted_plaster_wall', 1.6, { color: '#c4c7ca', ns: 1.5, rough: 1, ao: 1 }),   // textura cinza claro (corredores e laterais)
  ceilWhite: new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: .92, metalness: 0 }),   // forro de gesso (drywall) branco
  led: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6e6', emissiveIntensity: 2.2, roughness: .4 }),
  wall: pbr('painted_plaster_wall', 2.4, { flat: true, color: '#f7f2e9', ns: .9, rough: 1, ao: .9 }),
  wallIn: pbr('painted_plaster_wall', 2.4, { flat: true, color: '#e8cfa4', ns: .8, rough: 1, ao: .9 }),
  concrete: pbr('concrete_floor_02', 2.5, { color: '#d0ccc4', ao: 1 }),
  slab: pbr('concrete_floor_02', 2.5, { color: '#ddd8cd', ao: 1 }),
  wood: pbr('laminate_floor_02', 1.6, { color: '#ffffff', rough: .9, env: 1.1 }),
  woodStrip: pbr('brown_planks_03', 1.3, { color: '#e0cdb6', ns: 1.3, rough: 1 }),
  furnWood: pbr('dark_wood', 1.0, { color: '#ffffff', rough: .9 }),
  tileStore: pbr('large_floor_tiles_02', 1.8, { color: '#ffffff', rough: .65, env: 1.4 }),
  tileCorr: pbr('large_floor_tiles_02', 1.2, { color: '#e8d6bb', rough: .8 }),
  tileBath: pbr('floor_tiles_06', 1.0, { color: '#e8bba5', rough: .75, env: 1.2 }),
  zinc: pbr('corrugated_iron', 1.6, { color: '#2a2c30', metal: 1, ns: 1.8, rough: .9, env: 1.6 }),
  asphalt: pbr('asphalt_02', 3.2, { color: '#9a9a9f' }),
  sidewalk: pbr('concrete_pavers', 2.0, { color: '#dcd6ca' }),
  grass: pbr('aerial_grass_rock', 18.0, { color: '#94a77c', ns: 1.0 }),

  dark: std('#262a31', .5, .3, { envMapIntensity: 1.2 }),
  glass: (() => { const m = new THREE.MeshStandardMaterial({ color: '#a9cde0', roughness: .03, metalness: .1, transparent: true, opacity: .26, depthWrite: false, envMapIntensity: 2.6 }); m.userData.noAO = true; return m; })(),
  frame: std('#1d2026', .45, .6),
  sage: std('#718b66', .65),
  terracota: std('#c4694c', .8),
  brick: pbr('plaster_brick_01', 1.2, { color: '#d9a48a', ns: 1.2 }),
  cream: fabric('#e9dcc6'),
  sofa: fabric('#cbbca2', .5, 1.5),
  fabTerra: fabric('#c4694c', .4),
  fabSage: fabric('#718b66', .4),
  fabWhite: fabric('#f1ede4', .4),
  curtain: fabric('#f8f4ec', .5, .9),
  white: std('#f4f1ea', .45, .05, { envMapIntensity: 1.2 }),
  grey: std('#8c9097', .45, .35),
  black: std('#16181c', .45),
  steel: std('#b8bcc4', .28, .9, { envMapIntensity: 1.6 }),
  leaf: std('#4f8a4b', .85),
  leaf2: std('#3d7440', .85),
  pot: std('#2a2c30', .55),
  trunk: std('#5b4331', .95),
  bark: pbr('bark_brown_02', .9, { color: '#cfc4b6', ns: 1.5, ao: 1 }),
  leafCard: leafMat(leafTexture(104, 48, 32, 11), '#ffffff'),
  leafCardDark: leafMat(leafTexture(112, 44, 24, 29), '#e6f0e0'),
  soil: std('#3b2f25', 1),
  carGlass: std('#18222b', .05, .9, { envMapIntensity: 2.0 }),
  tire: std('#101113', .9),
  lamp: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf8a', emissiveIntensity: .25, roughness: .5 }),
  // luminárias externas: apagadas de dia, acesas à noite
  lampWarm: new THREE.MeshStandardMaterial({ color: '#fff0d0', emissive: '#ffb866', emissiveIntensity: 0, roughness: .4 }),
  glow: new THREE.MeshBasicMaterial({ map: glowTexture(true), color: '#ffb35c', transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, visible: false }),
  glowRound: new THREE.MeshBasicMaterial({ map: glowTexture(false), color: '#ffb35c', transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, visible: false }),
  gold: std('#e8b341', .35, .6, { emissive: '#3a2a05' }),
};

/* ============ LETREIROS ============ */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const signMats = [];
export function signMaterial(kind) {
  const map = canvasTex(1024, kind === 'loja' ? 140 : 100, (g, w, h) => {
    g.textBaseline = 'middle';
    if (kind === 'loja') {            // SUPREMO VEÍCULOS
      g.fillStyle = '#1b1e24'; g.fillRect(0, 0, w, h);
      g.font = '800 92px "Segoe UI", Arial'; g.fillStyle = '#f4f1ea'; g.fillText('SUPREMO', 60, h / 2 + 4);
      g.font = '300 92px "Segoe UI", Arial'; g.fillStyle = '#e8b341'; g.fillText('VEÍCULOS', 560, h / 2 + 4);
    } else {                          // placa delicada: RESIDENCIAL SUPREMO (letras finas, espaçadas)
      g.fillStyle = '#0f1114'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(232,179,65,.55)'; g.lineWidth = 2; g.strokeRect(10, 10, w - 20, h - 20);
      g.font = '200 46px "Segoe UI Light", "Segoe UI", Arial'; g.fillStyle = '#f2ede2';
      const txt = 'R E S I D E N C I A L   S U P R E M O'; g.textAlign = 'center'; g.fillText(txt, w / 2, h / 2 + 2);
    }
  });
  const m = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .3, roughness: .6 });
  signMats.push(m); return m;
}

/* ============ MODOS ============ */
const planMats = [M.cotton, M.grayLight, M.wall, M.wallIn, M.dark, M.woodStrip, M.concrete, M.slab, M.brick, M.graniteBlack, M.graniteWhite, M.brickExp];
for (const m of planMats) m.side = THREE.FrontSide;
M.zinc.side = THREE.DoubleSide;
/** materiais de parede/laje: no corte em planta ganham preenchimento sólido (poché) por stencil */
export const CAP_MATS = new Set(planMats);
export function setNightMaterials(night) {
  M.lamp.emissiveIntensity = night ? 3.2 : .25;
  M.led.emissiveIntensity = night ? 6 : 2.2;
  M.lampWarm.emissiveIntensity = night ? 7 : 0;
  M.curtain.emissiveIntensity = night ? .5 : 0;
  M.glow.visible = M.glowRound.visible = night;
  signMats.forEach(m => { m.emissiveIntensity = night ? 1.6 : .3; });
  M.glass.opacity = night ? .4 : .26;
  M.glass.emissive = new THREE.Color(night ? '#ffb45e' : '#000000');
  M.glass.emissiveIntensity = night ? .22 : 0;
  M.glass.needsUpdate = true;
}

/* ============ ESTILO TÉCNICO (CAD / ABNT): cores chapadas, sem textura, como "cores consistentes" do Revit ============ */
const FLAT = {
  graniteBlack: '#2b2d31', cotton: '#efe6d3', graniteWhite: '#f3f3f1', grayLight: '#d0d3d6', brickExp: '#b8664d', wall: '#f5f5f3', wallIn: '#efefed',
  slab: '#dcdee0', concrete: '#d3d5d8', porcelain: '#ececea', porcelainCorr: '#e3e4e6', zinc: '#3b3e43',
  grass: '#e9ebed', sidewalk: '#d8dadd', asphalt: '#c3c6ca',
};
const _orig = new Map();
let _techOn = false;
export const isTech = () => _techOn;
export function setTechMaterials(on) {
  _techOn = on;
  for (const [name, m] of Object.entries(M)) {
    if (!m || !m.isMeshStandardMaterial || m.transparent || m.alphaTest > 0 || !(m.map || FLAT[name])) continue;
    if (!_orig.has(m)) _orig.set(m, { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, aoMap: m.aoMap, metalnessMap: m.metalnessMap, color: m.color.clone(), roughness: m.roughness, metalness: m.metalness });
    const o = _orig.get(m);
    if (on) {
      m.map = m.normalMap = m.roughnessMap = m.aoMap = m.metalnessMap = null; m.color.set(FLAT[name] || '#dadcde'); m.roughness = .92; m.metalness = 0;
      m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
    } else {
      Object.assign(m, { map: o.map, normalMap: o.normalMap, roughnessMap: o.roughnessMap, aoMap: o.aoMap, metalnessMap: o.metalnessMap, roughness: o.roughness, metalness: o.metalness }); m.color.copy(o.color);
      m.polygonOffset = false;
    }
    m.needsUpdate = true;
  }
}
export const EDGE_MATS = ['grayLight', 'wall', 'wallIn', 'graniteBlack', 'graniteWhite', 'brickExp', 'slab', 'concrete'].map((n) => M[n]).filter(Boolean);
