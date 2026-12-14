import * as THREE from 'three';
import { M, signMaterial, CAP_MATS } from './mats.js';
import { ceilingPoly, box, cyl, sph, beam, floorPlane, floorPoly, prism, slabPoly, wall, mergeStatic, setWallSink } from './geo.js';
import * as F from './furniture.js';
import { computeLayout, LOCAL_LOT, WORLD_LOT, LOT_AREA, THETA, shrink, edgeZ, edgeX, C_W, T_COR, T_ROW, T_EXT, T_END, T_GUARD, BD, STAIR_LEN, DEED, FOOT_Z, SETBACK } from './layout.js';
import { aptPlan, DOOR_W, DOOR_H, WIN } from './aptplan.js';

export { setNightMaterials } from './mats.js';

/* ================================================================
   PROJETO: terreno da matrícula nº 67.124 (13,00 · 25,07 · 21,85 · 11,00 m · 275 m²).
   • Lado de 11 m (z−): ENTRADA do condomínio, nível 0,00, recuo frontal de 1,00 m com medidores de água e energia nas paredes laterais.
   • Lado de 13 m (z+): rua da LOJA, 5,50 m abaixo do nível 0 → loja na cota −5,50 (sob o térreo); a escada fica deste lado.
   • Fachadas retas (sacadas com 0,70 m exatos); o prédio ocupa a pegada LOCAL_LOT.
   ================================================================ */
export const L = [0, 0, 3, 6, 9];           // cotas de piso: o 1º pavimento está no nível 0,00 (entrada de 11 m); cobertura em +9,00
export const LOJA_Y = -5.5;                 // piso da loja (desnível da rua do lado de 13 m)
export const SLAB = .15, HW = 2.85, CEIL = 2.70, HW_L = 5.35;   // laje / altura livre de parede / forro rebaixado / pé-direito da loja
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
const dimWalls = [[], [], [], [], [], []];                // 0..4 = pavimentos · 5 = loja (cota −5,50)
export const getDimWalls = () => dimWalls;
const furn = [];                                          // móveis dos apartamentos (para as plantas em PDF)
export const getFurn = () => furn;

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
const matLabelWater = new THREE.MeshStandardMaterial({ color: '#2a72d6', roughness: .5 });
const matSignYellow = new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: .5 });
const matLabelEnergy = new THREE.MeshStandardMaterial({ color: '#e6b422', roughness: .5 });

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

/** terreno: faixa plana ou inclinada (altura linear em z), com buraco opcional, UV em metros */
function groundStrip(g, zA, zB, yA, yB, hole) {
  const sh = new THREE.Shape([[-600, zA], [600, zA], [600, zB], [-600, zB]].map(([x, z]) => new THREE.Vector2(x, -z)));
  if (hole) { const p = new THREE.Path(); hole.forEach(([x, z], i) => (i ? p.lineTo(x, -z) : p.moveTo(x, -z))); p.closePath(); sh.holes.push(p); }
  const geo = new THREE.ShapeGeometry(sh); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); pos.setY(i, yA + (yB - yA) * (z - zA) / (zB - zA)); uv.setXY(i, pos.getX(i), z); }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.grass); m.receiveShadow = true; g.add(m); return m;
}

