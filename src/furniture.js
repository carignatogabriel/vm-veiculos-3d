import * as THREE from 'three';
import { M, COARSE } from './mats.js';
import { box, cyl, sph } from './geo.js';

/* Todos os móveis "olham" para +z e têm a origem no centro da base. */

export function bed() {
  const g = new THREE.Group();
  box(g, 0, .17, 0, 1.5, .3, 2.0, M.furnWood);
  box(g, 0, .38, .02, 1.42, .22, 1.94, M.fabWhite);
  box(g, 0, .5, .45, 1.44, .1, 1.1, M.fabTerra);
  box(g, -.36, .55, -.76, .5, .13, .32, M.cream); box(g, .36, .55, -.76, .5, .13, .32, M.cream);
  box(g, 0, .6, -1.02, 1.56, 1.05, .08, M.furnWood);
  return g;
}
export function nightstand() { const g = new THREE.Group(); box(g, 0, .25, 0, .42, .5, .4, M.furnWood); box(g, 0, .6, 0, .12, .2, .12, M.cream); cyl(g, 0, .74, 0, .09, .05, M.lamp, 12); return g; }
export function wardrobe(w = 1.3) { const g = new THREE.Group(); box(g, 0, 1.0, 0, w, 2.0, .55, M.sage); box(g, 0, 1.0, .28, .02, 1.9, .01, M.black, false); return g; }
export function sofa(w = 2.0) {
  const g = new THREE.Group();
  box(g, 0, .22, 0, w, .44, .9, M.sofa);
  box(g, 0, .62, -.37, w, .52, .2, M.sofa);
  box(g, -w / 2 + .1, .4, 0, .2, .42, .9, M.sofa); box(g, w / 2 - .1, .4, 0, .2, .42, .9, M.sofa);
  box(g, -w / 4, .52, -.14, .55, .34, .12, M.fabTerra); box(g, w / 4, .52, -.14, .55, .34, .12, M.fabSage);
  return g;
}
export function tvUnit(w = 1.4) { const g = new THREE.Group(); box(g, 0, .25, 0, w, .5, .38, M.furnWood); box(g, 0, .88, -.1, w * .72, .58, .04, M.black); return g; }
export function table(w = 1.0, d = .8, chairs = true) {
  const g = new THREE.Group();
  box(g, 0, .74, 0, w, .05, d, M.furnWood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, sx * (w / 2 - .06), .36, sz * (d / 2 - .06), .06, .72, .06, M.black);
  if (chairs) for (const sx of [-1, 1]) { box(g, sx * (w / 2 + .14), .24, 0, .4, .04, .4, M.cream); box(g, sx * (w / 2 + .3), .5, 0, .04, .5, .4, M.cream); box(g, sx * (w / 2 + .14), .12, 0, .05, .24, .05, M.black); }
  return g;
}
export function coffeeTable() { const g = new THREE.Group(); box(g, 0, .38, 0, .9, .05, .55, M.furnWood); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, sx * .38, .18, sz * .22, .05, .36, .05, M.black); return g; }
export function kitchen(len = 1.5) {
  const g = new THREE.Group();
  box(g, 0, .45, 0, len, .9, .6, M.sage);
  box(g, 0, .92, 0, len + .02, .04, .64, M.white);
  box(g, -len / 4, .94, 0, .42, .03, .36, M.steel);
  for (const [x, z] of [[.18, -.12], [.18, .12], [.42, -.12], [.42, .12]]) cyl(g, x, .945, z, .07, .015, M.black, 16);
  box(g, 0, 1.78, -.18, len, .7, .32, M.sage);
  return g;
}
export function fridge() { const g = new THREE.Group(); box(g, 0, .85, 0, .62, 1.7, .64, M.steel); box(g, .22, 1.0, .33, .02, .5, .02, M.black, false); return g; }
export function washer() {
  const g = new THREE.Group();
  box(g, 0, .42, 0, .6, .84, .6, M.white);
  const d = cyl(g, 0, .45, .31, .21, .04, M.grey, 20); d.rotation.x = Math.PI / 2;
  return g;
}
export function tank() { const g = new THREE.Group(); box(g, 0, .42, 0, .55, .84, .55, M.white); box(g, 0, .86, 0, .55, .04, .55, M.steel); return g; }
export function toilet() { const g = new THREE.Group(); box(g, 0, .2, 0, .38, .4, .5, M.white); box(g, 0, .55, -.28, .4, .35, .16, M.white); return g; }
export function basin() { const g = new THREE.Group(); box(g, 0, .8, 0, .5, .1, .4, M.white); box(g, 0, .4, -.05, .12, .8, .12, M.white); box(g, 0, .92, -.12, .04, .12, .04, M.steel, false); return g; }
export function shower(w = .8) { const g = new THREE.Group(); box(g, 0, .04, 0, w, .08, w, M.white); box(g, 0, 1.0, w / 2 - .02, w, 2.0, .03, M.glass, false); cyl(g, 0, 2.0, -w / 2 + .1, .08, .03, M.steel, 12); return g; }
export function rug(w, d, mat) { const g = new THREE.Group(); box(g, 0, .01, 0, w, .02, d, mat, false); return g; }
/* ---------- vegetação: tronco com casca real + copa de cartões de folhas (alpha) ---------- */
const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
let treeSeed = 7;
/** cartões de folhas numa casca elipsoidal; normais "de volume" dão sombreamento suave */
function leafCards(g, c, rad, count, size, mat, r) {
  const pos = [], nor = [], uv = [], idx = [], V = THREE.Vector3;
  for (let i = 0; i < count; i++) {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u), k = .5 + .5 * Math.cbrt(r());
    const dx = s * Math.cos(th) * k, dy = u * k * (u < 0 ? .72 : 1), dz = s * Math.sin(th) * k;
    const p = new V(c[0] + dx * rad[0], c[1] + dy * rad[1], c[2] + dz * rad[2]);
    const soft = new V(dx, dy * .9 + .25, dz).normalize();
    const n = soft.clone().add(new V(r() - .5, r() - .5, r() - .5).multiplyScalar(.9)).normalize();
    const t0 = new V().crossVectors(n, Math.abs(n.y) > .9 ? new V(1, 0, 0) : new V(0, 1, 0)).normalize(), b0 = new V().crossVectors(n, t0);
    const ang = r() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
    const t = t0.clone().multiplyScalar(ca).addScaledVector(b0, sa), b = b0.clone().multiplyScalar(ca).addScaledVector(t0, -sa);
    const h = size * (.7 + .6 * r()) / 2, base = pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = p.clone().addScaledVector(t, sx * h).addScaledVector(b, sy * h); pos.push(q.x, q.y, q.z); nor.push(soft.x, soft.y, soft.z);
      uv.push((sx + 1) / 2, (sy + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; g.add(m);
}
/** tronco/galho afilado entre dois pontos, UV em metros para a casca manter a escala */
function taper(g, p0, p1, r0, r1, mat = M.bark, seg = 10) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), d = b.clone().sub(a), len = d.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r0 * 1.2, uv.getY(i) * len);
  const m = new THREE.Mesh(geo, mat); m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; m.receiveShadow = true; g.add(m);
}
export function tree(h = 4) {
  const g = new THREE.Group(), r = rngOf(treeSeed += 17), lean = (r() - .5) * .35;
  taper(g, [0, -.02, 0], [lean * .4, h * .3, 0], h * .042, h * .03);
  taper(g, [lean * .4, h * .3, 0], [lean, h * .66, 0], h * .03, h * .017);
  taper(g, [0, -.02, 0], [0, .3, 0], h * .06, h * .042, M.bark, 12);
  const cy = h * .8, rx = h * .42, ry = h * .34;
  for (let i = 0; i < 6; i++) {
    const ang = i * 1.05 + r(), rr = rx * (.45 + r() * .35), y0 = h * (.5 + r() * .16);
    taper(g, [lean, y0, 0], [lean + Math.cos(ang) * rr, cy + (r() - .3) * ry * .7, Math.sin(ang) * rr], h * .016, h * .006, M.bark, 6);
  }
  const N = COARSE ? 150 : 320, size = h * .12;
  leafCards(g, [lean, cy, 0], [rx, ry, rx], Math.round(N * .6), size, M.leafCard, r);
  leafCards(g, [lean, cy - ry * .1, 0], [rx * .92, ry * .9, rx * .92], Math.round(N * .4), size, M.leafCardDark, r);
  leafCards(g, [lean + rx * .45, cy - ry * .25, rx * .2], [rx * .5, ry * .5, rx * .5], Math.round(N * .2), size * .9, M.leafCard, r);
  return g;
}
export function plant(s = 1) {
  const g = new THREE.Group(), r = rngOf(treeSeed += 13);
  taper(g, [0, 0, 0], [0, .4 * s, 0], .13 * s, .17 * s, M.pot, 18);
  cyl(g, 0, .39 * s, 0, .155 * s, .02, M.soil, 16);
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), l = (.35 + r() * .3) * s; taper(g, [0, .4 * s, 0], [Math.cos(a) * .1 * s, .4 * s + l, Math.sin(a) * .1 * s], .01 * s, .005 * s, M.bark, 4); }
  leafCards(g, [0, .78 * s, 0], [.3 * s, .32 * s, .3 * s], COARSE ? 26 : 52, .26 * s, M.leafCard, r);
  leafCards(g, [0, .7 * s, 0], [.24 * s, .26 * s, .24 * s], COARSE ? 14 : 28, .24 * s, M.leafCardDark, r);
  return g;
}

