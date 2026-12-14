import * as THREE from 'three';
import { M, signMaterial, CAP_MATS } from './mats.js';
import { ceilingPoly, box, cyl, sph, beam, floorPlane, floorPoly, prism, slabPoly, wall, mergeStatic, setWallSink } from './geo.js';
import * as F from './furniture.js';
import { computeLayout, LOCAL_LOT, WORLD_LOT, LOT_AREA, THETA, shrink, edgeZ, edgeX, C_W, T_COR, T_ROW, T_EXT, T_END, T_GUARD, BD, STAIR_LEN, DEED } from './layout.js';

export { setNightMaterials } from './mats.js';

/* ================================================================
   PROJETO: terreno da matrícula nº 67.124 (13,00 · 25,07 · 21,85 · 11,00 m · 275 m²). O prédio ocupa a PEGADA LOCAL_LOT (lote recortado por duas fachadas retas).
   O prédio vive num grupo GIRADO (THETA) para alinhar o corredor com as divisas laterais.
   Lado de 15 m (z+ local) = rua da LOJA · lado de 11 m = entrada do CONDOMÍNIO (fundos da matrícula).
   Sacadas ficam DENTRO do lote (nunca sobre a calçada).
   ================================================================ */
export const L = [0, 3, 6, 9, 12];          // cotas de piso (pé-direito 3,00 m com laje de 15 cm)
export const SLAB = .15, HW = 2.85, CEIL = 2.70;         // laje / altura livre de parede
export const LOT = { pts: WORLD_LOT, area: LOT_AREA };
export { THETA, DEED };
export const lotCenter = { front: [(WORLD_LOT[0][0] + WORLD_LOT[1][0]) / 2, (WORLD_LOT[0][1] + WORLD_LOT[1][1]) / 2], back: [(WORLD_LOT[2][0] + WORLD_LOT[3][0]) / 2, (WORLD_LOT[2][1] + WORLD_LOT[3][1]) / 2] };
/** ponto (x,z do mundo) dentro do lote? (para o modo Caminhar) */
export function lotContains(x, z, m = .4) {
  const P = shrink(WORLD_LOT, [m, m, m, m]); let s = 0;
  for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]); if (i === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; }
  return true;
}

const rooms = [];
export const getRooms = () => rooms;
let building = null;
export const getBuilding = () => building;               // grupo girado do prédio (para hover/cotas no referencial local)
const dimWalls = [[], [], [], [], []];
export const getDimWalls = () => dimWalls;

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
/** arandela de parede: luz para cima e para baixo */
function sconce(g, x, y, zOut, dir) {
  const z = zOut + dir * .08, ry = dir < 0 ? Math.PI : 0;
  box(g, x, y, z, .15, .24, .14, M.dark);
  box(g, x, y + .125, z, .11, .02, .11, M.lampWarm, false);
  box(g, x, y - .125, z, .11, .02, .11, M.lampWarm, false);
  glowQuad(g, x, y + .62, zOut + dir * .03, .8, 1.3, ry);
  glowQuad(g, x, y - .62, zOut + dir * .03, .8, 1.3, ry);
}
/** arandela numa fachada qualquer: ponto [x,z], normal externa n */
function sconceAt(g, [x, z], n, y) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = Math.atan2(n[0], n[1]); g.add(s); sconce(s, 0, y, 0, 1);
}
function nightLight(parent, x, y, z, intensity, range) {
  const l = new THREE.PointLight('#ffb870', 0, range, 2); l.position.set(x, y, z); l.userData.I = intensity; parent.push(l);
}
export const getInfo = () => info;
let info = {};
const f2 = (n) => n.toFixed(2).replace('.', ',');

/* ---------- geometria 2D auxiliar ---------- */
function clipPoly(P, nx, nz, d) {                    // mantém nx*x + nz*z <= d
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], da = nx * a[0] + nz * a[1] - d, db = nx * b[0] + nz * b[1] - d;
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const pArea = (P) => Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
const pBox = (P) => { const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }; };