/* ================================================================ */
export function buildBuilding() {
  const root = new THREE.Group();
  const B = new THREE.Group(); B.rotation.y = THETA; root.add(B); building = B;
  const lojaG = new THREE.Group(); B.add(lojaG);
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
  const zsF = edgeZ(Sw, 0, xc), zsI = zsF - STAIR_LEN;                           // escada no lado de 13 m (z+), no fim do corredor
  const zB = lot[3][1], zF = lot[0][1];                                           // fachada de entrada (11 m) e fachada da loja (13 m)
  const zP = Math.max(rowsL[0].z1, rowsR[0].z1) + T_ROW;                         // divisória condomínio × loja
  const holes = [{ x0: xc + .05, x1: xc + c / 2 - .02, z0: zsI + .3, z1: zsF }];
  const bxL = (z) => edgeX(lot, 3, z), bxR = (z) => edgeX(lot, 1, z);
  info = { c, xc, rows: { esquerda: rowsL.map(r => ({ w: r.w, l: r.l })), direita: rowsR.map(r => ({ w: r.w, l: r.l })) }, apts: [], util: lay.util, setback: SETBACK, lojaY: LOJA_Y, zB, zF, zP };

  /* ---- lajes ---- */
  for (let i = 1; i <= 3; i++) slabPoly(floors[i], lot, L[i], SLAB, M.slab, i === 1 ? [] : holes);     // laje do 1º pav. = teto da loja (sem furo de escada)
  slabPoly(roofG, lot, L[4], SLAB, M.slab, holes);

  /** forro de gesso branco rebaixado + LED: spots embutidos e fita de LED; planos voltados para BAIXO (invisíveis nas vistas de cima) */
  function led(g, spots, strips, y) {
    for (const [x, z] of spots) {
      const geo = new THREE.CircleGeometry(.075, 14); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, M.led); m.position.set(x, y - .003, z); m.userData.noAO = true; g.add(m);
    }
    for (const [ax, az, bx, bz] of strips) {
      const len = Math.hypot(bx - ax, bz - az), geo = new THREE.PlaneGeometry(len, .07); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, M.led); m.position.set((ax + bx) / 2, y - .003, (az + bz) / 2); m.rotation.y = Math.atan2(-(bz - az), bx - ax); m.userData.noAO = true; g.add(m);
    }
  }
  function drywall(g, y0, poly, spots, strips = []) { ceilingPoly(g, poly, y0 + CEIL, M.ceilWhite); led(g, spots, strips, y0 + CEIL); }
  const addRoom = (o) => rooms.push(o);
  const polyRoom = (name, floor, P, y, aptName, kind, extra = {}) => addRoom({ name, floor, ...pBox(P), y, aptName, kind, area: pArea(P), poly: P, ...extra });
  const rectRoom = (name, floor, xa, xb, za, zb, y, aptName, kind, extra = {}) => addRoom({
    name, floor, cx: (xa + xb) / 2, cz: (za + zb) / 2, w: Math.abs(xb - xa), d: Math.abs(zb - za), y, aptName, kind, ...extra,
  });
  const regDim = (fl, a, b, t) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > .5) dimWalls[fl].push({ a, b, len, t }); };

  /* ---- escada em U em granito preto absoluto (no lado de 13 m: sobe do corredor em direção à fachada da loja) ---- */
  function stairs(g, y0) {
    const n = 8, rise = 1.5 / n, tread = .28, wFl = .5, xL = xc - .3, xR = xc + .3, zb = zsI + .12;
    for (let k = 0; k < n; k++) box(g, xL, y0 + (k + 1) * rise / 2, zb + k * tread + tread / 2, wFl, (k + 1) * rise, tread, M.graniteBlack);
    const landZ0 = zb + n * tread;
    box(g, xc, y0 + 1.5 - .1, (landZ0 + zsF) / 2, c - .12, .2, zsF - landZ0, M.graniteBlack);
    for (let k = 0; k < n; k++) box(g, xR, y0 + 1.5 + (k + 1) * rise - .1, landZ0 - k * tread - tread / 2, wFl, .2, tread, M.graniteBlack);
    box(g, xc, y0 + 1.0, (zsI + zsF) / 2 + .2, .05, 2.0, STAIR_LEN - .7, M.frame, false);
  }

  /* ---- sacada DENTRO do lote (0,70 m): piso, paredes em gesso algodão egípcio, guarda-corpo de vidro, LED no teto ---- */
  function balcony(g, y0, rw, sd, back, name, aptLabel, fl) {
    const zEnd = back ? rw.z0 : rw.z1, xa = Math.min(rw.xi, rw.xo), xb = Math.max(rw.xi, rw.xo), ei = back ? 2 : 0;
    const zg = (x) => edgeZ(lot, ei, x) + (back ? T_GUARD : -T_GUARD);
    const poly = [[xa, zEnd], [xb, zEnd], [xb, zg(xb)], [xa, zg(xa)]];
    floorPoly(g, poly, y0 + .02, M.porcelain);
    const ga = [xa, edgeZ(Gd, ei, xa)], gb = [xb, edgeZ(Gd, ei, xb)];
    wall(g, ga, gb, { t: T_GUARD + .02, y0: y0 - .4, h: .4, mat: M.graniteBlack, dim: false });          // faixa da laje (granito preto)
    wall(g, ga, gb, { t: .03, y0, h: 1.05, mat: M.glass, dim: false });                                  // vidro do guarda-corpo
    wall(g, ga, gb, { t: .06, y0: y0 + 1.05, h: .05, mat: M.frame, dim: false });                         // corrimão
    { const ya = y0 - .41, len = Math.hypot(gb[0] - ga[0], gb[1] - ga[1]); const m = box(g, (ga[0] + gb[0]) / 2, ya, (ga[1] + gb[1]) / 2 + (back ? -.09 : .09), len - .1, .03, .05, M.led, false); m.userData.noAO = true; }   // fita de LED sob a laje
    // forro da sacada (laje do pavimento de cima) com LED
    ceilingPoly(g, poly, y0 + HW - .001, M.ceilWhite);
    { const n = Math.max(2, Math.round((xb - xa) / 1.4)), sp = []; const zc = (zEnd + (zg((xa + xb) / 2))) / 2; for (let i = 0; i < n; i++) sp.push([xa + (i + .5) * (xb - xa) / n, zc]); led(g, sp, [], y0 + HW - .001); }
    for (const x of [xa + .2, xb - .2]) { const z = edgeZ(Gd, ei, x) + (back ? .3 : -.3); const p = F.plant(.8); p.position.set(x, y0, z); g.add(p); }
    const wm = F.washer(); { const x = sd < 0 ? xa + .4 : xb - .4, z = zEnd + (back ? -.4 : .4); wm.position.set(x, y0 + .02, z); wm.rotation.y = back ? 0 : Math.PI; g.add(wm); }
    const rm = { name, floor: fl, ...pBox(poly), y: y0 + .07, aptName: aptLabel, kind: 'varanda', area: pArea(poly), poly };
    addRoom(rm); regDim(fl, ga, gb, T_GUARD);
    return poly;
  }

  const FURN = { fridge: () => F.fridge(), tv: (i) => F.tvUnit(i.lw), sofa: (i) => F.sofa(i.lw), coffee: () => F.coffeeTable(), plant: () => F.plant(.9), toilet: () => F.toilet(), shower: () => F.shower(.8), basin: () => F.basin(), bed: () => { const b = F.bed(); b.scale.set(.9, 1, .9); return b; }, night: () => F.nightstand(), wardrobe: (i) => F.wardrobe(i.lw), kitchen: (i) => F.kitchen(i.lw) };

  /* ================= PAVIMENTOS RESIDENCIAIS ================= */
  for (let f = 1; f <= 3; f++) {
    const g = floors[f], y0 = L[f], tag = `${f}º andar`;
    setWallSink(dimWalls[f]);
    // corredor (1,20 m) + escada no fim, do lado de 13 m
    const corr = [[xc - c / 2, edgeZ(Sw, 2, xc - c / 2)], [xc + c / 2, edgeZ(Sw, 2, xc + c / 2)], [xc + c / 2, edgeZ(Sw, 0, xc + c / 2)], [xc - c / 2, edgeZ(Sw, 0, xc - c / 2)]];
    floorPoly(g, corr, y0 + .02, M.porcelainCorr);
    polyRoom('Corredor', f, clipPoly(corr, 0, 1, zsI), y0 + .06, tag, 'circulacao');
    polyRoom('Escada em U', f, clipPoly(corr, 0, -1, -zsI), y0 + .07, tag, 'circulacao');
    stairs(g, y0);
    { const za = edgeZ(Sw, 2, xc), zb = edgeZ(Sw, 0, xc), n = Math.round((zb - za) / 1.7), sp = []; for (let i = 0; i < n; i++) sp.push([xc, za + (i + .5) * (zb - za) / n]);
      drywall(g, y0, corr, sp, [[xc - c / 2 + .12, za + .1, xc - c / 2 + .12, zb - .1], [xc + c / 2 - .12, za + .1, xc + c / 2 - .12, zb - .1]]); }

    // fachada de ENTRADA (11 m, z−): CORTINA DE VIDRO na largura do corredor/escada; só as lajes em granito preto
    // fachada da LOJA (13 m, z+): tijolo à vista com janela da escada
    for (const ei of [2, 0]) {
      const xa = xc - c / 2 - T_COR, xb = xc + c / 2 + T_COR, pa = [xa, edgeZ(Mid, ei, xa)], pb = [xb, edgeZ(Mid, ei, xb)];
      const mid = (xa + xb) / 2, len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      const dxx = pb[0] - pa[0], dzz = pb[1] - pa[1], nOut = ei === 0 ? [-dzz / len, dxx / len] : [dzz / len, -dxx / len];
      if (ei === 2) {
        wall(g, pa, pb, { t: .1, y0, h: HW, mat: M.graniteBlack, open: [{ s0: .05, s1: len - .05, y0: 0, y1: HW - .07, type: 'glass' }] });
        wall(g, pa, pb, { t: T_END + .04, y0: y0 - .4, h: .4, mat: M.graniteBlack, dim: false });                            // faixa da laje
        { const m = box(g, mid, y0 - .41, edgeZ(Mid, 2, mid) - .12, len - .1, .03, .05, M.led, false); m.userData.noAO = true; }
        if (f === 2) {                                                                                                  // placa delicada RESIDENCIAL SUPREMO sobre a viga preta da entrada
          const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .17), signMaterial('condo'));
          sg.position.set(mid + nOut[0] * .03, y0 - .2, edgeZ(Mid, 2, mid) + nOut[1] * .16); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg);
        }
      } else {
        wall(g, pa, pb, { t: T_END, y0, h: HW, mat: M.graniteBlack, open: [{ s0: len / 2 - .6, s1: len / 2 + .6, y0: .9, y1: 2.1, type: 'window' }] });
        wall(g, pa, pb, { t: T_END + .04, y0: y0 - .4, h: .4, mat: M.graniteBlack, dim: false });                            // viga preta do lado de 13 m
      }
      sconceAt(g, [mid - .78, edgeZ(lot, ei, mid - .78)], nOut, y0 + 1.55); sconceAt(g, [mid + .78, edgeZ(lot, ei, mid + .78)], nOut, y0 + 1.55);
    }

    // paredes externas laterais (cinza claro; algodão egípcio nas sacadas) acompanhando a divisa, e divisórias entre apartamentos
    for (const sd of [-1, 1]) {
      const rws = sides[String(sd)];
      const zm = [(rws[0].z1 + rws[1].z0) / 2, (rws[1].z1 + rws[2].z0) / 2];
      const inner = [[rws[0].xo, edgeZ(lot, 2, rws[0].xo)], [rws[0].xo, zm[0]], [rws[1].xo, zm[0]], [rws[1].xo, zm[1]], [rws[2].xo, zm[1]], [rws[2].xo, edgeZ(lot, 0, rws[2].xo)]];
      const poly = sd < 0 ? [lot[3], lot[0], ...[...inner].reverse()] : [lot[1], lot[2], ...inner];
      const hh = HW - .002 * (sd + 2), zA = rws[0].z0, zC = rws[2].z1;
      prism(g, clipPoly(poly, 0, 1, zA), y0, hh, M.cotton);                                           // lateral da sacada dos fundos
      prism(g, clipPoly(clipPoly(poly, 0, -1, -zA), 0, 1, zC), y0, hh, M.grayLight);
      prism(g, clipPoly(poly, 0, -1, -zC), y0, hh, M.cotton);                                          // lateral da sacada da frente
      for (let i = 0; i < 2; i++) {
        const ra = rws[i], rb = rws[i + 1], xo = Math.abs(ra.xo - XI[sd]) > Math.abs(rb.xo - XI[sd]) ? ra.xo : rb.xo;
        prism(g, [[XI[sd], ra.z1], [xo, ra.z1], [xo, rb.z0], [XI[sd], rb.z0]], y0, HW - .001, M.grayLight);
      }
      for (const rw of rws) regDim(f, [rw.xo, rw.z0], [rw.xo, rw.z1], 0);
    }

    // paredes do corredor (cinza claro) com portas 0,72 × 2,10 e janelas de cada apartamento
    for (const sd of [-1, 1]) {
      const rws = sides[String(sd)], pa = [XW[sd], edgeZ(Mid, 2, XW[sd])], op = [];
      rws.forEach((rw, k) => {
        const A = aptPlan(rw.w, rw.l), zOf = (s) => (k !== 2 ? rw.z0 + s : rw.z1 - s);
        const seg = (sa, sb, o) => { const za = zOf(sa), zb = zOf(sb); op.push({ s0: Math.min(za, zb) - pa[1], s1: Math.max(za, zb) - pa[1], ...o }); };
        seg(A.door[0], A.door[1], { y0: 0, y1: DOOR_H, type: 'door', toward: [sd, 0], leaf: 'main' });
        seg(A.kwin[0], A.kwin[1], { y0: WIN.kitchen.sill, y1: WIN.kitchen.sill + WIN.kitchen.h, type: 'window', curtain: [sd, 0] });
        seg(A.bedwin[0], A.bedwin[1], { y0: WIN.bedroom.sill, y1: WIN.bedroom.sill + WIN.bedroom.h, type: 'window', curtain: [sd, 0] });
      });
      wall(g, pa, [XW[sd], edgeZ(Mid, 0, XW[sd])], { t: T_COR, y0, h: HW, mat: M.grayLight, open: op });
    }

    // apartamentos e sacadas
    for (const sd of [-1, 1]) sides[String(sd)].forEach((rw, k) => buildApt(g, f, rw, sd, k, y0, tag));
    setWallSink(null);
  }

  /* ---- um apartamento de 2 QUARTOS (planta em aptplan.js: sem colisões entre móveis, portas e louças) ---- */
  function buildApt(g, f, rw, sd, k, y0, tag) {
    const back = k !== 2, endRow = k !== 1, w = rw.w, l = rw.l, sx = sd, xi = XI[sd];
    const A = aptPlan(w, l), { sw, T, free, TG, JW, sJ0, s0b, s1b, uB0, uWo, ua } = A;
    const n = k * 2 + (sd < 0 ? 1 : 2), apt = `Apto ${String(n).padStart(2, '0')}`;
    const P = (u, s) => [xi + sx * u, back ? rw.z0 + s : rw.z1 - s];
    const dz = back ? 1 : -1;
    const dirW = (du, ds) => [sx * du, dz * ds];
    const rectW = (u0, s0, u1, s1) => { const a = P(u0, s0), b = P(u1, s1); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; };
    const W_ = (a, b, o) => wall(g, a, b, { y0, h: HW, ...o });
    const door = (u0, u1, toward) => ({ s0: u0, s1: u1, y0: 0, y1: DOOR_H, type: 'door', toward });

    // sacada dentro do lote + parede de fundo da sala (gesso algodão egípcio) com porta de correr de vidro
    const zEnd = back ? rw.z0 : rw.z1;
    if (endRow) {
      balcony(g, y0, rw, sd, back, 'Sacada', `${apt} · ${tag}`, f);
      W_([Math.min(xi, rw.xo), zEnd], [Math.max(xi, rw.xo), zEnd], { t: T_COR, mat: M.cotton, open: [{ s0: .35, s1: Math.abs(rw.xo - xi) - .35, y0: 0, y1: 2.35, type: 'glass', curtain: [0, dz] }] });
    }

    // divisória sala × quartos (2 portas 0,72 × 2,10 abrindo para os quartos) e divisória entre os quartos
    W_(P(0, sw), P(free, sw), { t: T, mat: M.wallIn, open: [door(A.qaDoor[0], A.qaDoor[1], dirW(0, 1)), door(A.qbDoor[0], A.qbDoor[1], dirW(0, 1))] });
    W_(P(ua, sw + T / 2), P(ua, l), { t: T, mat: M.wallIn });
    // banheiro recuado dentro da sala (encostado na parede do jardim): 3 paredes, porta na parede sul abrindo para a circulação
    W_(P(uWo, s0b - T / 2), P(free, s0b - T / 2), { t: T, mat: M.wallIn });
    W_(P(uB0 - T / 2, s0b - T), P(uB0 - T / 2, s1b + T), { t: T, mat: M.wallIn });
    W_(P(uWo, s1b + T / 2), P(free, s1b + T / 2), { t: T, mat: M.wallIn, open: [door(A.bathDoor[0] - uWo, A.bathDoor[1] - uWo, dirW(0, 1))] });
    // JARDIM DE INVERNO (0,60 m) ao longo da parede lateral externa: parede com as janelas do QUARTO 2 e do BANHEIRO + fechamento da ponta
    W_(P(free + TG / 2, sJ0), P(free + TG / 2, l), { t: TG, mat: M.cotton, open: [
      { s0: A.qbwin[0] - sJ0, s1: A.qbwin[1] - sJ0, y0: WIN.bedroom.sill, y1: WIN.bedroom.sill + WIN.bedroom.h, type: 'window', curtain: dirW(-1, 0) },
      { s0: A.bwin[0] - sJ0, s1: A.bwin[1] - sJ0, y0: WIN.bath.sill, y1: WIN.bath.sill + WIN.bath.h, type: 'window', maximar: true }] });
    W_(P(free, sJ0), P(w, sJ0), { t: T, mat: M.cotton });

    // pisos
    const polyW = (pts) => pts.map(([u, s]) => P(u, s));
    const zr = (z) => [[z.u0, z.s0], [z.u1, z.s0], [z.u1, z.s1], [z.u0, z.s1]];
    const Z = A.zones, livW = polyW(A.livPoly), qaW = polyW(zr(Z.qa)), qbW = polyW(zr(Z.qb)), bathW = polyW(zr(Z.bath)), jardW = polyW(zr(Z.jard));
    floorPoly(g, livW, y0 + .02, M.porcelain); floorPoly(g, qaW, y0 + .02, M.porcelain); floorPoly(g, qbW, y0 + .02, M.porcelain);
    floorPoly(g, bathW, y0 + .02, M.tileBath); floorPoly(g, jardW, y0 + .02, M.grass);
    // vegetação do jardim de inverno
    for (const s of [sJ0 + .55, (sJ0 + l) / 2, l - .55]) { const pl = F.plant(.55); const [x, z] = P(w - JW / 2, s); pl.position.set(x, y0 + .02, z); g.add(pl); }
    // clarabóia (painel de luz) sobre o jardim
    ceilingPoly(g, jardW, y0 + HW - .002, M.led);

    // ambientes (hover) e áreas: a metragem TOTAL do apto é a mesma da planta de 1 quarto
    const total = A.area.total, label = `${apt} · ${tag} · ${f2(total)} m² úteis`;
    const bb = (r) => ({ cx: (r[0] + r[1]) / 2, cz: (r[2] + r[3]) / 2, w: r[1] - r[0], d: r[3] - r[2] });
    if (f === 1) info.apts.push({ apt, w, l, util: total, liv: A.area.liv, bed: A.area.qa + A.area.qb, qa: A.area.qa, qb: A.area.qb, bath: A.area.bath, jard: A.area.jard, sw, BW: A.BW, BL: A.BL, bedLen: A.bedLen });
    const room = (name, kind, pts, area) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); addRoom({ name, floor: f, ...bb([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]), y: y0 + .06, aptName: label, kind, area, poly: pts }); };
    room('Quarto 1', 'quarto', qaW, A.area.qa); room('Quarto 2', 'quarto', qbW, A.area.qb); room('Banheiro', 'banheiro', bathW, A.area.bath);
    room('Jardim de inverno', 'jardim', jardW, A.area.jard); room('Sala com cozinha integrada', 'sala', livW, A.area.liv);
    regDim(f, P(0, 0), P(w, 0), 0); regDim(f, P(0, l), P(w, l), 0);

    // móveis e louças (posições de aptplan.js)
    for (const it of A.items) {
      const obj = FURN[it.k](it); if (!obj) continue;
      const [x, z] = P(it.u, it.s), [fx, fz] = dirW(...it.face);
      obj.position.set(x, y0 + .02, z); obj.rotation.y = Math.atan2(fx, fz); g.add(obj);
      furn.push({ floor: f, k: it.k, x, z, yaw: obj.rotation.y, lw: it.lw, ld: it.ld, apt });
    }
    { const [x, z] = P(A.rug.u, A.rug.s); const r = F.rug(A.rug.w, A.rug.d, M.fabSage); r.position.set(x, y0 + .02, z); r.rotation.y = Math.atan2(...dirW(0, 1)); g.add(r); }
    // teto de gesso rebaixado com LED (o jardim fica de fora): spots na sala, nos 2 quartos e no banheiro; fita nas bordas
    { const sp = [], gw = Math.max(2, Math.round(w / 1.5)), ns = Math.max(2, Math.round(sw / 1.4));
      for (let i = 0; i < gw; i++) for (let j = 0; j < ns; j++) {
        const u = .7 + (i + .5) * (w - 1.2) / gw, s = .55 + (j + .5) * (sw - .9) / ns;
        if (s > sJ0 - .1 && u > uWo - .35) continue;                                                   // fora do banheiro/jardim
        sp.push(P(u, s));
      }
      for (const z of [Z.qa, Z.qb]) sp.push(P((z.u0 + z.u1) / 2, (z.s0 + z.s1) / 2));
      sp.push(P((Z.bath.u0 + Z.bath.u1) / 2, (Z.bath.s0 + Z.bath.s1) / 2));
      const q = .16, E = (u0, s0, u1, s1) => [...P(u0, s0), ...P(u1, s1)], e = [E(q, q, w - q, q), E(q, q, q, l - q), E(q, l - q, free - q, l - q)];
      drywall(g, y0, polyW([[0, 0], [w, 0], [w, sJ0], [free, sJ0], [free, l], [0, l]]), sp, e); }
  }

  /* ================= ENTRADA (nível 0,00): pátio frontal (recuo de 1,00 m), portão de entrada e medidores ================= */
  {
    const g = floors[0], y0 = 0;
    setWallSink(dimWalls[0]);
    const yard = clipPoly(WORLD_LOT, 0, 1, zB), strip = clipPoly(yard, 0, -1, -(zB - SETBACK));
    floorPoly(g, yard, y0 - .01, M.sidewalk);                                                   // pátio de entrada pavimentado, sem muros laterais
    polyRoom('Recuo frontal de 1,00 m · medidores', 0, strip, y0 + .02, 'Entrada · nível 0,00', 'servico');
    // medidores de água (lado esquerdo) e energia (lado direito) em painéis na divisa lateral, dentro do recuo de 1,00 m
    const side = (sd) => (sd < 0 ? (z) => edgeX(WORLD_LOT, 3, z) : (z) => edgeX(WORLD_LOT, 1, z));
    for (const sd of [-1, 1]) {
      const ex = side(sd), zm = zB - .62, xm = ex(zm) + (sd < 0 ? .32 : -.32), kind = sd < 0 ? matLabelWater : matLabelEnergy;
      const cab = new THREE.Group(); cab.position.set(xm, 0, zm); cab.rotation.y = sd < 0 ? Math.PI / 2 : -Math.PI / 2; g.add(cab);
      box(cab, 0, 1.0, -.07, .95, 2.0, .2, M.grayLight);                                         // pilar do painel
      box(cab, 0, 1.25, .1, .75, .8, .16, M.steel); box(cab, 0, 1.25, .185, .66, .7, .01, M.glass, false);
      for (const mx of [-.2, .2]) { cyl(cab, mx, 1.3, .2, .09, .04, M.white, 16).rotation.x = Math.PI / 2; box(cab, mx, 1.12, .2, .16, .05, .01, kind, false); }
      box(cab, 0, 1.72, .1, .5, .09, .17, kind, false);
      rectRoom(sd < 0 ? 'Medidor de água' : 'Medidor de energia', 0, xm - .4, xm + .4, zm - .4, zm + .4, 1.3, 'Entrada · recuo frontal', 'servico', { kindLabel: sd < 0 ? 'água' : 'energia' });
    }
    // PORTÃO DE ENTRADA moderno, de ponta a ponta do prédio, na divisa do lado de 11 m (só na entrada do condomínio):
    // ripas horizontais pretas, pilares e viga em granito preto, portão social em madeira com LED e plinto de granito
    {
      const A = WORLD_LOT[3], Bp = WORLD_LOT[2], Lg = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), th = Math.atan2(Bp[1] - A[1], Bp[0] - A[0]);
      const G = new THREE.Group(); G.position.set(A[0], 0, A[1] + .12); G.rotation.y = -th; g.add(G);          // x local = ao longo da divisa
      const tc = Math.min(Lg - 1.5, Math.max(1.5, (xc - A[0]) / (Bp[0] - A[0]) * Lg)), HG = 2.35, doorW = 1.3;
      const post = (x, big = false) => { const w = big ? .34 : .22; box(G, x, HG / 2, 0, w, HG, w, M.graniteBlack); if (big) { const lm = box(G, x, HG - .3, -w / 2 - .01, .08, .24, .02, M.led, false); lm.userData.noAO = true; } };
      const slats = (x0, x1) => {                                                                         // painel de ripas horizontais
        const w = x1 - x0, xm = (x0 + x1) / 2;
        box(G, xm, .1, 0, w, .2, .16, M.graniteBlack);                                                    // plinto
        for (let y = .3; y < HG - .12; y += .15) box(G, xm, y, 0, w - .04, .085, .035, M.dark);
        box(G, x0 + .02, HG / 2, 0, .04, HG, .06, M.dark); box(G, x1 - .02, HG / 2, 0, .04, HG, .06, M.dark);
      };
      post(.17, true); post(Lg - .17, true);
      const segs = [[.34, tc - doorW / 2 - .11], [tc + doorW / 2 + .11, Lg - .34]];
      for (const [x0, x1] of segs) {
        const n = Math.max(1, Math.round((x1 - x0) / 3.2)), step = (x1 - x0) / n;
        for (let i = 0; i < n; i++) { slats(x0 + i * step + (i ? .11 : 0), x0 + (i + 1) * step - (i < n - 1 ? .11 : 0)); if (i < n - 1) post(x0 + (i + 1) * step); }
      }
      post(tc - doorW / 2 - .11, true); post(tc + doorW / 2 + .11, true);
      // portão social em madeira com puxador, fechadura digital e LED
      box(G, tc, .1, 0, doorW, .2, .16, M.graniteBlack);
      box(G, tc, (HG + .2) / 2, 0, doorW - .02, HG - .2, .05, M.woodStrip);
      for (let y = .45; y < HG - .1; y += .3) box(G, tc, y, -.03, doorW - .02, .012, .012, M.dark, false);
      box(G, tc + doorW / 2 - .16, 1.05, -.05, .035, .5, .035, M.steel, false); box(G, tc + doorW / 2 - .3, 1.3, -.04, .08, .16, .02, M.dark, false);
      const lg = box(G, tc, HG - .06, -.04, doorW - .1, .03, .02, M.led, false); lg.userData.noAO = true;
      // viga superior contínua e LED
      box(G, Lg / 2, HG + .06, 0, Lg - .2, .12, .24, M.graniteBlack);
      { const lm = box(G, Lg / 2, HG - .02, -.1, Lg - .6, .025, .02, M.led, false); lm.userData.noAO = true; }
      // CERCA ELÉTRICA em cima do portão, de ponta a ponta: hastes isoladas, 5 fios e placas de aviso
      { const yb = HG + .12, fl = Lg - .5, nP = Math.round(fl / 1.0);
        for (let i = 0; i <= nP; i++) { const x = .25 + i * fl / nP; box(G, x, yb + .21, 0, .03, .42, .03, M.dark, false); for (let k = 0; k < 5; k++) cyl(G, x, yb + .06 + k * .075, -.02, .014, .03, M.white, 8).rotation.x = Math.PI / 2; }
        for (let k = 0; k < 5; k++) box(G, Lg / 2, yb + .06 + k * .075, -.045, fl, .006, .006, M.steel, false);
        for (const x of [Lg * .2, Lg * .5, Lg * .8]) { box(G, x, yb + .2, -.07, .34, .17, .01, matSignYellow, false); } }
      // vedação lateral em VIDRO (dos dois lados do portão até a fachada do prédio), com montantes e corrimão pretos
      const glassSides = [];
      for (const sd of [-1, 1]) {
        const ex = sd < 0 ? (z) => edgeX(WORLD_LOT, 3, z) : (z) => edgeX(WORLD_LOT, 1, z), inx = sd < 0 ? .08 : -.08, c0 = sd < 0 ? WORLD_LOT[3] : WORLD_LOT[2];
        const a = [c0[0] + inx, c0[1] + .12], b = [ex(zB) + inx, zB], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
        wall(g, a, b, { t: .03, y0: 0, h: 2.0, mat: M.glass, dim: false });
        wall(g, a, b, { t: .07, y0: 2.0, h: .06, mat: M.dark, dim: false }); wall(g, a, b, { t: .07, y0: 0, h: .08, mat: M.dark, dim: false });
        const n = Math.max(1, Math.round(len / 1.6));
        for (let i = 0; i <= n; i++) box(g, a[0] + ux * len * i / n, 1.0, a[1] + uz * len * i / n, .06, 2.06, .06, M.dark);
        glassSides.push([a, b]);
      }
      info.gate = { a: [A[0], A[1] + .12], b: [Bp[0], Bp[1] + .12], th, len: Lg, tc, doorW, sides: glassSides };
    }
    setWallSink(null);
  }

  /* ================= LOJA SUPREMO VEÍCULOS (cota −5,50 · entrada pela rua do lado de 13 m) ================= */
  {
    const g = lojaG, y0 = LOJA_Y;
    setWallSink(dimWalls[5]);
    const shop = clipPoly(Sw, 0, -1, -(zP + T_ROW / 2));
    slabPoly(g, shop, y0, .2, M.concrete);
    floorPoly(g, shop, y0 + .02, M.tileStore);
    // paredes: laterais (cinza claro), divisória com o térreo, fachada de 13 m em tijolo à vista com vitrines e porta
    for (const [b, e] of [[[lot[3], lot[0], Sw[0], Sw[3]], 0], [[lot[1], lot[2], Sw[2], Sw[1]], 1]]) prism(g, clipPoly(b, 0, -1, -(zP - .1)), y0, HW_L, M.grayLight);
    wall(g, [edgeX(Mid, 3, zP), zP], [edgeX(Mid, 1, zP), zP], { t: .3, y0, h: HW_L, mat: M.grayLight });
    const pa = Mid[0], pb = Mid[1], len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    wall(g, pa, pb, { t: T_END, y0, h: HW_L, mat: M.graniteBlack, open: [
      { s0: .6, s1: len / 2 - 1.0, y0: 0, y1: 3.4, type: 'glass' },
      { s0: len / 2 - .9, s1: len / 2 + .5, y0: 0, y1: 2.5, type: 'door', toward: [0, -1], leaf: 'main' },
      { s0: len / 2 + .6, s1: len - .6, y0: 0, y1: 3.4, type: 'glass' },
    ] });
    const xs = (pa[0] + pb[0]) / 2, dx = pb[0] - pa[0], dz = pb[1] - pa[1], dl = Math.hypot(dx, dz), nOut = [-dz / dl, dx / dl];
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(6.6, .7), signMaterial('loja'));
    sg.position.set(xs + nOut[0] * .02, y0 + 4.05, edgeZ(lot, 0, xs) + nOut[1] * .02); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg);
    for (const sxo of [-6, 6]) sconceAt(g, [xs + sxo, edgeZ(lot, 0, xs + sxo)], nOut, y0 + 2.2);
    polyRoom('Supremo Veículos', 'L', shop, y0 + .06, 'Loja · cota -5,50 m', 'comercial');
    const colors = ['#8b0f12', '#f2f2f0', '#10151c', '#c9ccd2', '#1f3f8f', '#e6b800'];
    let ci = 0; const zf = edgeZ(Sw, 0, xs);
    for (const [dz2, xs2] of [[2.8, [-3.9, 0, 3.9]], [6.4, [-2, 2]]]) for (const x of xs2) carSpots.push({ parent: g, x: xs + x, y: y0 + .02, z: zf - dz2, yaw: (ci % 2 ? .1 : -.1), color: colors[ci++ % 6] });
    // WC + recepção
    const wcx1 = edgeX(Sw, 3, zP + 2.4) + .05, wcx2 = wcx1 + 2.0, wcz0 = zP + T_ROW / 2 + .02, wcz1 = zP + 2.6;
    wall(g, [wcx1, wcz1], [wcx2, wcz1], { t: .1, y0, h: HW, mat: M.wallIn, open: [{ s0: .35, s1: .35 + DOOR_W, y0: 0, y1: DOOR_H, type: 'door', toward: [0, 1] }] });
    wall(g, [wcx2, wcz0], [wcx2, wcz1], { t: .1, y0, h: HW, mat: M.wallIn });
    { const t = F.toilet(); t.position.set(wcx1 + .5, y0, wcz0 + .35); g.add(t); const b = F.basin(); b.position.set(wcx1 + 1.4, y0, wcz0 + .3); g.add(b); }
    rectRoom('WC', 'L', wcx1, wcx2 - .06, wcz0, wcz1 - .06, y0 + .09, 'Loja · cota -5,50 m', 'wc');
    { const d = F.counter(2.2); d.position.set(xs + 4.2, y0, wcz0 + 1.2); d.rotation.y = Math.PI; g.add(d); }
    for (const [x, z] of [[xs - 6.0, zf - 1.0], [xs + 6.0, zf - 1.0]]) { const p = F.plant(1.4); p.position.set(x, y0, z); g.add(p); }
    // forro de gesso branco com LED
    { const sp = []; for (const z of [zf - 2, zf - 5.2, zf - 8.4]) for (const x of [-4.8, -1.6, 1.6, 4.8]) sp.push([xs + x, z]);
      ceilingPoly(g, shop, y0 + 5.0, M.ceilWhite); led(g, sp, [], y0 + 5.0); }
    setWallSink(null);
  }

  /* ================= COBERTURA: ÁREA DE LAZER (telhado de UMA ÁGUA, em zinco preto) ================= */
  {
    const g = roofG, yD = L[4], pr = .18, Sin = shrink(lot, [pr, pr, pr, pr]);
    setWallSink(dimWalls[4]);
    // platibanda: granito preto na fachada de entrada, tijolo no lado da loja, cinza claro nas laterais
    for (let i = 0; i < 4; i++) prism(g, [lot[i], lot[(i + 1) % 4], Sin[(i + 1) % 4], Sin[i]], yD, .95, (i === 2 || i === 0) ? M.graniteBlack : M.grayLight);
    floorPoly(g, Sin, yD + .02, M.tileStore);
    for (const [xa, za, xb, zb] of [[xc + .05, zsI + .3, xc + c / 2, zsI + .3], [xc + .05, zsF, xc + c / 2, zsF], [xc + .05, zsI + .3, xc + .05, zsF], [xc + c / 2, zsI + .3, xc + c / 2, zsF]]) beam(g, [xa, yD + 1.0, za], [xb, yD + 1.0, zb], .05, .05, M.frame, false);
    // telhado de UMA ÁGUA em zinco preto: cai para a rua da loja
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
    const zb0 = zB + 1.2, zq = [0, 1, 2, 3, 4, 5, 6].map((i) => zb0 + .6 + i * 2.15);
    putR(F.counter(1.9, true), zq[0]);
    for (const z of [zq[1] + .5, zq[3], zq[5]]) putR(F.bbq(), z);
    for (const z of [zq[2], zq[4]]) putR(F.counter(1.6), z);
    for (const z of [zq[1] + .5, zq[3], zq[5]]) { const st = F.stool(); st.position.set(rx(z) - 1.1, yD + .02, z - .45); g.add(st); const s2 = F.stool(); s2.position.set(rx(z) - 1.1, yD + .02, z + .45); g.add(s2); }
    for (const z of [zB + 4.5, zB + 9, zB + 13.5]) {                       // mesas e bancos
      const t = F.longTable(2.8); t.position.set(xc - 1.2, yD + .02, z); t.rotation.y = Math.PI / 2; g.add(t);
      for (const sx of [-1, 1]) { const b = F.bench(2.6); b.position.set(xc - 1.2 + sx * .78, yD + .02, z); b.rotation.y = Math.PI / 2; g.add(b); }
    }
    // banheiros (3) no lado esquerdo (portas 0,72 × 2,10)
    {
      const zA = zB + 3.4, xb = bxL(zA) + pr, xf = xb + 1.9;
      wall(g, [xf, zA], [xf, zA + 4.5], { t: .1, y0: yD, h: 2.4, mat: M.wallIn, open: [0, 1, 2].map(i => ({ s0: .4 + i * 1.5, s1: .4 + DOOR_W + i * 1.5, y0: 0, y1: DOOR_H, type: 'door', toward: [1, 0] })), dim: true });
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
    for (const [x, z] of [[bxL(7) + 1.0, 7], [bxR(9) - 1.0, 9.0], [xc - 1, zB + 1.8]]) { const p = F.plant(1.5); p.position.set(x, yD + .02, z); g.add(p); }
    for (const st of stations) if (st.x1 - st.x0 > 3) box(RW, (st.x0 + st.x1) / 2, st.yt - .3, st.z, .35, .05, .35, M.lamp, false);
    setWallSink(null);
    polyRoom('Área de lazer', 4, Sin, yD + .06, 'Cobertura · telhado de zinco preto, uma água', 'lazer');
    rectRoom('Churrasqueiras (3) + pia', 4, rx(zq[0]) - 1.7, rx(zq[0]) + .5, zq[0] - 1, zq[5] + 1, yD + .09, 'Cobertura · lazer', 'churrasqueira');
  }

  /* ================= ENTORNO (referencial do mundo) ================= */
  {
    const g = env;
    // terreno: nível 0,00 até a divisória da loja; desce 5,50 m até a rua do lado de 13 m (sob o prédio, a loja ocupa o buraco)
    const hole = clipPoly(lot, 0, -1, -zP);
    groundStrip(g, -600, zP, -.2, -.2, null);
    groundStrip(g, zP, zF, -.2, LOJA_Y - .2, hole);
    groundStrip(g, zF, 600, LOJA_Y - .2, LOJA_Y - .2, null);
    // duas ruas: da loja (z+, na cota −5,50) e do condomínio (acompanha a divisa inclinada, cota 0,00)
    const edges = [{ a: WORLD_LOT[0], b: WORLD_LOT[1], tag: 'loja' }, { a: WORLD_LOT[3], b: WORLD_LOT[2], tag: 'cond' }];
    for (const e of edges) {
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], dl = Math.hypot(dx, dz);
      const nOut = e.tag === 'loja' ? [-dz / dl, dx / dl] : [dz / dl, -dx / dl];
      const sg = new THREE.Group(); sg.position.set(mx, e.tag === 'loja' ? LOJA_Y : 0, mz); sg.rotation.y = Math.atan2(nOut[0], nOut[1]); g.add(sg); sg.updateMatrixWorld(true);   // +z local = para fora do lote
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

  [lojaG, ...floors, roofG, env].forEach(mergeStatic);
  // preenchimento do corte em planta (poché): duas passadas de stencil (contagem de faces) + uma tampa
  [lojaG, ...floors, roofG].forEach((grp) => {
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
  return { root, floors, roofG, env, B, lojaG };
}