/* ---------- carro: carroceria moldada por perfil lateral + chanfro ---------- */
function profileMesh(pts, width, mat, bevel = .07) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -(width - bevel * 2) / 2); geo.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
export function car(color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: .22, metalness: .65, envMapIntensity: 1.5 });
  // perfil (z = comprimento, +z = frente; y = altura)
  const body = [[-2.15, .34], [2.15, .34], [2.22, .52], [2.1, .78], [1.0, .9], [-1.9, .92], [-2.2, .74]];
  g.add(profileMesh(body, 1.78, paint));
  const cabin = [[.95, .9], [.22, 1.36], [-.95, 1.36], [-1.6, .9]];
  g.add(profileMesh(cabin, 1.56, M.carGlass, .04));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, .035, 1.2), paint); roof.position.set(0, 1.385, -.37); roof.castShadow = true; g.add(roof);
  for (const sx of [-1, 1]) for (const sz of [-1.38, 1.34]) {
    const w = cyl(g, sx * .87, .32, sz, .32, .24, M.tire, 18); w.rotation.z = Math.PI / 2;
    const r = cyl(g, sx * .99, .32, sz, .19, .04, M.steel, 14); r.rotation.z = Math.PI / 2;
  }
  const head = new THREE.MeshStandardMaterial({ color: '#fff6d0', emissive: '#fff0a0', emissiveIntensity: .9, roughness: .2 });
  const tail = new THREE.MeshStandardMaterial({ color: '#a01818', emissive: '#d02020', emissiveIntensity: .7, roughness: .3 });
  for (const sx of [-1, 1]) { box(g, sx * .62, .68, 2.2, .36, .13, .05, head, false); box(g, sx * .62, .7, -2.2, .4, .12, .05, tail, false); }
  box(g, 0, .38, 2.24, 1.1, .16, .05, M.black, false);
  return g;
}

