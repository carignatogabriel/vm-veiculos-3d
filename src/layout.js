/* ================================================================
   layout.js — geometria PURA (sem three.js, sem DOM): serve ao modelo 3D (build.js),
   ao script de busca (tools/plan_search.mjs) e às plantas em PDF (dados exportados em JSON).

   TERRENO — matrícula nº 67.124 (17º Oficial de Registro de Imóveis de São Paulo):
   frente 15,00 m · lado direito 25,07 m · lado esquerdo 21,85 m · fundos 11,00 m · área 275,00 m².
   Com esses quatro lados e a área, o quadrilátero é único (não é um trapézio com lados paralelos).
   ================================================================ */
const rad = Math.PI / 180;
export const DEED = { frente: 15.0, direito: 25.07, esquerdo: 21.85, fundos: 11.0, area: 275.0 };

/* ---------- 1. quadrilátero da matrícula em (u,v): u ao longo da frente (rua da loja), v para dentro do lote ----------
   Visto da rua, o lado ESQUERDO é o "lado direito de quem do imóvel olha para a rua" da matrícula (25,07 m). */
function quad(deg) {
  const th = deg * rad, a = DEED.direito, b = DEED.esquerdo;
  const BL = [a * Math.cos(th), a * Math.sin(th)], FR = [DEED.frente, 0];
  const dx = FR[0] - BL[0], dy = FR[1] - BL[1], d = Math.hypot(dx, dy);
  const t = (DEED.fundos ** 2 - b ** 2 + d ** 2) / (2 * d), h2 = DEED.fundos ** 2 - t * t;
  if (h2 < 0) return null;
  const h = Math.sqrt(h2), ex = dx / d, ey = dy / d, nx = -ey, ny = ex;
  const BR = [BL[0] + t * ex + h * nx, BL[1] + t * ey + h * ny];
  return [[0, 0], FR, BR, BL];                                   // FL, FR, BR, BL
}
const polyArea = (P) => Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
function solveQuad() {
  let lo = 90, hi = 100;                                         // a área cruza 275 m² entre 90° e 100°
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; (polyArea(quad(m)) - DEED.area) * (polyArea(quad(lo)) - DEED.area) > 0 ? (lo = m) : (hi = m); }
  return quad((lo + hi) / 2);
}
const UV = solveQuad();                                          // [FL, FR, BR, BL]
const centroid = (P) => {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
  return [cx / (3 * A), cy / (3 * A)];
};
const CEN = centroid(UV);
/** mundo: x ao longo da rua da loja (+z = rua da loja), centro de gravidade do lote na origem */
export const WORLD_LOT = UV.map(([u, v]) => [u - CEN[0], CEN[1] - v]);          // FL, FR, BR, BL  (x,z)
export const LOT_AREA = polyArea(WORLD_LOT);
export const LOT_SIDES = { frente: DEED.frente, direito: DEED.direito, esquerdo: DEED.esquerdo, fundos: DEED.fundos };

/* ---------- 2. referencial do prédio: girado para alinhar o corredor com as divisas laterais ---------- */
export const PHI_DEG = -8;                       // escolhido pela busca (tools/plan_search.mjs)
export const THETA = -PHI_DEG * rad;             // rotation.y do grupo do prédio
const cT = Math.cos(THETA), sT = Math.sin(THETA);
export const toLocal = ([x, z]) => [x * cT - z * sT, x * sT + z * cT];
export const toWorld = ([x, z]) => [x * cT + z * sT, -x * sT + z * cT];
export const LOCAL_LOT = WORLD_LOT.map(toLocal);                                  // FL, FR, BR, BL  (z local + = rua da loja)