/* ================================================================ */
export function buildBuilding() {
  const root = new THREE.Group();
  const B = new THREE.Group(); B.rotation.y = THETA; root.add(B); building = B;
  const floors = [0, 1, 2, 3].map(() => { const g = new THREE.Group(); B.add(g); return g; });
  const roofG = new THREE.Group(); B.add(roofG);
  const env = new THREE.Group(); root.add(env);

  const lay = computeLayout();
  const { xc, c, sides } = lay;
  const XI = { '-1': xc - (c / 2 + T_COR), '1': xc + (c / 2 + T_COR) };          // face do apto da parede do corredor
  const XW = { '-1': xc - (c / 2 + T_COR / 2), '1': xc + (c / 2 + T_COR / 2) };  // eixo da parede do corredor
  const Sw = shrink(LOCAL_LOT, [T_END, T_EXT, T_END, T_EXT]);                    // face interna das paredes externas
  const Mid = shrink(LOCAL_LOT, [T_END / 2, T_EXT / 2, T_END / 2, T_EXT / 2]);   // eixo das paredes externas
  const Gd = shrink(LOCAL_LOT, [T_GUARD / 2, T_EXT / 2, T_GUARD / 2, T_EXT / 2]);// eixo dos guarda-corpos
  const lot = LOCAL_LOT;
  const rowsL = sides['-1'], rowsR = sides['1'];
  const zs0 = edgeZ(Sw, 2, xc + c / 2), zs1 = zs0 + STAIR_LEN;                  // escada no fundo do corredor
  const zP = Math.max(rowsL[0].z1, rowsR[0].z1) + T_ROW;                         // divisória condomínio × loja (térreo)
  const holes = [{ x0: xc + .05, x1: xc + c / 2 - .02, z0: zs0, z1: zs1 - .3 }];
  const bxL = (z) => edgeX(lot, 3, z), bxR = (z) => edgeX(lot, 1, z);
  info = { c, xc, rows: { esquerda: rowsL.map(r => ({ w: r.w, l: r.l })), direita: rowsR.map(r => ({ w: r.w, l: r.l })) }, apts: [] };

  /* ---- lajes ---- */
  slabPoly(floors[0], lot, 0, SLAB, M.concrete);
  for (let i = 1; i <= 3; i++) slabPoly(floors[i], lot, L[i], SLAB, M.slab, holes);
  slabPoly(roofG, lot, L[4], SLAB, M.slab, holes);

  /** forro de gesso branco rebaixado (CEIL) + LED: spots embutidos em grade e fita de LED ao longo das bordas */
  function drywall(g, y0, poly, spots, strips = []) {
    ceilingPoly(g, poly, y0 + CEIL, M.ceilWhite);
    for (const [x, z] of spots) {                  // spots e fitas = planos voltados para BAIXO (invisíveis nas vistas de cima)
      const geo = new THREE.CircleGeometry(.075, 14); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, M.led); m.position.set(x, y0 + CEIL - .003, z); m.userData.noAO = true; g.add(m);
    }
    for (const [ax, az, bx, bz] of strips) {
      const len = Math.hypot(bx - ax, bz - az), geo = new THREE.PlaneGeometry(len, .07); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, M.led); m.position.set((ax + bx) / 2, y0 + CEIL - .003, (az + bz) / 2); m.rotation.y = Math.atan2(-(bz - az), bx - ax); m.userData.noAO = true; g.add(m);
    }
  }
  const addRoom = (o) => rooms.push(o);
  const polyRoom = (name, floor, P, y, aptName, kind, extra = {}) => addRoom({ name, floor, ...pBox(P), y, aptName, kind, area: pArea(P), poly: P, ...extra });
  const rectRoom = (name, floor, xa, xb, za, zb, y, aptName, kind, extra = {}) => addRoom({
    name, floor, cx: (xa + xb) / 2, cz: (za + zb) / 2, w: Math.abs(xb - xa), d: Math.abs(zb - za), y, aptName, kind, ...extra,
  });
  const regDim = (fl, a, b, t) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > .5) dimWalls[fl].push({ a, b, len, t }); };

  /* ---- escada em U em granito preto absoluto ---- */
  function stairs(g, y0) {
    const n = 8, rise = 1.5 / n, tread = .28, wFl = .5, xL = xc - .3, xR = xc + .3, front = zs1 - .12;
    for (let k = 0; k < n; k++) box(g, xL, y0 + (k + 1) * rise / 2, front - k * tread - tread / 2, wFl, (k + 1) * rise, tread, M.graniteBlack);
    const landZ1 = front - n * tread;
    box(g, xc, y0 + 1.5 - .1, (zs0 + landZ1) / 2, c - .12, .2, landZ1 - zs0, M.graniteBlack);
    for (let k = 0; k < n; k++) box(g, xR, y0 + 1.5 + (k + 1) * rise - .1, landZ1 + k * tread + tread / 2, wFl, .2, tread, M.graniteBlack);
    box(g, xc, y0 + 1.0, (zs0 + zs1) / 2 - .2, .05, 2.0, STAIR_LEN - .7, M.frame, false);
  }

  /* ---- sacada DENTRO do lote: piso entre a parede do apto e a divisa, guarda-corpo na divisa ---- */
  function balcony(g, y0, rw, sd, back, name, aptLabel, fl) {
    const zEnd = back ? rw.z0 : rw.z1, xa = Math.min(rw.xi, rw.xo), xb = Math.max(rw.xi, rw.xo), ei = back ? 2 : 0;
    const zg = (x) => edgeZ(lot, ei, x) + (back ? T_GUARD : -T_GUARD);
    const poly = [[xa, zEnd], [xb, zEnd], [xb, zg(xb)], [xa, zg(xa)]];
    floorPoly(g, poly, y0 + .02, M.porcelain);
    const ga = [xa, edgeZ(Gd, ei, xa)], gb = [xb, edgeZ(Gd, ei, xb)];
    wall(g, ga, gb, { t: T_GUARD + .02, y0: y0 - .34, h: .34, mat: M.graniteBlack, dim: false });       // faixa da laje
    wall(g, ga, gb, { t: .03, y0, h: 1.05, mat: M.glass, dim: false });                                  // vidro do guarda-corpo
    wall(g, ga, gb, { t: .06, y0: y0 + 1.05, h: .05, mat: M.frame, dim: false });                         // corrimão
    for (const x of [xa + .2, xb - .2]) { const z = edgeZ(Gd, ei, x) + (back ? .45 : -.45); const p = F.plant(1.0); p.position.set(x, y0, z); g.add(p); }
    const wm = F.washer(); { const x = sd < 0 ? xa + .45 : xb - .45, z = (zEnd + (back ? -1 : 1) * .5); wm.position.set(x, y0 + .02, z); wm.rotation.y = back ? 0 : Math.PI; g.add(wm); }
    const rm = { name, floor: fl, ...pBox(poly), y: y0 + .07, aptName: aptLabel, kind: 'varanda', area: pArea(poly), poly };
    addRoom(rm); regDim(fl, ga, gb, T_GUARD);
    return poly;
  }

  /* ================= PAVIMENTOS RESIDENCIAIS ================= */
  for (let f = 1; f <= 3; f++) {
    const g = floors[f], y0 = L[f], tag = `${f}º andar`;
    setWallSink(dimWalls[f]);
    // corredor + hall da escada
    const corr = [[xc - c / 2, edgeZ(Sw, 2, xc - c / 2)], [xc + c / 2, edgeZ(Sw, 2, xc + c / 2)], [xc + c / 2, edgeZ(Sw, 0, xc + c / 2)], [xc - c / 2, edgeZ(Sw, 0, xc - c / 2)]];
    floorPoly(g, corr, y0 + .02, M.porcelainCorr);
    polyRoom('Corredor', f, clipPoly(corr, 0, -1, -zs1), y0 + .06, tag, 'circulacao');
    polyRoom('Escada em U', f, clipPoly(corr, 0, 1, zs1), y0 + .07, tag, 'circulacao');
    stairs(g, y0);
    { const za = edgeZ(Sw, 2, xc), zb = edgeZ(Sw, 0, xc), n = Math.round((zb - za) / 1.7), sp = []; for (let i = 0; i < n; i++) sp.push([xc, za + (i + .5) * (zb - za) / n]);
      drywall(g, y0, corr, sp, [[xc - c / 2 + .14, za + .1, xc - c / 2 + .14, zb - .1], [xc + c / 2 - .14, za + .1, xc + c / 2 - .14, zb - .1]]); }

    // cabeceiras do corredor (fachadas): granito branco com faixa preta e janela
    for (const ei of [2, 0]) {
      const xa = xc - c / 2 - T_COR, xb = xc + c / 2 + T_COR, pa = [xa, edgeZ(Mid, ei, xa)], pb = [xb, edgeZ(Mid, ei, xb)];
      const mid = (xa + xb) / 2, len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      wall(g, pa, pb, { t: T_END, y0, h: HW, mat: ei === 2 ? M.graniteBlack : M.brickExp, open: [{ s0: len / 2 - .6, s1: len / 2 + .6, y0: .9, y1: 2.1, type: 'window' }] });
      const dxx = pb[0] - pa[0], dzz = pb[1] - pa[1], nOut = ei === 0 ? [-dzz / len, dxx / len] : [dzz / len, -dxx / len];
      sconceAt(g, [mid - .78, edgeZ(lot, ei, mid - .78)], nOut, y0 + 1.55); sconceAt(g, [mid + .78, edgeZ(lot, ei, mid + .78)], nOut, y0 + 1.55);
    }

    // paredes externas laterais (cinza claro) acompanhando a divisa, e divisórias entre apartamentos da mesma lateral
    for (const sd of [-1, 1]) {
      const rws = sides[String(sd)], bx = sd < 0 ? bxL : bxR;
      // linha interna em degraus (face externa de cada fileira), do fundo (z−, entrada) à frente (z+, loja)
      const zm = [(rws[0].z1 + rws[1].z0) / 2, (rws[1].z1 + rws[2].z0) / 2];
      const inner = [[rws[0].xo, edgeZ(lot, 2, rws[0].xo)], [rws[0].xo, zm[0]], [rws[1].xo, zm[0]], [rws[1].xo, zm[1]], [rws[2].xo, zm[1]], [rws[2].xo, edgeZ(lot, 0, rws[2].xo)]];
      const poly = sd < 0 ? [lot[3], lot[0], ...[...inner].reverse()] : [lot[1], lot[2], ...inner];
      prism(g, poly, y0, HW - .002 * (sd + 2), M.grayLight);
      for (let i = 0; i < 2; i++) {
        const ra = rws[i], rb = rws[i + 1], xo = Math.abs(ra.xo - XI[sd]) > Math.abs(rb.xo - XI[sd]) ? ra.xo : rb.xo;
        prism(g, [[XI[sd], ra.z1], [xo, ra.z1], [xo, rb.z0], [XI[sd], rb.z0]], y0, HW - .001, M.grayLight);
      }
      for (const rw of rws) regDim(f, [rw.xo, rw.z0], [rw.xo, rw.z1], 0);
    }

    // paredes do corredor (tijolo à vista) com portas e janelas de cada apartamento
    for (const sd of [-1, 1]) {
      const rws = sides[String(sd)], pa = [XW[sd], edgeZ(Mid, 2, XW[sd])], pb = [XW[sd], edgeZ(Mid, 0, XW[sd])], op = [];
      rws.forEach((rw, k) => { const g2 = aptGeom(rw, k); const zOf = (s) => (k !== 2 ? rw.z0 + s : rw.z1 - s), seg = (sa, sb, o) => { const za = zOf(sa), zb = zOf(sb); op.push({ s0: Math.min(za, zb) - pa[1], s1: Math.max(za, zb) - pa[1], ...o }); };
        seg(g2.door[0], g2.door[1], { y0: 0, y1: 2.1, type: 'door', toward: [sd, 0], leaf: 'main' });
        seg(g2.kwin[0], g2.kwin[1], { y0: 1.1, y1: 2.1, type: 'window', curtain: [sd, 0] });
        seg(g2.bwin[0], g2.bwin[1], { y0: .9, y1: 2.1, type: 'window', curtain: [sd, 0] });
        seg(g2.hwin[0], g2.hwin[1], { y0: 1.7, y1: 2.2, type: 'window' });
      });
      wall(g, pa, pb, { t: T_COR, y0, h: HW, mat: M.grayLight, open: op });
    }

    // apartamentos e sacadas
    for (const sd of [-1, 1]) sides[String(sd)].forEach((rw, k) => buildApt(g, f, rw, sd, k, y0, tag));
    setWallSink(null);
  }

  /* ---- medidas internas de um apartamento (u = do corredor para a divisa, s = da sacada para o quarto) ---- */
  function aptGeom(rw, k) {
    const l = rw.l, w = rw.w, bedLen = Math.max(2.4, Math.min(2.8, l - 5.0)), sw = l - bedLen, BW = 1.8, BL = 1.55;
    return {
      w, l, sw, bedLen, BW, BL,
      door: [.2, 1.0], kwin: [1.4, 2.6], bwin: [sw + .55, sw + 1.65], hwin: [sw - BL + .45, sw - BL + 1.15],
    };
  }
  function buildApt(g, f, rw, sd, k, y0, tag) {
    const back = k !== 2, endRow = k !== 1, G = aptGeom(rw, k), { w, l, sw, BW, BL } = G, sx = sd, xi = XI[sd];
    const n = k * 2 + (sd < 0 ? 1 : 2), apt = `Apto ${String(n).padStart(2, '0')}`;
    const P = (u, s) => [xi + sx * u, back ? rw.z0 + s : rw.z1 - s];
    const dz = back ? 1 : -1;
    const dirW = (du, ds) => [sx * du, dz * ds];
    const rectW = (u0, s0, u1, s1) => { const A = P(u0, s0), Bp = P(u1, s1); return [Math.min(A[0], Bp[0]), Math.max(A[0], Bp[0]), Math.min(A[1], Bp[1]), Math.max(A[1], Bp[1])]; };
    const put = (obj, u, s, face = [0, 1]) => { const [x, z] = P(u, s), [fx, fz] = dirW(...face); obj.position.set(x, y0 + .02, z); obj.rotation.y = Math.atan2(fx, fz); g.add(obj); return obj; };
    const W_ = (a, b, o) => wall(g, a, b, { y0, h: HW, ...o });

    // sacada dentro do lote + parede de fundo da sala com porta de correr de vidro
    const zEnd = back ? rw.z0 : rw.z1;
    if (endRow) {                                  // só as fileiras das pontas (k = 0 e 2) têm fachada: varanda + porta de correr de vidro
      balcony(g, y0, rw, sd, back, 'Varanda', `${apt} · ${tag}`, f);
      W_([Math.min(xi, rw.xo), zEnd], [Math.max(xi, rw.xo), zEnd], { t: T_COR, mat: M.graniteWhite, open: [{ s0: .35, s1: Math.abs(rw.xo - xi) - .35, y0: 0, y1: 2.35, type: 'glass', curtain: [0, dz] }] });
    }

    // dormitório: divisória com porta; banheiro de canto
    W_(P(0, sw), P(w, sw), { t: .12, mat: M.wallIn, open: [{ s0: BW + .35, s1: BW + 1.15, y0: 0, y1: 2.05, type: 'door', toward: dirW(0, 1) }] });
    W_(P(BW, sw - BL), P(BW, sw), { t: .1, mat: M.wallIn });
    W_(P(0, sw - BL), P(BW, sw - BL), { t: .1, mat: M.wallIn, open: [{ s0: .45, s1: 1.3, y0: 0, y1: 2.05, type: 'door', toward: dirW(0, -1) }] });

    // pisos em porcelanato polido
    const bedR = rectW(0, sw + .06, w, l), bathR = rectW(0, sw - BL + .06, BW - .06, sw - .06);
    const flat = (r) => [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2, r[1] - r[0], r[3] - r[2]];
    { const [cx, cz, ww, dd] = flat(bedR); floorPlane(g, cx, cz, ww, dd, y0 + .02, M.porcelain); }
    { const [cx, cz, ww, dd] = flat(bathR); floorPlane(g, cx, cz, ww, dd, y0 + .02, M.tileBath); }
    const livLocal = [[0, 0], [w, 0], [w, sw - .06], [BW + .06, sw - .06], [BW + .06, sw - BL - .06], [0, sw - BL - .06]];
    floorPoly(g, livLocal.map(([u, s]) => P(u, s)), y0 + .02, M.porcelain);

    // ambientes (hover) e cotas
    const bb = (r) => ({ cx: (r[0] + r[1]) / 2, cz: (r[2] + r[3]) / 2, w: r[1] - r[0], d: r[3] - r[2] });
    const lr = rectW(0, 0, w, sw - .06), livArea = w * (sw - .06) - (BW + .06) * BL, bedArea = (bedR[1] - bedR[0]) * (bedR[3] - bedR[2]), bathArea = (BW - .06) * (BL - .12), total = livArea + bedArea + bathArea;
    const label = `${apt} · ${tag} · ${f2(total)} m² úteis`;
    if (f === 1) info.apts.push({ apt, w, l, util: total, liv: livArea, bed: bedArea, bath: bathArea, sw, BW, BL, bedLen: G.bedLen });
    addRoom({ name: 'Dormitório', floor: f, ...bb(bedR), y: y0 + .06, aptName: label, kind: 'quarto' });
    addRoom({ name: 'Banheiro', floor: f, ...bb(bathR), y: y0 + .06, aptName: label, kind: 'banheiro' });
    addRoom({ name: 'Sala + Cozinha', floor: f, ...bb(lr), y: y0 + .06, aptName: label, kind: 'sala', area: livArea, poly: livLocal.map(([u, s]) => P(u, s)) });
    regDim(f, P(0, 0), P(w, 0), 0); regDim(f, P(0, l), P(w, l), 0);

    // cozinha NO LADO DA JANELA (parede do corredor): bancada sob a janela, geladeira ao lado
    put(F.kitchen(1.5), .31, 1.9, [1, 0]);
    put(F.fridge(), .33, 3.0, [1, 0]);
    // sala: TV na parede externa e sofá de frente
    put(F.tvUnit(1.3), w - .22, 2.3, [-1, 0]);
    put(F.sofa(1.9), Math.min(1.7, w - 2.3), 2.3, [1, 0]);
    put(F.rug(1.5, 1.3, M.fabSage), Math.min(2.5, w - 1.2), 2.3, [1, 0]);
    put(F.coffeeTable(), Math.min(2.5, w - 1.2), 2.3, [0, 1]);
    for (const [u, s] of [[w - .35, .35], [.3, sw - BL - .35]]) { const p = F.plant(.9); put(p, u, s, [0, 1]); }
    // banheiro
    put(F.toilet(), .42, sw - .45, [0, -1]);
    put(F.basin(), 1.3, sw - .42, [0, -1]);
    put(F.shower(.7), 1.3, sw - BL + .45, [0, -1]);
    // dormitório: cama com a cabeceira no fundo, armário na parede externa
    put(F.bed(), w / 2 + .1, l - 1.12, [0, -1]);
    put(F.nightstand(), w / 2 + .1 + 1.0, l - .35, [0, -1]);
    put(F.wardrobe(1.1), w - .3, sw + 1.0, [-1, 0]);
    { const sp = [], gw = Math.max(2, Math.round(w / 1.6));
      for (let i = 0; i < gw; i++) for (const s2 of [.9, (sw - BL) / 2 + .3 > 1.2 ? 2.4 : 2.0, sw - .75, sw + .85, l - .85]) if (s2 < sw - BL - .2 || s2 > sw - .1 || (i * 1.6 + .8) > BW + .3) sp.push(P(.55 + (i + .5) * (w - 1.1) / gw, s2));
      const r = rectW(0, 0, w, l), q = .16, e = [[r[0] + q, r[2] + q, r[1] - q, r[2] + q], [r[0] + q, r[3] - q, r[1] - q, r[3] - q], [r[0] + q, r[2] + q, r[0] + q, r[3] - q], [r[1] - q, r[2] + q, r[1] - q, r[3] - q]];
      drywall(g, y0, [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]], sp, e); }
  }

  /* ================= TÉRREO ================= */
  {
    const g = floors[0], y0 = 0;
    setWallSink(dimWalls[0]);
    stairs(g, y0);
    // paredes externas laterais em tijolo à vista (acompanham a divisa)
    prism(g, [lot[3], lot[0], Sw[0], Sw[3]], y0, HW - .002, M.grayLight);
    prism(g, [lot[1], lot[2], Sw[2], Sw[1]], y0, HW - .002, M.grayLight);
    // salas laterais do condomínio (esquerda: bicicletário/depósito · direita: medidores, lixo e zeladoria) + hall
    const back = clipPoly(Sw, 0, 1, zP - T_ROW / 2);
    const hall = clipPoly(clipPoly(back, -1, 0, -(xc - c / 2)), 1, 0, xc + c / 2);
    const leftR = clipPoly(back, 1, 0, XI['-1']), rightR = clipPoly(back, -1, 0, -XI['1']);
    floorPoly(g, hall, y0 + .02, M.porcelainCorr); floorPoly(g, leftR, y0 + .02, M.tileCorr); floorPoly(g, rightR, y0 + .02, M.tileCorr);
    polyRoom('Hall + Escada do Condomínio', 0, hall, .07, 'Térreo · condomínio', 'circulacao');
    polyRoom('Bicicletário / Depósito', 0, leftR, .06, 'Térreo · condomínio', 'servico');
    polyRoom('Medidores, Lixo e Zeladoria', 0, rightR, .06, 'Térreo · condomínio', 'servico');
    for (const sd of [-1, 1]) {
      const pa = [XW[sd], edgeZ(Mid, 2, XW[sd])], pb = [XW[sd], zP - T_ROW / 2];
      wall(g, pa, pb, { t: T_COR, y0, h: HW, mat: M.grayLight, open: [{ s0: zs1 + .4 - pa[1], s1: zs1 + 1.25 - pa[1], y0: 0, y1: 2.1, type: 'door', toward: [sd, 0], leaf: 'main' }] });
    }
    const mb = F.mailboxes(); mb.position.set(xc, 0, zs1 + .4); mb.rotation.y = Math.PI / 2; mb.position.x = xc + c / 2 - .12; g.add(mb);
    for (const z of [zs0 + 1, zs1 + 1.5]) box(g, xc, y0 + HW - .03, z, .5, .04, .5, M.lamp, false);
    // divisória condomínio × loja (granito branco)
    wall(g, [edgeX(Mid, 3, zP), zP], [edgeX(Mid, 1, zP), zP], { t: T_ROW, y0, h: HW, mat: M.graniteWhite });

    // fachada do condomínio (11 m): granito preto absoluto + entrada em vidro
    {
      const pa = Mid[3], pb = Mid[2], len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), sc = Math.hypot(xc - pa[0], edgeZ(Mid, 2, xc) - pa[1]);
      wall(g, pa, pb, { t: T_END, y0, h: HW, mat: M.graniteBlack, open: [{ s0: sc - .95, s1: sc + .95, y0: 0, y1: 2.2, type: 'glass' }] });
      const dx = pb[0] - pa[0], dz = pb[1] - pa[1], dl = Math.hypot(dx, dz), nOut = [dz / dl, -dx / dl];
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .5), signMaterial('condo'));
      sg.position.set(xc + nOut[0] * .02, 2.52, edgeZ(lot, 2, xc) + nOut[1] * .02); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg);
      for (const sxo of [-1.9, 1.9]) sconceAt(g, [xc + sxo, edgeZ(lot, 2, xc + sxo)], nOut, 1.7);
    }
    // loja (15 m): vitrines e porta em granito preto
    {
      const pa = Mid[0], pb = Mid[1], len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      wall(g, pa, pb, { t: T_END, y0, h: HW, mat: M.brickExp, open: [
        { s0: .6, s1: len / 2 - 1.0, y0: 0, y1: 2.1, type: 'glass' },
        { s0: len / 2 - .9, s1: len / 2 + .4, y0: 0, y1: 2.1, type: 'door', toward: [0, -1], leaf: 'main' },
        { s0: len / 2 + .5, s1: len - .6, y0: 0, y1: 2.1, type: 'glass' },
      ] });
      const xs = (pa[0] + pb[0]) / 2, dx = pb[0] - pa[0], dz = pb[1] - pa[1], dl = Math.hypot(dx, dz), nOut = [-dz / dl, dx / dl];
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(6.2, .6), signMaterial('loja'));
      sg.position.set(xs + nOut[0] * .02, 2.47, edgeZ(lot, 0, xs) + nOut[1] * .02); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg);
      for (const sxo of [-7, 7]) sconceAt(g, [xs + sxo, edgeZ(lot, 0, xs + sxo)], nOut, 1.6);
      // ambiente da loja
      const shop = clipPoly(Sw, 0, -1, -(zP + T_ROW / 2));
      floorPoly(g, shop, y0 + .02, M.tileStore);
      polyRoom('Loja de Veículos', 0, shop, .06, 'Térreo · comercial', 'comercial');
      const colors = ['#8b0f12', '#f2f2f0', '#10151c', '#c9ccd2', '#1f3f8f', '#e6b800'];
      let ci = 0; const zf = edgeZ(Sw, 0, xs);
      for (const [dz2, xs2] of [[2.8, [-3.9, 0, 3.9]], [6.2, [-2, 2]]]) for (const x of xs2) carSpots.push({ parent: g, x: xs + x, y: .02, z: zf - dz2, yaw: (ci % 2 ? .1 : -.1), color: colors[ci++ % 6] });
      // WC + recepção
      const wcx1 = edgeX(Sw, 3, zP + 2.4) + .05, wcx2 = wcx1 + 2.0, wcz0 = zP + T_ROW / 2 + .02, wcz1 = zP + 2.6;
      wall(g, [wcx1, wcz1], [wcx2, wcz1], { t: .1, y0, h: HW, mat: M.wallIn, open: [{ s0: .35, s1: 1.2, y0: 0, y1: 2.05, type: 'door', toward: [0, 1] }] });
      wall(g, [wcx2, wcz0], [wcx2, wcz1], { t: .1, y0, h: HW, mat: M.wallIn });
      { const t = F.toilet(); t.position.set(wcx1 + .5, y0, wcz0 + .35); g.add(t); const b = F.basin(); b.position.set(wcx1 + 1.4, y0, wcz0 + .3); g.add(b); }
      rectRoom('WC', 0, wcx1, wcx2 - .06, wcz0, wcz1 - .06, .09, 'Térreo · comercial', 'wc');
      { const d = F.counter(2.2); d.position.set(xs + 4.2, 0, wcz0 + 1.2); d.rotation.y = Math.PI; g.add(d); }
      for (const [x, z] of [[xs - 6.0, zf - 1.0], [xs + 6.0, zf - 1.0]]) { const p = F.plant(1.4); p.position.set(x, 0, z); g.add(p); }
      for (const [x, z] of [[xs - 3.9, zf - 6], [xs, zf - 6], [xs + 3.9, zf - 6], [xs - 3.9, zf - 2], [xs, zf - 2], [xs + 3.9, zf - 2]]) box(g, x, y0 + HW - .03, z, .6, .04, .6, M.lamp, false);
    }
    setWallSink(null);
  }

  /* ================= COBERTURA: ÁREA DE LAZER (telhado de UMA ÁGUA, em zinco preto) ================= */
  {
    const g = roofG, yD = L[4], pr = .18, Sin = shrink(lot, [pr, pr, pr, pr]);
    setWallSink(dimWalls[4]);
    // platibanda: tijolo nas laterais, granito branco na frente e nos fundos
    for (let i = 0; i < 4; i++) prism(g, [lot[i], lot[(i + 1) % 4], Sin[(i + 1) % 4], Sin[i]], yD, .95, i === 2 ? M.graniteBlack : i === 0 ? M.brickExp : M.grayLight);
    floorPoly(g, Sin, yD + .02, M.tileStore);
    for (const [xa, za, xb, zb] of [[xc + .05, zs0, xc + c / 2, zs0], [xc + .05, zs1 - .3, xc + c / 2, zs1 - .3], [xc + .05, zs0, xc + .05, zs1 - .3], [xc + c / 2, zs0, xc + c / 2, zs1 - .3]]) beam(g, [xa, yD + 1.0, za], [xb, yD + 1.0, zb], .05, .05, M.frame, false);
    // telhado de UMA ÁGUA em zinco preto: construído no referencial da RUA (o grupo gira contra o prédio), cai para a rua da loja;
    // pilares e terças só existem onde há lote (interseção com o polígono), nada fica fora da divisa
    const RW = new THREE.Group(); RW.rotation.y = -THETA; g.add(RW);
    const Wp = LOCAL_LOT, zmin = Math.min(...Wp.map((p) => p[1])), zmax = Math.max(...Wp.map((p) => p[1])), yHi = yD + 4.3, yLo = yD + 3.1;
    const yR = (z) => yHi - (yHi - yLo) * (z - zmin) / (zmax - zmin);
    const spanAt = (z) => {
      const xs = [];
      for (let i = 0; i < 4; i++) { const a = Wp[i], b = Wp[(i + 1) % 4]; if ((a[1] - z) * (b[1] - z) <= 0 && a[1] !== b[1]) xs.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }
      return [Math.min(...xs), Math.max(...xs)];
    };
    const N = 8, chain = { l: [], r: [] }, stations = [];
    for (let i = 0; i < N; i++) {
      const z = zmin + 1.3 + i * ((zmax - zmin - 2.6) / (N - 1)), [x0, x1] = spanAt(z), yt = yR(z) - .14;
      stations.push({ z, x0, x1, yt });
      if (x1 - x0 < 3) continue;
      const xl = x0 + pr + .14, xr = x1 - pr - .14;
      for (const x of [xl, xr]) box(RW, x, yD + (yt - yD) / 2 + .02, z, .13, yt - yD, .13, M.dark);
      beam(RW, [x0 + pr, yt, z], [x1 - pr, yt, z], .1, .16, M.dark);
      chain.l.push([xl, yt, z]); chain.r.push([xr, yt, z]);
    }
    for (const ch of [chain.l, chain.r]) for (let i = 0; i + 1 < ch.length; i++) beam(RW, ch[i], ch[i + 1], .12, .16, M.dark);
    const pos = [], uv = [], idx = [];
    Wp.forEach((p) => { pos.push(p[0], yR(p[1]) + .02, p[1]); uv.push(p[0], p[1]); });
    idx.push(0, 1, 2, 0, 2, 3);
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    roofGeo.setIndex(idx); roofGeo.computeVertexNormals();
    const rm = new THREE.Mesh(roofGeo, M.zinc); rm.castShadow = true; rm.receiveShadow = true; RW.add(rm);

    // churrasqueiras (3) + pia, na lateral direita
    const rx = (z) => bxR(z) - pr - .4;
    const putR = (obj, z, face = [-1, 0]) => { obj.position.set(rx(z), yD + .02, z); obj.rotation.y = Math.atan2(face[0], face[1]); g.add(obj); return obj; };
    const zb0 = lot[2][1] + 1.6, zq = [0, 1, 2, 3, 4, 5, 6].map((i) => zb0 + .6 + i * 2.15);
    putR(F.counter(1.9, true), zq[0]);
    for (const z of [zq[1] + .5, zq[3], zq[5]]) putR(F.bbq(), z);
    for (const z of [zq[2], zq[4]]) putR(F.counter(1.6), z);
    for (const z of [zq[1] + .5, zq[3], zq[5]]) { const st = F.stool(); st.position.set(rx(z) - 1.1, yD + .02, z - .45); g.add(st); const s2 = F.stool(); s2.position.set(rx(z) - 1.1, yD + .02, z + .45); g.add(s2); }
    for (const z of [-4.5, 0.2, 4.6]) {                                   // mesas e bancos
      const t = F.longTable(2.8); t.position.set(xc + 1.2, yD + .02, z); t.rotation.y = Math.PI / 2; g.add(t);
      for (const sx of [-1, 1]) { const b = F.bench(2.6); b.position.set(xc + 1.2 + sx * .78, yD + .02, z); b.rotation.y = Math.PI / 2; g.add(b); }
    }
    // banheiros (3) no lado esquerdo
    {
      const zA = -5.6, xb = bxL(zA) + pr, xf = xb + 1.9;
      wall(g, [xf, zA], [xf, zA + 4.5], { t: .1, y0: yD, h: 2.4, mat: M.wallIn, open: [0, 1, 2].map(i => ({ s0: .35 + i * 1.5, s1: 1.15 + i * 1.5, y0: 0, y1: 2.05, type: 'door', toward: [1, 0] })), dim: true });
      for (let i = 0; i <= 3; i++) { const z = zA + i * 1.5; wall(g, [xf, z], [xb + .02, z], { t: .1, y0: yD, h: 2.4, mat: M.wallIn, dim: true }); }
      for (let i = 0; i < 3; i++) {
        const zc2 = zA + .75 + i * 1.5;
        const t = F.toilet(); t.position.set(xb + .4, yD + .02, zc2 + .1); t.rotation.y = Math.PI / 2; g.add(t);
        const b = F.basin(); b.position.set(xb + .35, yD + .02, zc2 - .45); b.rotation.y = Math.PI / 2; g.add(b);
        box(g, (xf + xb) / 2, yD + .025, zc2, xf - xb - .12, .01, 1.38, M.tileBath, false);
        box(g, (xf + xb) / 2, yD + 2.37, zc2, .5, .04, .5, M.lamp, false);
        rectRoom(`Banheiro ${i + 1}`, 4, xb + .06, xf - .06, zA + i * 1.5 + .06, zA + (i + 1) * 1.5 - .06, yD + .07, 'Cobertura · lazer', 'banheiro');
      }
    }
    for (const [x, z] of [[bxL(7) + 1.0, 7], [bxR(9) - 1.0, 9.0], [xc - 1, -zs0 * 0 - 2]]) { const p = F.plant(1.5); p.position.set(x, yD + .02, z); g.add(p); }
    for (const st of stations) if (st.x1 - st.x0 > 3) box(RW, (st.x0 + st.x1) / 2, st.yt - .3, st.z, .35, .05, .35, M.lamp, false);
    setWallSink(null);
    polyRoom('Área de lazer', 4, Sin, yD + .06, 'Cobertura · telhado de zinco preto, uma água', 'lazer');
    rectRoom('Churrasqueiras (3) + pia', 4, rx(zq[0]) - 1.7, rx(zq[0]) + .5, zq[0] - 1, zq[5] + 1, yD + .09, 'Cobertura · lazer', 'churrasqueira');
  }

  /* ================= ENTORNO (referencial do mundo) ================= */
  {
    const g = env;
    const terrain = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), M.grass); terrain.rotation.x = -Math.PI / 2; terrain.position.y = -.2; terrain.receiveShadow = true;
    const uv = terrain.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1200, uv.getY(i) * 1200);
    g.add(terrain);
    // duas ruas: da loja (frente, alinhada ao eixo x) e do condomínio (fundos, acompanha a divisa inclinada)
    const edges = [{ a: WORLD_LOT[0], b: WORLD_LOT[1], tag: 'loja' }, { a: WORLD_LOT[3], b: WORLD_LOT[2], tag: 'cond' }];
    for (const e of edges) {
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], dl = Math.hypot(dx, dz);
      const nOut = e.tag === 'loja' ? [-dz / dl, dx / dl] : [dz / dl, -dx / dl];
      const sg = new THREE.Group(); sg.position.set(mx, 0, mz); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg); sg.updateMatrixWorld(true);   // +z local = para fora do lote
      floorPlane(sg, 0, 1.4, 80, 2.8, -.03, M.sidewalk);                       // calçada
      box(sg, 0, -.1, 2.9, 80, .16, .2, M.concrete);                           // meio-fio
      floorPlane(sg, 0, 8.4, 80, 10.6, -.17, M.asphalt);                       // rua
      for (let i = -7; i < 8; i++) box(sg, i * 5, -.165, 8.4, 2.4, .01, .14, M.white, false);
      for (const x of [-11, -4, 8, 15]) { const t = F.tree(5); t.position.set(x, -.02, 1.5); sg.add(t); }
      for (const x of [-14, 12]) {
        cyl(sg, x, 3.5, 2.7, .07, 7, M.frame, 8); box(sg, x, 7.05, 2.3, .12, .12, 1.0, M.frame, false); box(sg, x, 6.97, 1.9, .5, .08, .25, M.lampWarm, false);
        glowQuad(sg, x, .02, 1.9, 6, 6, 0, -Math.PI / 2, M.glowRound);
        const w = new THREE.Vector3(x, 6.6, 1.9); sg.localToWorld(w); nightLight(nightLights, w.x, w.y, w.z, 70, 26);
      }
      const w0 = new THREE.Vector3(0, 6.5, 3.4); sg.localToWorld(w0); nightLight(nightLights, w0.x, w0.y, w0.z, 45, 22);
      carSpots.push({ parent: sg, x: -8, y: -.2, z: 5.6, yaw: Math.PI / 2, color: e.tag === 'loja' ? '#c9ccd2' : '#1c2a44' });
    }
  }

  [...floors, roofG, env].forEach(mergeStatic);
  // preenchimento do corte em planta (poché): duas passadas de stencil (contagem de faces) + uma tampa
  [...floors, roofG].forEach((grp) => {
    for (const m of grp.children.filter((c) => c.isMesh && CAP_MATS.has(c.material))) {
      const stencil = (side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
      const back = new THREE.Mesh(m.geometry, stencil(THREE.BackSide, THREE.IncrementWrapStencilOp));
      const front = new THREE.Mesh(m.geometry, stencil(THREE.FrontSide, THREE.DecrementWrapStencilOp));
      const capMat = new THREE.MeshBasicMaterial({ color: '#25272c', depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp });
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(60, 70), capMat); cap.rotation.x = -Math.PI / 2;
      const base = 2000 + capMeshes.length;
      back.renderOrder = base; front.renderOrder = base; cap.renderOrder = base + .5;
      [back, front, cap].forEach((o) => { o.visible = false; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; grp.add(o); });
      capMeshes.push(back, front, cap);
    }
  });
  nightLights.forEach(l => root.add(l));
  return { root, floors, roofG, env, B };
}
