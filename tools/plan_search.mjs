// Busca o ângulo do referencial, a posição do corredor e as 3 fileiras de cada lateral
// que maximizam a MENOR área entre os 6 apartamentos (retângulos dentro do lote da matrícula).
// uso: node tools/plan_search.mjs
import { WORLD_LOT, shrink, evalSide, T_GUARD, T_EXT, C_W } from '../src/layout.js';
const rad = Math.PI / 180;
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function frameS(phiDeg) {
  const th = -phiDeg * rad, c = Math.cos(th), s = Math.sin(th);
  const loc = WORLD_LOT.map(([x, z]) => [x * c - z * s, x * s + z * c]);
  return shrink(loc, [T_GUARD, T_EXT, T_GUARD, T_EXT]);
}
function searchSide(S, side, xc, n = 3) {
  const zs = S.map((p) => p[1]), zmin = Math.min(...zs), zmax = Math.max(...zs);
  const score = (v) => { const r = evalSide(S, side, xc, v[0], v.slice(1), +(process.env.MINW || 3), +(process.env.MINL || 6.2)); return r && r.every((q) => q.l / q.w <= +(process.env.MAXAR || 9)) ? Math.min(...r.map((q) => q.area)) : -1; };
  let best = null, bs = -1;
  for (let i = 0; i < 9000; i++) {
    const v = [zmin + rnd() * 13, ...Array.from({ length: n }, () => (+(process.env.MINL || 6.2)) + rnd() * 4.5)];
    if (v.reduce((a, b) => a + b, 0) + .4 * n > zmax + 2) continue;
    const s = score(v); if (s > bs) { bs = s; best = v; }
  }
  if (!best) return null;
  for (let step = .6; step > .004; step *= .93) for (let j = 0; j < 40; j++) {
    const v = best.map((x) => x + (rnd() - .5) * step * 2), s = score(v); if (s > bs) { bs = s; best = v; }
  }
  return { v: best, s: bs };
}
const res = [];
for (let phi = +(process.env.P0 || -20); phi <= +(process.env.P1 || 8); phi += +(process.env.PS || 4)) {
  const S = frameS(phi), xs = S.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
  for (let xc = x0 + 3; xc <= x1 - 3; xc += +(process.env.XS || 1)) {
    const NL = +(process.env.NL || 3), NR = +(process.env.NR || 3);
    const L = searchSide(S, -1, xc, NL), R = searchSide(S, 1, xc, NR);
    if (L && R) res.push({ phi, xc: +xc.toFixed(2), min: Math.min(L.s, R.s), L, R });
  }
}
res.sort((a, b) => b.min - a.min);
for (const r of res.slice(0, 8)) console.log(r.phi, r.xc, r.min.toFixed(2), r.L.v.map((x) => x.toFixed(2)).join(','), '|', r.R.v.map((x) => x.toFixed(2)).join(','), r.L.s.toFixed(1), r.R.s.toFixed(1));
console.log(JSON.stringify(res[0]));