/* ---------- área de lazer ---------- */
export function bbq() {
  const g = new THREE.Group();
  box(g, 0, .45, 0, 1.15, .9, .7, M.brick);
  box(g, 0, .93, 0, 1.2, .06, .75, M.steel);
  box(g, 0, .98, .02, .8, .04, .5, M.black);                       // carvão
  for (let i = -3; i <= 3; i++) box(g, i * .11, 1.02, .02, .02, .02, .5, M.steel, false);   // grelha
  box(g, 0, 1.75, -.14, .95, .6, .45, M.brick);                    // coifa
  box(g, 0, 2.55, -.18, .32, 1.1, .32, M.brick);                   // chaminé
  return g;
}
export function counter(len = 1.6, sink = false) {
  const g = new THREE.Group();
  box(g, 0, .45, 0, len, .9, .62, M.furnWood);
  box(g, 0, .92, 0, len + .02, .045, .66, M.grey);
  if (sink) { box(g, 0, .93, 0, .6, .03, .38, M.steel); box(g, 0, 1.08, -.2, .04, .3, .04, M.steel, false); box(g, 0, 1.22, -.12, .04, .04, .2, M.steel, false); }
  return g;
}
export function bench(len = 2.4) { const g = new THREE.Group(); box(g, 0, .45, 0, len, .06, .34, M.furnWood); box(g, -len / 2 + .2, .22, 0, .06, .44, .3, M.black); box(g, len / 2 - .2, .22, 0, .06, .44, .3, M.black); return g; }
export function longTable(len = 2.6) { const g = new THREE.Group(); box(g, 0, .76, 0, len, .06, .9, M.furnWood); box(g, -len / 2 + .2, .38, 0, .08, .76, .8, M.black); box(g, len / 2 - .2, .38, 0, .08, .76, .8, M.black); return g; }
export function stool() { const g = new THREE.Group(); cyl(g, 0, .6, 0, .16, .05, M.furnWood, 14); cyl(g, 0, .3, 0, .03, .6, M.steel, 8); return g; }
export function mailboxes() { const g = new THREE.Group(); box(g, 0, 1.1, 0, 1.6, .9, .2, M.steel); for (let i = 0; i < 6; i++) box(g, -.62 + (i % 3) * .62, .95 + Math.floor(i / 3) * .4, .11, .5, .3, .01, M.black, false); return g; }
