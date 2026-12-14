import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M } from './mats.js';

/* ====== primitivas com UV em METROS (a textura mantém a escala real em qualquer tamanho) ====== */
const boxCache = new Map();
function boxGeo(sx, sy, sz) {
  const k = `${sx.toFixed(3)},${sy.toFixed(3)},${sz.toFixed(3)}`;
  let g = boxCache.get(k);
  if (g) return g;
  g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv, dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  boxCache.set(k, g); return g;
}
export function box(g, cx, cy, cz, sx, sy, sz, mat, cast = true) {
  const m = new THREE.Mesh(boxGeo(sx, sy, sz), mat);
  m.position.set(cx, cy, cz); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
export function cyl(g, x, y, z, r, h, mat, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
export function sph(g, x, y, z, r, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}
/** viga entre dois pontos 3D */
export function beam(g, p0, p1, sx, sy, mat, cast = true) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(boxGeo(sx, sy, len), mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
/** piso/placa horizontal retangular */
export function floorPlane(g, cx, cz, w, d, y, mat) {
  const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
  const m = new THREE.Mesh(geo, mat); m.position.set(cx, y, cz); m.receiveShadow = true; g.add(m); return m;
}
/** piso/placa horizontal poligonal (pts em [x,z]) */
export function floorPoly(g, pts, y, mat) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ShapeGeometry(sh); geo.rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
  const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; g.add(m); return m;
}
/** forro poligonal (pts [x,z]) voltado para BAIXO: invisível visto de cima (vistas em corte) */
export function ceilingPoly(g, pts, y, mat) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ShapeGeometry(sh); geo.rotateX(Math.PI / 2);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
  const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; m.userData.noAO = true; g.add(m); return m;
}
/** sólido vertical extrudado a partir de um polígono em planta */
export function prism(g, pts, y0, h, mat, cast = true) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y0; m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
export function slabPoly(g, pts, yTop, thick, mat, holes = []) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) {
    const p = new THREE.Path();
    p.moveTo(h.x0, -h.z0); p.lineTo(h.x0, -h.z1); p.lineTo(h.x1, -h.z1); p.lineTo(h.x1, -h.z0); p.closePath(); sh.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = yTop - thick; m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}

/* ====== cortinas: painéis plissados com haste, abertos nas laterais da janela ====== */
function pleatPanel(grp, p, q, yb, yt, n) {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]), nS = Math.max(12, Math.round(len / .02)), pos = [], uv = [], idx = [], waves = Math.max(2, len / .1);
  for (let i = 0; i <= nS; i++) {
    const t = i / nS, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
    const d = .05 * Math.sin(t * waves * Math.PI * 2) * (.65 + .35 * Math.sin(t * 5.1 + 1.3));
    pos.push(x + n[0] * d, yt, z + n[1] * d, x + n[0] * d * 1.25, yb, z + n[1] * d * 1.25);
    uv.push(t * len, yt - yb, t * len, 0);
    if (i < nS) { const b0 = i * 2; idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.curtain); m.receiveShadow = true; grp.add(m);
}
export function curtainSet(grp, A, B, yb, yt, n) {
  const dx = B[0] - A[0], dz = B[1] - A[1];
  pleatPanel(grp, A, [A[0] + dx * .32, A[1] + dz * .32], yb, yt, n);
  pleatPanel(grp, [B[0] - dx * .32, B[1] - dz * .32], B, yb, yt, n);
  beam(grp, [A[0] - dx * .02, yt + .05, A[1] - dz * .02], [B[0] + dx * .02, yt + .05, B[1] + dz * .02], .025, .025, M.steel, false);
}

