import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { M, COARSE } from './mats.js';
import { box, cyl, sph } from './geo.js';

/* Todos os móveis "olham" para +z e têm a origem no centro da base.
   Estética de família do Revit: formas limpas, cantos arredondados, proporções reais (sem textura pesada). */

const rbCache = new Map();
/** caixa de cantos arredondados (raio r); cast = projeta sombra */
function rbox(g, x, y, z, sx, sy, sz, mat, r = .03, cast = true) {
  r = Math.min(r, sx / 2 - .001, sy / 2 - .001, sz / 2 - .001);
  const k = `${sx.toFixed(3)},${sy.toFixed(3)},${sz.toFixed(3)},${r.toFixed(3)}`;
  let geo = rbCache.get(k);
  if (!geo) { geo = new RoundedBoxGeometry(sx, sy, sz, COARSE ? 1 : 2, r); rbCache.set(k, geo); }
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
/** elipsoide (esfera achatada) para louças sanitárias */
function ell(g, x, y, z, rx, ry, rz, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, COARSE ? 14 : 24, COARSE ? 10 : 16), mat); m.scale.set(rx, ry, rz); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
const horiz = (m, axis = 'z') => { m.rotation[axis] = Math.PI / 2; return m; };

export function bed() {
  const g = new THREE.Group();
  box(g, 0, .09, 0, 1.5, .14, 1.98, M.black);                                    // base recuada (sombra)
  rbox(g, 0, .26, 0, 1.58, .2, 2.04, M.furnWood, .02);                           // estrado
  rbox(g, 0, .45, .02, 1.5, .22, 1.96, M.fabWhite, .07);                         // colchão
  rbox(g, 0, .53, .35, 1.54, .1, 1.3, M.fabTerra, .045);                         // edredom
  rbox(g, 0, .58, -.3, 1.5, .08, .24, M.cream, .035);                            // dobra do lençol
  for (const sx of [-1, 1]) rbox(g, sx * .38, .63, -.76, .66, .15, .42, M.cream, .07);   // travesseiros
  rbox(g, 0, .85, -1.05, 1.66, 1.0, .1, M.fabSage, .045);                        // cabeceira estofada
  return g;
}
export function nightstand() {
  const g = new THREE.Group();
  rbox(g, 0, .27, 0, .44, .5, .4, M.white, .018);
  box(g, 0, .36, .201, .36, .01, .005, M.black, false); box(g, 0, .2, .201, .36, .01, .005, M.black, false);
  rbox(g, 0, .5, .21, .1, .014, .014, M.steel, .005, false);
  cyl(g, 0, .56, 0, .04, .12, M.black, 12); cyl(g, 0, .72, 0, .1, .2, M.cream, 16);
  return g;
}
export function wardrobe(w = 1.3) {
  const g = new THREE.Group();
  rbox(g, 0, 1.03, 0, w, 2.06, .58, M.sage, .012);
  box(g, 0, 1.03, .292, .008, 1.96, .004, M.black, false);
  for (const sx of [-1, 1]) rbox(g, sx * .06, 1.0, .3, .014, .5, .014, M.steel, .005, false);
  return g;
}
export function sofa(w = 2.0) {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, sx * (w / 2 - .12), .05, sz * .34, .025, .1, M.black, 8);
  rbox(g, 0, .22, 0, w, .24, .92, M.sofa, .05);                                  // base
  const n = Math.max(2, Math.round((w - .4) / .62)), cw = (w - .4) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + .2 + cw * (i + .5);
    rbox(g, x, .42, .08, cw - .01, .16, .66, M.sofa, .06);                       // almofada do assento
    const b = rbox(g, x, .68, -.3, cw - .01, .4, .22, M.sofa, .07); b.rotation.x = -.14;   // encosto
  }
  for (const sx of [-1, 1]) rbox(g, sx * (w / 2 - .1), .45, 0, .2, .46, .92, M.sofa, .07);   // braços
  const p1 = rbox(g, -w / 4, .6, -.1, .4, .36, .12, M.fabTerra, .05); p1.rotation.set(-.2, .25, 0);
  const p2 = rbox(g, w / 4, .6, -.1, .4, .36, .12, M.fabSage, .05); p2.rotation.set(-.2, -.2, 0);
  return g;
}
export function tvUnit(w = 1.4) {
  const g = new THREE.Group();
  rbox(g, 0, .3, 0, w, .38, .38, M.white, .02);
  box(g, 0, .3, .192, w - .06, .01, .004, M.black, false);
  rbox(g, 0, 1.12, -.1, w * .72, .46, .035, M.black, .012);                      // TV
  rbox(g, 0, .55, -.1, .3, .015, .16, M.black, .006);                            // base do televisor
  cyl(g, 0, .72, -.1, .02, .34, M.black, 8);
  return g;
}
export function table(w = 1.0, d = .8, chairs = true) {
  const g = new THREE.Group();
  rbox(g, 0, .74, 0, w, .04, d, M.white, .015);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, sx * (w / 2 - .06), .36, sz * (d / 2 - .06), .02, .72, M.steel, 8);
  if (chairs) for (const sx of [-1, 1]) { rbox(g, sx * (w / 2 + .2), .45, 0, .4, .04, .4, M.cream, .02); rbox(g, sx * (w / 2 + .38), .7, 0, .04, .4, .4, M.cream, .02); for (const sz of [-1, 1]) cyl(g, sx * (w / 2 + .2), .22, sz * .17, .015, .44, M.black, 6); }
  return g;
}
export function coffeeTable() {
  const g = new THREE.Group();
  rbox(g, 0, .4, 0, .9, .04, .55, M.white, .02);
  rbox(g, 0, .14, 0, .8, .02, .45, M.furnWood, .008);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, sx * .4, .19, sz * .24, .016, .38, M.steel, 8);
  return g;
}
export function kitchen(len = 1.5) {
  const g = new THREE.Group();
  box(g, 0, .06, -.02, len - .04, .12, .52, M.black, false);                      // rodapé
  rbox(g, 0, .49, 0, len, .76, .58, M.sage, .012);                               // gabinete
  rbox(g, 0, .89, .01, len + .02, .04, .62, M.white, .012);                      // bancada
  for (let i = 1; i < Math.round(len / .5); i++) box(g, -len / 2 + i * len / Math.round(len / .5), .49, .292, .006, .7, .004, M.black, false);
  rbox(g, -len / 4, .905, .01, .44, .012, .36, M.steel, .006, false);            // cuba
  cyl(g, -len / 4, 1.0, -.2, .016, .22, M.steel, 8); horiz(cyl(g, -len / 4, 1.1, -.12, .012, .16, M.steel, 8), 'x');   // torneira
  rbox(g, len / 4, .912, .01, .5, .012, .44, M.black, .006, false);              // cooktop
  for (const [x, z] of [[-.12, -.1], [-.12, .1], [.12, -.1], [.12, .1]]) cyl(g, len / 4 + x, .92, .01 + z, .06, .006, M.grey, 18);
  rbox(g, 0, 1.78, -.13, len, .72, .34, M.sage, .012);                           // armário alto
  for (let i = 1; i < Math.round(len / .5); i++) box(g, -len / 2 + i * len / Math.round(len / .5), 1.78, .043, .006, .66, .004, M.black, false);
  return g;
}
export function fridge() {
  const g = new THREE.Group();
  rbox(g, 0, .88, 0, .64, 1.76, .66, M.steel, .035);
  box(g, 0, 1.15, .332, .6, .008, .004, M.black, false);                         // divisão freezer/geladeira
  for (const y of [1.45, .82]) rbox(g, .24, y, .35, .02, .42, .03, M.grey, .01, false);
  return g;
}
export function washer() {
  const g = new THREE.Group();
  rbox(g, 0, .43, 0, .6, .86, .6, M.white, .035);
  horiz(cyl(g, 0, .42, .31, .21, .03, M.grey, 24), 'x'); horiz(cyl(g, 0, .42, .32, .16, .02, M.black, 24), 'x');
  rbox(g, 0, .78, .31, .5, .08, .02, M.black, .01, false);
  return g;
}
export function tank() { const g = new THREE.Group(); rbox(g, 0, .42, 0, .55, .84, .55, M.white, .04); rbox(g, 0, .86, 0, .55, .04, .55, M.steel, .015); return g; }
export function toilet() {
  const g = new THREE.Group();
  cyl(g, 0, .14, .06, .1, .28, M.white, 16);                                     // pedestal
  ell(g, 0, .38, .1, .2, .1, .3, M.white);                                       // bacia
  ell(g, 0, .435, .1, .17, .02, .26, M.cream);                                   // assento
  rbox(g, 0, .62, -.2, .38, .46, .17, M.white, .035);                            // caixa acoplada
  rbox(g, 0, .87, -.2, .4, .03, .19, M.white, .012);
  cyl(g, .12, .9, -.2, .018, .02, M.steel, 8);                                   // botão
  return g;
}
export function basin() {
  const g = new THREE.Group();
  ell(g, 0, .84, 0, .27, .075, .2, M.white);                                     // cuba
  rbox(g, 0, .74, -.12, .1, .16, .06, M.white, .02);                             // sifão/coluna
  cyl(g, 0, .38, -.12, .05, .74, M.white, 14);
  cyl(g, 0, .96, -.14, .014, .12, M.steel, 8); horiz(cyl(g, 0, 1.01, -.08, .011, .13, M.steel, 8), 'x').rotation.x = Math.PI / 2;
  return g;
}
export function shower(w = .8) {
  const g = new THREE.Group();
  rbox(g, 0, .035, 0, w, .07, w, M.white, .02);
  box(g, 0, 1.03, w / 2 - .02, w, 1.96, .015, M.glass, false);
  rbox(g, 0, .04, w / 2 - .02, w, .035, .03, M.steel, .01, false);
  cyl(g, 0, 2.0, -w / 2 + .1, .09, .02, M.steel, 20); cyl(g, 0, 1.55, -w / 2 + .03, .012, 1.0, M.steel, 8);
  return g;
}
export function rug(w, d, mat) { const g = new THREE.Group(); rbox(g, 0, .012, 0, w, .024, d, mat, .01, false); return g; }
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
