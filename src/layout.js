/* ================================================================
   layout.js — geometria PURA (sem three.js, sem DOM): serve ao modelo 3D (build.js),
   ao script de busca (tools/plan_search.mjs) e às plantas em PDF (dados exportados em JSON).

   TERRENO — matrícula nº 67.124 (17º Oficial de Registro de Imóveis de São Paulo):
   frente 15,00 m · lado direito 25,07 m · lado esquerdo 21,85 m · fundos 11,00 m · área 275,00 m².
   Com esses quatro lados e a área, o quadrilátero é único (não é um trapézio com lados paralelos).
   ================================================================ */
const rad = Math.PI / 180;
/* terreno informado pelo Gabri (14/12/2026): ENTRADA do condomínio = frente de 11,00 m (z−) · LOJA = fundos de 13,00 m (z+) · laterais ~25 m */
export const DEED = { entrada: 11.0, loja: 13.0, direito: 25.0, esquerdo: 25.0, area: 0 };
const H_LOT = Math.sqrt(25 ** 2 - 1);                            // trapézio simétrico: laterais de 25,00 m
const UV = [[0, 0], [13, 0], [12, H_LOT], [1, H_LOT]];           // FL, FR, BR, BL  (aresta 0 = loja 13 m · aresta 2 = entrada 11 m)
const polyArea = (P) => Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
const centroid = (P) => {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
  return [cx / (3 * A), cy / (3 * A)];
};
const CEN = centroid(UV);
/** mundo: x ao longo da rua da loja (+z = rua da loja), centro de gravidade do lote na origem */
export const WORLD_LOT = UV.map(([u, v]) => [u - CEN[0], CEN[1] - v]);          // FL, FR, BR, BL  (x,z)
export const LOT_AREA = polyArea(WORLD_LOT);
export const LOT_SIDES = { entrada: 11, loja: 13, direito: 25, esquerdo: 25 };

/* ---------- 2. referencial do prédio: girado para alinhar o corredor com as divisas laterais ---------- */
export const PHI_DEG = 0;                       // escolhido pela busca (tools/plan_search.mjs)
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
export const C_W = 1.5;          // corredor (livre)
export const T_COR = .12;        // parede apto × corredor
export const T_ROW = .15;        // parede entre apartamentos da mesma lateral
export const T_EXT = .25;       // paredes externas laterais
export const T_END = .25;        // paredes das fachadas (térreo e cabeceira do corredor)
export const T_GUARD = .1;       // guarda-corpo / platibanda da sacada
export const BD = 0.7;           // profundidade mínima das sacadas (DENTRO do lote: nunca sobre a calçada)
export const STAIR_LEN = 3.3;
export const MIN_W = 3.0, MIN_L = 6.2;

export const UTIL_TARGET = 35.0;                 // m² ÚTEIS por apartamento (sala+cozinha+dormitório+banheiro, sem varanda)
/** util = w·(l−0,12) − (BW+0,06)·BL + (BW−0,06)·(BL−0,12), com BW=1,8 e BL=1,55  →  l = 35,3948/w + 0,12 */
export const lenForUtil = (w) => (UTIL_TARGET + 1.86 * 1.55 - 1.74 * 1.43) / w + 0.12;
export const PLAN = { xc: 0 };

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

/** resolve as 3 fileiras de uma lateral: cada apto com 35,00 m² úteis; sacadas (BD) nas duas pontas, dentro do lote */
export function solveSide(S, side, xc, extra = 0) {
  const xi = xc + side * (C_W / 2 + T_COR), rows = [];
  let z = Math.min(...S.map((p) => p[1])) + BD;
  for (let k = 0; k < 3; k++) {
    // o lote alarga com z: a largura útil de cada fileira é limitada pela sua ponta estreita (z0)
    const w = maxWidth(S, side, xi, z - (k === 0 ? BD : 0), z + .5), l = lenForUtil(w);
    rows.push({ k, z0: z, z1: z + l, l, w, area: w * l, xi, xo: xi + side * w });
    z += l + T_ROW + extra;
  }
  const zTop = Math.max(...S.map((p) => p[1]));
  const last = rows[2].z1 + BD;
  return { rows, over: last - zTop };
}
export function computeLayout(plan = PLAN) {
  const S = innerPoly(), xc = plan.xc;
  let L = solveSide(S, -1, xc), R = solveSide(S, 1, xc);
  let ex = 0;                                                                 // a folga vira espessura da parede entre fileiras: sacadas em exatamente 0,70 m
  for (let i = 0; i < 12; i++) { ex = Math.max(0, ex - Math.max(L.over, R.over) / 2); L = solveSide(S, -1, xc, ex); R = solveSide(S, 1, xc, ex); }
  if (!L || !R) throw new Error('layout não cabe no lote');
  return { xc, c: C_W, S, sides: { '-1': L.rows, '1': R.rows }, over: Math.max(L.over, R.over), local: LOCAL_LOT, world: WORLD_LOT, theta: THETA };
}