/* ---------- 3. geometria 2D auxiliar ---------- */
const orient = (P) => Math.sign(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0));
/** recua cada aresta para dentro: t = [frente, direita, fundos, esquerda] (arestas FL→FR, FR→BR, BR→BL, BL→FL) */
export function shrink(P, t) {
  const s = orient(P), n = P.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const nx = (s > 0 ? -dz : dz) / L, nz = (s > 0 ? dx : -dx) / L;                 // normal para dentro
    lines.push({ p: [a[0] + nx * t[i], a[1] + nz * t[i]], d: [dx / L, dz / L] });
  }
  return P.map((_, i) => {                                                          // vértice i = interseção das arestas i-1 e i
    const A = lines[(i + n - 1) % n], B = lines[i], det = A.d[0] * (-B.d[1]) - A.d[1] * (-B.d[0]);
    const rx = B.p[0] - A.p[0], rz = B.p[1] - A.p[1], k = (rx * (-B.d[1]) - rz * (-B.d[0])) / det;
    return [A.p[0] + A.d[0] * k, A.p[1] + A.d[1] * k];
  });
}
export function inside(P, p, eps = 1e-6) {
  const s = orient(P);
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    if (s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < -eps) return false;
  }
  return true;
}
/** z da aresta (índice) no x dado (arestas 0 = frente, 2 = fundos) */
export function edgeZ(P, i, x) { const a = P[i], b = P[(i + 1) % P.length]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
/** x da aresta lateral (1 = direita, 3 = esquerda) no z dado */
export function edgeX(P, i, z) { const a = P[i], b = P[(i + 1) % P.length]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); }

/* ---------- 4. parâmetros do projeto ---------- */
export const C_W = 1.9;          // corredor (livre)
export const T_COR = .15;        // parede apto × corredor
export const T_ROW = .2;         // parede entre apartamentos da mesma lateral
export const T_EXT = .25;        // paredes externas laterais
export const T_END = .25;        // paredes das fachadas (térreo e cabeceira do corredor)
export const T_GUARD = .1;       // guarda-corpo / platibanda da sacada
export const BD = 1.3;           // profundidade mínima das sacadas (DENTRO do lote: nunca sobre a calçada)
export const STAIR_LEN = 3.3;
export const MIN_W = 3.0, MIN_L = 6.2;

/* resultado da busca (tools/plan_search.mjs): posição do eixo do corredor e as três fileiras de cada lateral */
export const PLAN = {            // 4 apartamentos por andar (2 fileiras por lateral): 6 não cabem com área digna
  xc: -0.67,
  left: { za: -8.06, l: [8.57, 7.65] },
  right: { za: -6.89, l: [8.67, 7.26] },
};

/** polígono interno (recuado das paredes) usado para testar se um retângulo cabe no lote */
export const innerPoly = () => shrink(LOCAL_LOT, [T_GUARD, T_EXT, T_GUARD, T_EXT]);

/** largura máxima de um apartamento: retângulo [xi → xi+side*w] × [zlo, zhi] dentro do polígono (ou -1) */
export function maxWidth(S, side, xi, zlo, zhi) {
  const ok = (w) => [[xi, zlo], [xi, zhi], [xi + side * w, zlo], [xi + side * w, zhi]].every((p) => inside(S, p));
  if (!ok(0.5)) return -1;
  let lo = .5, hi = 14;
  if (ok(hi)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; ok(m) ? (lo = m) : (hi = m); }
  return lo;
}
/** avalia uma lateral: za = início da 1ª fileira (sem sacada), l = comprimentos. Retorna as fileiras ou null */
export function evalSide(S, side, xc, za, l, minW = MIN_W, minL = MIN_L) {
  const xi = xc + side * (C_W / 2 + T_COR), n = l.length;
  const rows = []; let z = za;
  for (let k = 0; k < n; k++) {
    const z0 = z, z1 = z + l[k];
    const w = maxWidth(S, side, xi, z0 - (k === 0 ? BD : 0), z1 + (k === n - 1 ? BD : 0));
    if (w < minW || l[k] < minL) return null;
    rows.push({ k, z0, z1, l: l[k], w, area: w * l[k], xi, xo: xi + side * w });
    z = z1 + T_ROW;
  }
  return rows;
}

/** devolve o layout completo para o modelo e para as plantas */
export function computeLayout(plan = PLAN) {
  const S = innerPoly(), xc = plan.xc;
  const L = evalSide(S, -1, xc, plan.left.za, plan.left.l, 0, 0), R = evalSide(S, 1, xc, plan.right.za, plan.right.l, 0, 0);
  if (!L || !R) throw new Error('layout não cabe no lote — rode tools/plan_search.mjs');
  return { xc, c: C_W, S, sides: { '-1': L, '1': R }, local: LOCAL_LOT, world: WORLD_LOT, theta: THETA };
}