/* ====== parede reta com aberturas (qualquer ângulo em planta) ====== */
let epsCount = 0;
let wallSink = null;
/** registra cada parede criada (para as cotas): passe um array, ou null para parar */
export const setWallSink = (arr) => { wallSink = arr; };
/** a,b = [x,z]; open: {s0,s1,y0,y1,type:'window'|'glass'|'door'|'void', toward:[dx,dz], curtain:[nx,nz], leaf:'main'|...} (s medido de a para b) */
export function wall(g, a, b, { t = .15, y0, h, mat = M.wall, open = [], dim = true }) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  if (wallSink && dim) wallSink.push({ a: [...a], b: [...b], len, t, y0, h, open: open.filter((o) => o.type !== 'void').map((o) => ({ s0: o.s0, s1: o.s1, type: o.type, y0: o.y0, y1: o.y1, toward: o.toward || null })) });
  const ang = Math.atan2(-uz, ux), ca = Math.cos(ang), sa = Math.sin(ang);
  const sub = new THREE.Group(); sub.position.set(a[0], 0, a[1]); sub.rotation.y = ang; g.add(sub);   // eixo local x = direção da parede
  const toL = (v) => [v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca];                                     // vetor do mundo → local
  const hTop = h - ((epsCount++ % 23) + 1) * .0004;     // topos em alturas ligeiramente diferentes: sem brigas de profundidade
  const piece = (s0, s1, ya, yb, m) => {
    if (s1 - s0 < 1e-3 || yb - ya < 1e-3) return;
    box(sub, (s0 + s1) / 2, y0 + (ya + yb) / 2, 0, s1 - s0, yb - ya, t, m, !m.transparent);
  };
  let s = 0;
  for (const op of [...open].sort((p, r) => p.s0 - r.s0)) {
    piece(s, op.s0, 0, hTop, mat);
    if (op.type !== 'void') { piece(op.s0, op.s1, 0, op.y0, mat); piece(op.s0, op.s1, op.y1, hTop, mat); }
    const sc = (op.s0 + op.s1) / 2, sl = op.s1 - op.s0;
    if (op.type === 'window' || op.type === 'glass') {
      const hh = op.y1 - op.y0, cy = y0 + op.y0 + hh / 2, f = .05;
      box(sub, sc, cy, 0, sl, hh, .04, M.glass, false);
      for (const oy of [-hh / 2, hh / 2]) box(sub, sc, cy + oy, 0, sl, f, f * 1.6, M.frame, false);
      for (const side of [-1, 1]) box(sub, sc + side * sl / 2, cy, 0, f * 1.6, hh, f * 1.6, M.frame, false);
      if (sl > 1.6) box(sub, sc, cy, 0, f, hh, f * 1.6, M.frame, false);
    }
    if (op.curtain && (op.type === 'window' || op.type === 'glass')) {         // cortina do lado de dentro
      const n = toL(op.curtain), off = t / 2 + .08, ext = .1;
      const A = [op.s0 - ext + n[0] * off, n[1] * off], B = [op.s1 + ext + n[0] * off, n[1] * off];
      curtainSet(sub, A, B, y0 + (op.type === 'glass' ? .03 : Math.max(.05, op.y0 - .2)), y0 + op.y1 + .16, n);
    }
    if (op.type === 'door') doorSet(sub, op, y0, t, toL, mat);
    s = op.s1;
  }
  piece(s, len, 0, hTop, mat);
}

/** porta completa: batente (2 umbrais + verga), folha entreaberta com maçaneta e soleira */
function doorSet(sub, op, y0, t, toL, wallMat) {
  const sl = op.s1 - op.s0, hh = op.y1 - op.y0, f = .045;
  const tw = op.toward ? toL(op.toward) : [0, 1];
  const sw = Math.sign(tw[1]) || 1;                                 // lado para onde a folha abre (z local)
  const leafMat = op.leaf === 'main' ? M.doorMain : M.doorWood;
  // batente
  for (const sd of [0, 1]) box(sub, sd ? op.s1 - f / 2 : op.s0 + f / 2, y0 + op.y1 / 2, 0, f, op.y1, t + .03, M.frame, false);
  box(sub, (op.s0 + op.s1) / 2, y0 + op.y1 - f / 2, 0, sl, f, t + .03, M.frame, false);
  box(sub, (op.s0 + op.s1) / 2, y0 + .006, 0, sl - f * 2, .012, t + .02, M.steel, false);   // soleira
  // folha entreaberta (~72°), dobradiça no lado s0
  const ph = 72 * Math.PI / 180, lw = sl - f * 2 - .01, dirx = Math.cos(ph), dirz = sw * Math.sin(ph);
  const hx = op.s0 + f, hz = 0, cx = hx + dirx * lw / 2, cz = hz + dirz * lw / 2;
  const leaf = box(sub, cx, y0 + (op.y1 - .02) / 2, cz, lw, op.y1 - .02, .04, leafMat, true);
  leaf.rotation.y = Math.atan2(-dirz, dirx);
  const hxn = hx + dirx * (lw - .08), hzn = hz + dirz * (lw - .08);
  const knob = box(sub, hxn, y0 + 1.0, hzn + sw * .03 * dirx, .12, .025, .025, M.steel, false); knob.rotation.y = leaf.rotation.y;
}

/* ====== junta tudo por material: poucos desenhos por quadro ====== */
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();            // as malhas voltam ao grupo: bake relativo a ele (o pai pode estar girado)
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const key = o.material.uuid + (o.castShadow ? 'c' : 'n');
    let b = buckets.get(key);
    if (!b) { b = { mat: o.material, cast: o.castShadow, geos: [] }; buckets.set(key, b); }
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    b.geos.push(geo);
  });
  group.clear();
  for (const b of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(b.geos, false), b.mat);
    m.castShadow = b.cast; m.receiveShadow = true; m.userData.noAO = !!b.mat.userData.noAO;
    group.add(m);
    b.geos.forEach(g => g.dispose());
  }
}
