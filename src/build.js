import * as THREE from 'three';
import { M, signMaterial, CAP_MATS } from './mats.js';
import { box, cyl, sph, beam, floorPlane, floorPoly, prism, slabPoly, wall, mergeStatic } from './geo.js';
import * as F from './furniture.js';

export { setNightMaterials } from './mats.js';

/* ================================================================
   PROJETO: terreno trapezoidal, 25 m de comprimento.
   z = -12,5  →  lado de 11 m  (FRENTE do terreno · entrada do condomínio)
   z = +12,5  →  lado de 13 m  (rua da LOJA · fachada VM Veículos)
   ================================================================ */
export const HZ = 12.5, D = 25, HX = 6.5, W = 12;
export const L = [0, 3, 6, 9, 12];          // cotas de piso (pé-direito 3,00 m com laje de 15 cm)
export const SLAB = .15, HW = 2.85;         // laje / altura livre de parede
export const hw = (z) => 5.5 + (z + HZ) / D;   // meia-largura do lote em z
export const LOT = { pts: [[-5.5, -HZ], [5.5, -HZ], [6.5, HZ], [-6.5, HZ]], area: 300 };

const T_END = .25, T_COR = .15, T_ROW = .2, T_IN = .12;
const AREA = 35, BW = 1.9, BL = 1.85, STAIR_LEN = 3.3;

const rooms = [];
export const getRooms = () => rooms;

/* ---------- luminárias: apagadas de dia, acesas à noite (materiais emissivos + halo + luzes pontuais) ---------- */
/* ---------- carros: vagas registradas aqui; o modelo (Ferrari 458, GLB) é carregado depois e clonado nas vagas ---------- */
export const carSpots = [];
export function placeCars(template, makeCar, max) {
  carSpots.slice(0, max).forEach((s) => { const car = makeCar(template, s.color); car.position.set(s.x, s.y, s.z); car.rotation.y = s.yaw; s.parent.add(car); });
}
const nightLights = [];
const capMeshes = [];
/** liga/desliga o preenchimento do corte e o posiciona na altura do plano de corte */
export function setPlanMode(on, y = 0) {
  for (const o of capMeshes) { o.visible = on; if (o.geometry.type === 'PlaneGeometry') o.position.y = y - .002; }
}
export const getNightLights = () => nightLights;
function glowQuad(g, x, y, z, w, h, rotY = 0, rotX = 0, mat = M.glow) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.set(rotX, rotY, 0); g.add(m); return m;
}
/** arandela de parede: luz para cima e para baixo, como na faixa de madeira da prancha */
function sconce(g, x, y, zOut, dir) {
  const z = zOut + dir * .08, ry = dir < 0 ? Math.PI : 0;
  box(g, x, y, z, .15, .24, .14, M.dark);
  box(g, x, y + .125, z, .11, .02, .11, M.lampWarm, false);
  box(g, x, y - .125, z, .11, .02, .11, M.lampWarm, false);
  glowQuad(g, x, y + .62, zOut + dir * .03, .8, 1.3, ry);
  glowQuad(g, x, y - .62, zOut + dir * .03, .8, 1.3, ry);
}
function nightLight(parent, x, y, z, intensity, range) {
  const l = new THREE.PointLight('#ffb870', 0, range, 2); l.position.set(x, y, z); l.userData.I = intensity; parent.push(l);
}
export const getInfo = () => info;
let info = {};
const f2 = (n) => n.toFixed(2).replace('.', ',');

/* ---------- solver: largura livre ≥ 4 m e comprimento tal que a ÁREA ÚTIL seja exatamente 35 m² ---------- */
function areasOf(w, l) {
  const sw = .72 * l;
  const bed = w * (l - sw - .06), bath = (BW - .06) * (BL - .12), liv = w * (sw - .06) - (BW + .06) * BL;
  return { sw, bed, bath, liv, tot: bed + bath + liv };
}
function solveL(w) { let l = AREA / w * 1.05; for (let i = 0; i < 14; i++) l += (AREA - areasOf(w, l).tot) / w; return l; }
function rowsFor(c, off) {
  const x0 = c / 2 + T_COR; let z = -HZ + T_END + off; const rows = [];
  for (let k = 0; k < 3; k++) { const w = hw(z) - .25 - x0; const l = solveL(w); rows.push({ k, z0: z, z1: z + l, w, l, ...areasOf(w, l) }); z += l + T_ROW; }
  return { x0, rows, end: rows[2].z1 + T_END + off };
}
function computeLayout() {
  for (let c = 2.2; c >= 1.79; c -= .05) {
    const r = rowsFor(c, 0); if (r.end > HZ) continue;
    const off = (HZ - r.end) / 2, r2 = rowsFor(c, off);
    if (r2.end <= HZ + 1e-6) return { c, off, ...r2 };
    return { c, off: 0, ...r };
  }
  throw new Error('não coube');
}

/* ================================================================ */
export function buildBuilding() {
  const root = new THREE.Group();
  const floors = [0, 1, 2, 3].map(() => { const g = new THREE.Group(); root.add(g); return g; });
  const roofG = new THREE.Group(); root.add(roofG);
  const env = new THREE.Group(); root.add(env);

  const lay = computeLayout();
  const { c, x0, rows } = lay;
  const tEM = rows[0].z0 + HZ, tEP = HZ - rows[2].z1;           // espessuras reais das paredes de topo
  const footprint = LOT.pts;
  const zs0 = rows[0].z0, zs1 = zs0 + STAIR_LEN;
  const holes = [{ x0: .05, x1: c / 2 - .02, z0: zs0, z1: zs1 - .3 }];
  info = { c, rows: rows.map(r => ({ w: r.w, l: r.l, tot: r.tot, bed: r.bed, bath: r.bath, liv: r.liv })), tEM, tEP };

  /* ---- lajes ---- */
  slabPoly(floors[0], footprint, 0, SLAB, M.concrete);
  for (let i = 1; i <= 3; i++) slabPoly(floors[i], footprint, L[i], SLAB, M.slab, holes);
  slabPoly(roofG, footprint, L[4], SLAB, M.slab, holes);

  const addRoom = (o) => rooms.push(o);
  const rectRoom = (name, floor, xa, xb, za, zb, y, aptName, kind, extra = {}) => addRoom({
    name, floor, cx: (xa + xb) / 2, cz: (za + zb) / 2, w: Math.abs(xb - xa), d: Math.abs(zb - za), y, aptName, kind, ...extra,
  });

  /* ---- escada em U (decorativa) ---- */
  function stairs(g, y0) {
    const n = 8, rise = 1.5 / n, tread = .28, wFl = .85, xL = -.475, xR = .475, front = zs1 - .12;
    for (let k = 0; k < n; k++) box(g, xL, y0 + (k + 1) * rise / 2, front - k * tread - tread / 2, wFl, (k + 1) * rise, tread, M.concrete);
    const landZ1 = front - n * tread;
    box(g, 0, y0 + 1.5 - .1, (zs0 + landZ1) / 2, c - .2, .2, landZ1 - zs0, M.concrete);
    for (let k = 0; k < n; k++) box(g, xR, y0 + 1.5 + (k + 1) * rise - .1, landZ1 + k * tread + tread / 2, wFl, .2, tread, M.concrete);
    box(g, 0, y0 + 1.0, (zs0 + zs1) / 2 - .2, .05, 2.0, STAIR_LEN - .7, M.frame, false);
  }

  /* ---- sacada ---- */
  function balcony(g, y0, zOuter, dir, xa, xb, name, aptLabel) {
    const bd = 1.3, w = xb - xa, cx = (xa + xb) / 2, cz = zOuter + dir * bd / 2;
    box(g, cx, y0 - SLAB / 2, cz, w, SLAB, bd, M.dark);
    for (const k of [-.27, .27]) {                                   // spots embutidos na face inferior
      box(g, cx + k * w, y0 - SLAB - .006, cz, .16, .012, .16, M.lampWarm, false);
      glowQuad(g, cx + k * w, y0 - SLAB - .02, cz, .9, .9, 0, Math.PI / 2, M.glowRound);
    }
    box(g, cx, y0 - .17, zOuter + dir * (bd - .04), w, .34, .08, M.dark);
    floorPlane(g, cx, cz, w - .1, bd - .1, y0 + .02, M.tileCorr);
    box(g, cx, y0 + .55, zOuter + dir * (bd - .06), w, 1.05, .03, M.glass, false);
    box(g, cx, y0 + 1.08, zOuter + dir * (bd - .06), w, .05, .06, M.frame, false);
    for (const sx of [-1, 1]) {
      box(g, cx + sx * (w / 2 - .02), y0 + .55, cz, .03, 1.05, bd - .1, M.glass, false);
      box(g, cx + sx * (w / 2 - .02), y0 + 1.08, cz, .06, .05, bd - .1, M.frame, false);
      const p = F.plant(1.1); p.position.set(cx + sx * (w / 2 - .32), y0, zOuter + dir * (bd - .3)); g.add(p);
    }
    rectRoom(name, null, cx - (w - .1) / 2, cx + (w - .1) / 2, zOuter, zOuter + dir * (bd - .1), y0 + .07, aptLabel, 'varanda');
    return rooms[rooms.length - 1];
  }

  /* ================= PAVIMENTOS RESIDENCIAIS ================= */
  for (let f = 1; f <= 3; f++) {
    const g = floors[f], y0 = L[f], tag = `${f}º andar`;
    // corredor central
    const cz0 = zs1, cz1 = rows[2].z1;
    floorPlane(g, 0, (cz0 + cz1) / 2, c, cz1 - cz0, y0 + .02, M.tileCorr);
    floorPlane(g, 0, (zs0 + zs1) / 2, c, STAIR_LEN, y0 + .018, M.tileCorr);
    rectRoom('Corredor', f, -c / 2, c / 2, cz0, cz1, y0 + .06, tag, 'circulacao');
    rectRoom('Escada em U', f, -c / 2, c / 2, zs0, zs1, y0 + .07, tag, 'circulacao');
    stairs(g, y0);
    for (const z of [zs1 + 2, (zs1 + cz1) / 2, cz1 - 2]) box(g, 0, y0 + HW - .03, z, .5, .04, .5, M.lamp, false);

    // paredes de topo (fachadas) com portas das sacadas e janela do corredor
    const endWall = (zc, t, hwEnd, rowIdx, mats) => {
      const rw = rows[rowIdx], aL = -(x0 + rw.w - .35), aR = x0 + .35;     // vãos das sacadas (x)
      const sOf = (x) => x + hwEnd;
      const cw = c / 2 + T_COR;
      wall(g, [-hwEnd, zc], [-cw, zc], { t, y0, h: HW, mat: M.wall, open: [{ s0: sOf(aL), s1: sOf(-aR), y0: 0, y1: 2.35, type: 'glass', curtain: [0, zc < 0 ? 1 : -1] }] });
      wall(g, [cw, zc], [hwEnd, zc], { t, y0, h: HW, mat: M.wall, open: [{ s0: aR + 0 - cw + 0, s1: (x0 + rw.w - .35) - cw, y0: 0, y1: 2.35, type: 'glass', curtain: [0, zc < 0 ? 1 : -1] }] });
      wall(g, [-cw, zc], [cw, zc], { t, y0, h: HW, mat: M.woodStrip, open: [{ s0: cw - .6, s1: cw + .6, y0: .9, y1: 2.1, type: 'window' }] });
    };
    endWall(-HZ + tEM / 2, tEM, hw(-HZ + tEM), 0);
    endWall(HZ - tEP / 2, tEP, hw(HZ - tEP), 2);
    for (const sx of [-.88, .88]) { sconce(g, sx, y0 + 1.55, -HZ, -1); sconce(g, sx, y0 + 1.55, HZ, 1); }
    for (const sx of [-1, 1]) {
      const bl = balcony(g, y0, -HZ, -1, sx * x0 + (sx > 0 ? .35 : -rows[0].w + .35), sx * x0 + (sx > 0 ? rows[0].w - .35 : -.35), 'Varanda', `Apto ${sx < 0 ? '01' : '02'} · ${tag}`);
      bl.floor = f;
      const br = balcony(g, y0, HZ, +1, sx * x0 + (sx > 0 ? .35 : -rows[2].w + .35), sx * x0 + (sx > 0 ? rows[2].w - .35 : -.35), 'Varanda', `Apto ${sx < 0 ? '05' : '06'} · ${tag}`);
      br.floor = f;
    }

    // paredes laterais externas (SEM janelas) e divisórias entre fileiras
    for (const sx of [-1, 1]) {
      rows.forEach((rw, k) => {
        const xi = x0 + rw.w, za = rw.z0 - (k === 0 ? 0 : .1), zb = rw.z1 + (k === 2 ? 0 : .1);
        prism(g, [[sx * xi, za], [sx * xi, zb], [sx * hw(zb), zb], [sx * hw(za), za]], y0, HW - .002 * (k + 1), M.wall);
        if (k < 2) {
          const zp = rw.z1 + T_ROW / 2;
          prism(g, [[sx * (c / 2 + T_COR / 2), zp - .1], [sx * hw(zp - .1), zp - .1], [sx * hw(zp + .1), zp + .1], [sx * (c / 2 + T_COR / 2), zp + .1]], y0, HW - .001 * (k + 1), M.wall);
        }
      });
    }

    // apartamentos
    rows.forEach((rw) => { for (const sx of [-1, 1]) buildApt(g, f, rw, sx, y0, tag); });
  }

  /* ---- apartamento ---- */
  function buildApt(g, f, rw, sx, y0, tag) {
    const k = rw.k, fromMinus = k < 2, { w, l, z0, z1, sw } = rw;
    const n = k * 2 + (sx < 0 ? 1 : 2), apt = `Apto ${String(n).padStart(2, '0')}`;
    const P = (u, s) => [sx * (x0 + u), fromMinus ? z0 + s : z1 - s];
    const dz = fromMinus ? 1 : -1;
    const dirW = (du, ds) => [sx * du, dz * ds];
    const rectW = (u0, s0, u1, s1) => { const A = P(u0, s0), B = P(u1, s1); return [Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1])]; };
    const put = (obj, u, s, face = [0, 1]) => { const [x, z] = P(u, s), [fx, fz] = dirW(...face); obj.position.set(x, y0 + .005, z); obj.rotation.y = Math.atan2(fx, fz); g.add(obj); return obj; };
    const W_ = (a, b, o) => wall(g, a, b, { y0, h: HW, ...o });
    const label = `${apt} · ${tag} · ${f2(AREA)} m² úteis`;

    // parede do corredor (janelas e porta voltadas para o corredor)
    const doorS = k === 0 ? [STAIR_LEN + .1, STAIR_LEN + .9] : [.36 * l - .95, .36 * l - .15];
    const cOpen = (s0, s1, o) => (fromMinus ? { s0, s1, ...o } : { s0: l - s1, s1: l - s0, ...o });
    W_([sx * (c / 2 + T_COR / 2), z0], [sx * (c / 2 + T_COR / 2), z1], {
      t: T_COR, mat: M.wall, open: [
        cOpen(doorS[0], doorS[1], { y0: 0, y1: 2.1, type: 'door', toward: [sx, 0] }),
        cOpen(k === 0 ? 1.0 : .5, k === 0 ? 2.2 : 1.7, { y0: .9, y1: 2.15, type: 'window', curtain: [sx, 0] }),
        cOpen(l - 1.9, l - .7, { y0: .9, y1: 2.15, type: 'window', curtain: [sx, 0] }),
        cOpen(sw - 1.2, sw - .55, { y0: 1.7, y1: 2.2, type: 'window' }),
      ],
    });
    // dormitório: divisória com porta
    W_(P(0, sw), P(w, sw), { t: T_IN, mat: M.wallIn, open: [{ s0: .3, s1: 1.15, y0: 0, y1: 2.05, type: 'door', toward: dirW(0, 1) }] });
    // banheiro
    W_(P(BW, sw - BL), P(BW, sw), { t: T_IN, mat: M.wallIn });
    W_(P(0, sw - BL), P(BW, sw - BL), { t: T_IN, mat: M.wallIn, open: [{ s0: .45, s1: 1.3, y0: 0, y1: 2.05, type: 'door', toward: dirW(0, 1) }] });

    // pisos
    const bedR = rectW(0, sw + .06, w, l), bathR = rectW(0, sw - BL + .06, BW - .06, sw - .06);
    const flat = (r) => [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2, r[1] - r[0], r[3] - r[2]];
    { const [cx, cz, ww, dd] = flat(bedR); floorPlane(g, cx, cz, ww, dd, y0 + .02, M.wood); }
    { const [cx, cz, ww, dd] = flat(bathR); floorPlane(g, cx, cz, ww, dd, y0 + .02, M.tileBath); }
    const livLocal = [[0, 0], [w, 0], [w, sw - .06], [BW + .06, sw - .06], [BW + .06, sw - BL - .06], [0, sw - BL - .06]];
    floorPoly(g, livLocal.map(([u, s]) => P(u, s)), y0 + .02, M.wood);

    // ambientes (para o hover)
    const bb = (r) => ({ cx: (r[0] + r[1]) / 2, cz: (r[2] + r[3]) / 2, w: r[1] - r[0], d: r[3] - r[2] });
    const lr = rectW(0, 0, w, sw - .06);
    const livArea = w * (sw - .06) - (BW + .06) * BL;
    addRoom({ name: 'Dormitório', floor: f, ...bb(bedR), y: y0 + .06, aptName: label, kind: 'quarto' });
    addRoom({ name: 'Banheiro', floor: f, ...bb(bathR), y: y0 + .06, aptName: label, kind: 'banheiro' });
    addRoom({ name: 'Sala + Cozinha + Lavanderia', floor: f, ...bb(lr), y: y0 + .06, aptName: label, kind: 'sala', area: livArea, poly: livLocal.map(([u, s]) => P(u, s)) });

    // mobília — sala: TV na parede externa, sofá de frente, cozinha e lavanderia na mesma parede
    const a = sw - BL - .06;                                    // início da zona banheiro/cozinha
    put(F.tvUnit(1.3), w - .22, 1.6, [-1, 0]);
    put(F.sofa(1.9), 1.55, 1.6, [1, 0]);
    put(F.rug(1.7, 1.2, M.fabSage), w / 2 + .15, 1.6, [0, 1]);
    put(F.coffeeTable(), w / 2 + .1, 1.6, [0, 1]);
    const ks = Math.max(2.9, Math.min(a + .9, sw - 1.9));
    put(F.kitchen(1.6), w - .31, ks, [-1, 0]);
    put(F.fridge(), w - .33, ks + 1.15, [-1, 0]);
    put(F.washer(), w - .33, ks - 1.1, [-1, 0]);
    put(F.plant(.9), .35, .3, [0, 1]);
    if (k !== 1) put(F.plant(.95), w - .4, .3, [0, 1]);                    // junto à porta da sacada
    for (const s of [k === 0 ? 1.6 : 1.1, l - 1.3]) {                      // vasinhos nos peitoris das janelas
      const p = F.plant(.5), [px, pz] = P(.2, s); p.position.set(px, y0 + .92, pz); g.add(p);
    }
    // banheiro
    put(F.toilet(), .42, sw - .5, [0, -1]);
    put(F.basin(), 1.3, sw - .45, [0, -1]);
    put(F.shower(.8), 1.4, sw - BL + .55, [0, -1]);
    // dormitório
    const bc = (sw + .06 + l) / 2;
    put(F.bed(), w - 1.05, bc - .12, [-1, 0]);
    put(F.nightstand(), w - .3, bc + .98, [-1, 0]);
    put(F.wardrobe(1.2), .9, l - .32, [0, -1]);
    // luminárias
    for (const [u, s] of [[w / 2, 1.8], [w / 2, (sw - BL) / 2 + 1.8], [w / 2 + .5, bc]]) { const [x, z] = P(u, s); box(g, x, y0 + HW - .03, z, .45, .04, .45, M.lamp, false); }
  }

  /* ================= TÉRREO ================= */
  {
    const g = floors[0], y0 = 0, A = rows[0];
    const zA0 = A.z0, zA1 = A.z1, zp = zA1 + T_ROW / 2, zS0 = zA1 + T_ROW, zS1 = HZ - tEP;
    stairs(g, y0);
    // laterais externas (sem janelas): lado do condomínio (mesmo desenho) + lado da loja
    for (const sx of [-1, 1]) {
      const xi = x0 + A.w;
      prism(g, [[sx * xi, zA0], [sx * xi, zA1 + .1], [sx * hw(zA1 + .1), zA1 + .1], [sx * hw(zA0), zA0]], y0, HW - .002, M.wall);
      prism(g, [[sx * hw(zS0 - .1), zS0 - .1], [sx * hw(zS1), zS1], [sx * (hw(zS1) - .3), zS1], [sx * (hw(zS0 - .1) - .3), zS0 - .1]], y0, HW - .002, M.wall);
      // parede entre hall e salas laterais (com porta)
      wall(g, [sx * (c / 2 + T_COR / 2), zA0], [sx * (c / 2 + T_COR / 2), zA1], { t: T_COR, y0, h: HW, mat: M.wall, open: [{ s0: STAIR_LEN + .35, s1: STAIR_LEN + 1.2, y0: 0, y1: 2.1, type: 'door', toward: [sx, 0] }] });
      floorPlane(g, sx * (x0 + A.w / 2), (zA0 + zA1) / 2, A.w, zA1 - zA0, y0 + .02, M.tileCorr);
      rectRoom(sx < 0 ? 'Depósito / Bicicletário' : 'Medidores e Lixo', 0, sx * x0, sx * (x0 + A.w), zA0, zA1, .06, 'Térreo · condomínio', 'servico');
    }
    // divisória loja × condomínio
    prism(g, [[-hw(zp - .1), zp - .1], [hw(zp - .1), zp - .1], [hw(zp + .1), zp + .1], [-hw(zp + .1), zp + .1]], y0, HW - .002, M.wallIn);
    // hall do condomínio
    floorPlane(g, 0, (zA0 + zA1) / 2, c, zA1 - zA0, y0 + .02, M.tileCorr);
    rectRoom('Hall + Escada do Condomínio', 0, -c / 2, c / 2, zA0, zA1, .07, 'Térreo · condomínio', 'circulacao');
    const mb = F.mailboxes(); mb.position.set(0, 0, zA0 + .3); g.add(mb);
    for (const z of [zA0 + 1, zs1 + 1.5]) box(g, 0, y0 + HW - .03, z, .5, .04, .5, M.lamp, false);

    // fachada do condomínio (lado de 11 m)
    {
      const zc = -HZ + tEM / 2, he = hw(-HZ + tEM), cw = 2.6;
      wall(g, [-he, zc], [-cw, zc], { t: tEM, y0, h: HW, mat: M.dark });
      wall(g, [cw, zc], [he, zc], { t: tEM, y0, h: HW, mat: M.dark });
      wall(g, [-cw, zc], [cw, zc], { t: tEM, y0, h: HW, mat: M.woodStrip, open: [{ s0: cw - .85, s1: cw + .85, y0: 0, y1: 2.2, type: 'glass' }] });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .5), signMaterial('condo')); sg.position.set(0, 2.52, -HZ - .015); sg.rotation.y = Math.PI; g.add(sg);
      box(g, 0, 2.82, -HZ - .02, 3.4, .03, .06, M.lampWarm, false);
      for (const sx of [-1.5, 1.5]) sconce(g, sx, 1.7, -HZ, -1);
    }
    // loja (lado de 13 m)
    {
      const zc = HZ - tEP / 2, he = hw(HZ - tEP);
      wall(g, [-he, zc], [he, zc], {
        t: tEP, y0, h: HW, mat: M.dark, open: [
          { s0: .55, s1: 5.5, y0: 0, y1: 2.1, type: 'glass' },
          { s0: 5.6, s1: 6.9, y0: 0, y1: 2.1, type: 'door', toward: [0, -1] },
          { s0: 7.0, s1: 12.45, y0: 0, y1: 2.1, type: 'glass' },
        ],
      });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(6.2, .6), signMaterial('loja')); sg.position.set(0, 2.47, HZ + .015); g.add(sg);
      box(g, 0, 2.79, HZ + .02, 6.2, .03, .06, M.lampWarm, false);
      for (const sx of [-6.22, 6.22]) sconce(g, sx, 1.6, HZ, 1);
    }
    // piso e ambiente da loja
    const storePoly = [[-(hw(zS0) - .3), zS0], [hw(zS0) - .3, zS0], [hw(zS1) - .3, zS1], [-(hw(zS1) - .3), zS1]];
    floorPoly(g, storePoly, y0 + .02, M.tileStore);
    const sArea = (hw(zS0) + hw(zS1) - .6) * (zS1 - zS0);
    addRoom({ name: 'Loja de Veículos', floor: 0, cx: 0, cz: (zS0 + zS1) / 2, w: hw((zS0 + zS1) / 2) * 2 - .6, d: zS1 - zS0, y: .06, aptName: 'Térreo · comercial', kind: 'comercial', area: sArea, poly: storePoly });
    const colors = ['#8b0f12', '#f2f2f0', '#10151c', '#c9ccd2', '#1f3f8f', '#e6b800'];
    let ci = 0;
    for (const [z, yaw] of [[zS1 - 3.0, 0], [zS1 - 9.0, .22]]) for (const x of [-3.7, 0, 3.7]) {
      carSpots.push({ parent: g, x: x + (yaw ? .35 : 0), y: .02, z, yaw: yaw + (ci % 2 ? .08 : -.08), color: colors[ci++ % 6] });
    }
    // WC da loja + recepção
    const wcx1 = -(hw(zS0) - .3), wcx2 = wcx1 + 2.0, wcz1 = zS0 + 2.3;
    wall(g, [wcx1, wcz1], [wcx2, wcz1], { t: T_IN, y0, h: HW, mat: M.wallIn, open: [{ s0: .35, s1: 1.2, y0: 0, y1: 2.05, type: 'door', toward: [0, -1] }] });
    wall(g, [wcx2, zS0 + .1], [wcx2, wcz1], { t: T_IN, y0, h: HW, mat: M.wallIn });
    { const t = F.toilet(); t.position.set(wcx1 + .5, y0, zS0 + .45); g.add(t); const b = F.basin(); b.position.set(wcx1 + 1.4, y0, zS0 + .4); g.add(b); }
    rectRoom('WC', 0, wcx1, wcx2 - .06, zS0 + .1, wcz1 - .06, .09, 'Térreo · comercial', 'wc');
    { const d = F.counter(2.2); d.position.set(2.6, 0, zS0 + 1.0); d.rotation.y = Math.PI; g.add(d); }
    for (const [x, z] of [[-5.3, zS1 - .6], [5.3, zS1 - .6], [-5.3, zS0 + 3.6]]) { const p = F.plant(1.4); p.position.set(x, 0, z); g.add(p); }
    for (const [x, z] of [[-3.7, zS1 - 6], [0, zS1 - 6], [3.7, zS1 - 6], [-3.7, zS0 + 1.5], [0, zS0 + 6]]) box(g, x, y0 + HW - .03, z, .6, .04, .6, M.lamp, false);
  }

  /* ================= COBERTURA: ÁREA DE LAZER ================= */
  {
    const g = roofG, yD = L[4], pr = .18;
    // parapeito
    for (const sx of [-1, 1]) prism(g, [[sx * hw(-HZ), -HZ], [sx * hw(HZ), HZ], [sx * (hw(HZ) - pr), HZ], [sx * (hw(-HZ) - pr), -HZ]], yD, .95, M.wall);
    wall(g, [-hw(-HZ), -HZ + pr / 2], [hw(-HZ), -HZ + pr / 2], { t: pr, y0: yD, h: .95, mat: M.wall });
    wall(g, [-hw(HZ), HZ - pr / 2], [hw(HZ), HZ - pr / 2], { t: pr, y0: yD, h: .95, mat: M.wall });
    // piso da cobertura
    const inner = [[-(hw(-HZ) - pr), -HZ + pr], [hw(-HZ) - pr, -HZ + pr], [hw(HZ) - pr, HZ - pr], [-(hw(HZ) - pr), HZ - pr]];
    floorPoly(g, inner, yD + .02, M.tileStore);
    // guarda-corpo da escada
    for (const [xa, za, xb, zb] of [[.05, zs0, c / 2, zs0], [.05, zs1 - .3, c / 2, zs1 - .3], [.05, zs0, .05, zs1 - .3], [c / 2, zs0, c / 2, zs1 - .3]]) beam(g, [xa, yD + 1.0, za], [xb, yD + 1.0, zb], .05, .05, M.frame, false);
    // estrutura e telhado de zinco preto (cobre a área inteira)
    const yE = yD + 3.3, yR = yD + 4.9, ov = .4;
    const zc = [-HZ - .3, HZ + .3];
    for (let i = 0; i < 8; i++) {
      const z = -HZ + 1.0 + i * ((D - 2.0) / 7);
      for (const sx of [-1, 1]) {
        box(g, sx * (hw(z) - pr - .08), yD + (yE - yD) / 2 + .02, z, .13, yE - yD, .13, M.dark);
        beam(g, [sx * (hw(z) + ov), yE, z], [0, yR, z], .1, .14, M.dark);
      }
      box(g, 0, yR - .1, z, .13, .26, .13, M.dark);
    }
    for (const sx of [-1, 1]) beam(g, [sx * (hw(zc[0]) + ov), yE, zc[0]], [sx * (hw(zc[1]) + ov), yE, zc[1]], .12, .16, M.dark);
    beam(g, [0, yR, zc[0]], [0, yR, zc[1]], .14, .16, M.dark);
    // telhas (duas águas) — UV em metros, ondas no sentido da água
    const roofGeo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
    const slope = (sx) => {
      const base = pos.length / 3;
      const pts = [[sx * (hw(zc[0]) + ov), yE, zc[0]], [0, yR, zc[0]], [0, yR, zc[1]], [sx * (hw(zc[1]) + ov), yE, zc[1]]];
      const slen0 = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]), slen1 = Math.hypot(pts[3][0] - pts[2][0], pts[3][1] - pts[2][1]);
      pts.forEach((p, i) => { pos.push(...p); const sl = i < 2 ? slen0 : slen1; uv.push(i === 0 || i === 3 ? 0 : sl, p[2] + 20); });
      const [a, b, c2, d] = [base, base + 1, base + 2, base + 3];
      if (sx > 0) idx.push(a, b, c2, a, c2, d); else idx.push(a, c2, b, a, d, c2);
    };
    slope(-1); slope(1);
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    roofGeo.setIndex(idx); roofGeo.computeVertexNormals();
    const rm = new THREE.Mesh(roofGeo, M.zinc); rm.castShadow = true; rm.receiveShadow = true; g.add(rm);

    // churrasqueiras (3) + pia, na lateral direita
    const rx = (z) => hw(z) - pr - .4;
    const putR = (obj, z, face = [-1, 0]) => { obj.position.set(rx(z), yD + .02, z); obj.rotation.y = Math.atan2(face[0], face[1]); g.add(obj); return obj; };
    putR(F.counter(1.9, true), -8.0);
    for (const z of [-5.0, -.8, 3.4]) putR(F.bbq(), z);
    for (const z of [-3.0, 1.3, 5.6]) putR(F.counter(1.6), z);
    for (const z of [-5.0, -.8, 3.4]) { const st = F.stool(); st.position.set(rx(z) - 1.1, yD + .02, z - .45); g.add(st); const s2 = F.stool(); s2.position.set(rx(z) - 1.1, yD + .02, z + .45); g.add(s2); }
    // mesas e bancos
    for (const z of [-4.5, 0.6, 5.8]) {
      const t = F.longTable(2.8); t.position.set(-.4, yD + .02, z); t.rotation.y = Math.PI / 2; g.add(t);
      for (const sx of [-1, 1]) { const b = F.bench(2.6); b.position.set(-.4 + sx * .78, yD + .02, z); b.rotation.y = Math.PI / 2; g.add(b); }
    }
    // banheiros (3) no lado esquerdo
    {
      const zA = -10.2, zB = -5.7, xf = -(hw(-8) - pr - 1.9), xb = -(hw(-8) - pr);
      wall(g, [xf, zA], [xf, zB], { t: .1, y0: yD, h: 2.4, mat: M.wallIn, open: [0, 1, 2].map(i => ({ s0: .35 + i * 1.5, s1: 1.15 + i * 1.5, y0: 0, y1: 2.05, type: 'door', toward: [1, 0] })) });
      for (let i = 0; i <= 3; i++) { const z = zA + i * 1.5; wall(g, [xf, z], [xb + .02, z], { t: .1, y0: yD, h: 2.4, mat: M.wallIn }); }
      for (let i = 0; i < 3; i++) {
        const zc2 = zA + .75 + i * 1.5;
        const t = F.toilet(); t.position.set(xb + .4, yD + .02, zc2 + .1); t.rotation.y = Math.PI / 2; g.add(t);
        const b = F.basin(); b.position.set(xb + .35, yD + .02, zc2 - .45); b.rotation.y = Math.PI / 2; g.add(b);
        box(g, (xf + xb) / 2, yD + .025, zc2, xb - xf - .12, .01, 1.38, M.tileBath, false);
        box(g, (xf + xb) / 2, yD + 2.37, zc2, .5, .04, .5, M.lamp, false);
        rectRoom(`Banheiro ${i + 1}`, 4, xb + .06, xf - .06, zA + i * 1.5 + .06, zA + (i + 1) * 1.5 - .06, yD + .07, 'Cobertura · lazer', 'banheiro');
      }
    }
    // plantas e iluminação
    for (const [x, z] of [[-4.9, 10.5], [4.9, 10.9], [-4.7, -2.5], [-3.5, 8.0]]) { const p = F.plant(1.5); p.position.set(x, yD + .02, z); g.add(p); }
    for (let i = 0; i < 9; i++) { const z = -11 + i * 2.7; box(g, 0, yR - .45, z, .35, .05, .35, M.lamp, false); for (const sx of [-1, 1]) box(g, sx * 2.8, yE + .75, z, .3, .05, .3, M.lamp, false); }

    // ambientes (hover)
    const leisure = inner.map(([x, z]) => [x, z]);
    const lArea = (hw(-HZ) + hw(HZ) - 2 * pr) * (D - 2 * pr);
    addRoom({ name: 'Área de lazer', floor: 4, cx: 0, cz: 0, w: (hw(-HZ) + hw(HZ)) - 2 * pr, d: D - 2 * pr, y: yD + .06, aptName: 'Cobertura · telhado de zinco preto', kind: 'lazer', area: lArea, poly: leisure });
    rectRoom('Churrasqueiras (3) + pia', 4, rx(0) - 1.7, rx(0) + .5, -9.2, 4.6, yD + .09, 'Cobertura · lazer', 'churrasqueira', { cxAdj: true });
  }

  /* ================= ENTORNO ================= */
  {
    const g = env;
    const terrain = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), M.grass); terrain.rotation.x = -Math.PI / 2; terrain.position.y = -.2; terrain.receiveShadow = true;
    const uv = terrain.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1200, uv.getY(i) * 1200);
    g.add(terrain);
    for (const dir of [-1, 1]) {
      const zEdge = dir * HZ;
      floorPlane(g, 0, zEdge + dir * 1.4, 120, 2.8, -.03, M.sidewalk);                // calçada
      box(g, 0, -.1, zEdge + dir * 2.9, 120, .16, .2, M.concrete);                    // meio-fio
      floorPlane(g, 0, zEdge + dir * 8.4, 120, 10.6, -.17, M.asphalt);                // rua
      for (let i = -8; i < 9; i++) box(g, i * 5, -.165, zEdge + dir * 8.4, 2.4, .01, .14, M.white, false);
      for (const x of [-9.5, 9.5, 17]) { const t = F.tree(5); t.position.set(x, -.02, zEdge + dir * 1.5); g.add(t); }
      for (const x of [-12, 13]) {
        cyl(g, x, 3.5, zEdge + dir * 2.7, .07, 7, M.frame, 8); box(g, x, 7.05, zEdge + dir * 2.3, .12, .12, 1.0, M.frame, false); box(g, x, 6.97, zEdge + dir * 1.9, .5, .08, .25, M.lampWarm, false);
        glowQuad(g, x, .02, zEdge + dir * 1.9, 6, 6, 0, -Math.PI / 2, M.glowRound);
        nightLight(nightLights, x, 6.6, zEdge + dir * 1.9, 70, 26);
      }
      carSpots.push({ parent: g, x: -6.5, y: -.2, z: zEdge + dir * 5.6, yaw: dir > 0 ? Math.PI / 2 : -Math.PI / 2, color: dir > 0 ? '#c9ccd2' : '#1c2a44' });
    }
  }

  nightLight(nightLights, 0, 6.5, -HZ - 3.4, 45, 22); nightLight(nightLights, 0, 6.5, HZ + 3.4, 45, 22);
  [...floors, roofG, env].forEach(mergeStatic);
  // preenchimento do corte em planta (poché): para cada malha de parede/laje, duas passadas de stencil (contagem de faces) + uma tampa
  [...floors, roofG].forEach((grp) => {
    for (const m of grp.children.filter((c) => c.isMesh && CAP_MATS.has(c.material))) {
      const stencil = (side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
      const back = new THREE.Mesh(m.geometry, stencil(THREE.BackSide, THREE.IncrementWrapStencilOp));
      const front = new THREE.Mesh(m.geometry, stencil(THREE.FrontSide, THREE.DecrementWrapStencilOp));
      const capMat = new THREE.MeshBasicMaterial({ color: '#25272c', depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp });
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(16, 30), capMat); cap.rotation.x = -Math.PI / 2;
      const base = 2000 + capMeshes.length;
      back.renderOrder = base; front.renderOrder = base; cap.renderOrder = base + .5;
      [back, front, cap].forEach((o) => { o.visible = false; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; grp.add(o); });
      capMeshes.push(back, front, cap);
    }
  });
  nightLights.forEach(l => root.add(l));
  return { root, floors, roofG, env };
}
