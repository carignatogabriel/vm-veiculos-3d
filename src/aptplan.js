/* ================================================================
   aptplan.js — planta interna de UM apartamento de 2 QUARTOS (geometria pura, sem three.js).
   Coordenadas locais: u = da parede do corredor (0) para a parede lateral externa (w); s = da ponta (sacada / divisa) para dentro (0..l).

   Zonas:
   • SALA COM COZINHA INTEGRADA: s de 0 a sw (porta de entrada e cozinha na parede do corredor); o banheiro fica recuado dentro da sala, no lado do jardim.
   • QUARTO 1 (lado do corredor, janela no corredor) e QUARTO 2 (lado do jardim de inverno): lado a lado, s de sw a l, portas na divisória da sala.
   • JARDIM DE INVERNO de 0,60 m: faixa ao longo da parede lateral externa (u de w−0,60 a w), de sJ0 até o fim do apto.
     As janelas do QUARTO 2 e do BANHEIRO abrem para ele (nenhuma janela na parede lateral/divisa).
   Portas 0,72 × 2,10 · janelas: cozinha e quartos 1,20 × 1,00 · banheiro maxim-ar 0,60 × 0,60.
   A metragem total do apartamento é a mesma da planta de 1 quarto (utilTotal): só mudou a divisão interna.
   ================================================================ */
export const T = .08;          // divisórias internas (drywall)
export const JW = .6;          // jardim de inverno: largura livre
export const TG = .06;         // parede entre os quartos/banheiro e o jardim
export const BW = 1.2, BL = 1.9;   // banheiro (medidas internas): largura (u) × profundidade (s)
export const POCK = .85;       // espaço de circulação entre o banheiro e a divisória dos quartos
export const QMIN = 5.6;       // área-alvo de cada quarto (m²)
export const DOOR_W = .72, DOOR_H = 2.10;
export const WIN = { kitchen: { w: 1.2, h: 1.0, sill: 1.1 }, bedroom: { w: 1.2, h: 1.0, sill: 1.0 }, bath: { w: .6, h: .6, sill: 1.5 } };

/** metragem total do apartamento (a mesma de antes: não muda com a divisão interna) */
export const utilTotal = (w, l) => w * (l - .12) - 1.86 * 1.55 + 1.74 * 1.43;

/** rect (u0,u1,s0,s1) de um móvel: centro (u,s), largura lw (eixo local x), profundidade ld (eixo local z), olhando para face=[fu,fs] */
export function rect(u, s, lw, ld, face) {
  const alongU = Math.abs(face[1]) > Math.abs(face[0]);   // olhando em ±s: a largura corre em u
  const du = alongU ? lw : ld, ds = alongU ? ld : lw;
  return { u0: u - du / 2, u1: u + du / 2, s0: s - ds / 2, s1: s + ds / 2 };
}
const shoelace = (P) => Math.abs(P.reduce((a, p, i) => a + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;

export function aptPlan(w, l) {
  const free = w - JW - TG, qw = (free - T) / 2, ua = free / 2;               // free = largura até a parede do jardim
  const bedLen = Math.max(2.45, QMIN / qw + T / 2), sw = l - bedLen;
  const s1b = sw - POCK, s0b = s1b - BL, sJ0 = s0b - T, uB0 = free - BW, uWo = uB0 - T;   // banheiro: s0b..s1b, u uB0..free
  const A = { w, l, sw, bedLen, free, qw, ua, BW, BL, sJ0, s0b, s1b, uB0, uWo, JW, TG, T, items: [], swings: [], clear: [] };
  const cBed = (sw + T / 2 + l) / 2;                                           // centro dos quartos em s
  // ---- paredes do corredor (u = 0)
  A.door = [.12, .12 + DOOR_W];
  const run = Math.min(2.4, Math.max(.85, sw - 2.36)), rs0 = 1.61, rs1 = rs0 + run, rc = (rs0 + rs1) / 2;
  A.kitchen = { s0: rs0, s1: rs1, len: run, c: rc };
  A.kwin = [rc - WIN.kitchen.w / 2, rc + WIN.kitchen.w / 2];
  A.bedwin = [cBed - WIN.bedroom.w / 2, cBed + WIN.bedroom.w / 2];            // QUARTO 1: janela no corredor
  // ---- parede do jardim de inverno (u = free + TG/2): janelas do QUARTO 2 e do BANHEIRO
  A.qbwin = [cBed - WIN.bedroom.w / 2, cBed + WIN.bedroom.w / 2];
  const cb = (s0b + s1b) / 2;
  A.bwin = [cb - WIN.bath.w / 2, cb + WIN.bath.w / 2];
  // ---- portas
  A.qaDoor = [.2, .2 + DOOR_W];                                               // QUARTO 1: na divisória s = sw
  A.qbDoor = [ua + T / 2 + .12, ua + T / 2 + .12 + DOOR_W];                   // QUARTO 2
  A.bathDoor = [uB0 + .2, uB0 + .2 + DOOR_W];                                 // banheiro: parede sul (s = s1b + T/2), abre para a circulação
  A.swings.push({ n: 'porta entrada', u0: 0, u1: DOOR_W + .02, s0: A.door[0], s1: A.door[1] + .02 });
  A.swings.push({ n: 'porta quarto 1', u0: A.qaDoor[0], u1: A.qaDoor[1], s0: sw, s1: sw + DOOR_W });
  A.swings.push({ n: 'porta quarto 2', u0: A.qbDoor[0], u1: A.qbDoor[1], s0: sw, s1: sw + DOOR_W });
  A.swings.push({ n: 'porta banheiro', u0: A.bathDoor[0], u1: A.bathDoor[1], s0: s1b + T, s1: s1b + T + DOOR_W });
  A.clear.push({ n: 'acesso quarto 1', u0: A.qaDoor[0], u1: A.qaDoor[1], s0: sw - .75, s1: sw });
  A.clear.push({ n: 'acesso quarto 2', u0: A.qbDoor[0], u1: A.qbDoor[1], s0: sw - .75, s1: sw });
  // ---- zonas (retângulos internos) e áreas
  A.zones = {
    qa: { u0: 0, u1: ua - T / 2, s0: sw + T / 2, s1: l }, qb: { u0: ua + T / 2, u1: free, s0: sw + T / 2, s1: l },
    bath: { u0: uB0, u1: free, s0: s0b, s1: s1b }, jard: { u0: w - JW, u1: w, s0: sJ0, s1: l },
  };
  A.livPoly = [[0, 0], [w, 0], [w, sJ0], [uWo, sJ0], [uWo, s1b + T], [free, s1b + T], [free, sw - T / 2], [0, sw - T / 2]];
  const ar = (z) => (z.u1 - z.u0) * (z.s1 - z.s0);
  A.area = { liv: shoelace(A.livPoly), qa: ar(A.zones.qa), qb: ar(A.zones.qb), bath: ar(A.zones.bath), jard: ar(A.zones.jard), total: utilTotal(w, l) };
  const add = (k, u, s, lw, ld, face, extra = {}) => A.items.push({ k, u, s, lw, ld, face, ...rect(u, s, lw, ld, face), ...extra });
  // ---- cozinha integrada: geladeira + bancada (cuba sob a janela) ao longo do corredor
  add('fridge', .33, .95 + .33, .64, .66, [1, 0]);
  add('kitchen', .31, rc, run, .62, [1, 0]);
  // ---- sala: TV na divisória dos quartos, entre as duas portas; sofá de frente; mesa de centro
  const tvLo = A.qaDoor[1] + .1, tvHi = A.qbDoor[0] - .1, uTV = (tvLo + tvHi) / 2, tvL = Math.min(1.3, tvHi - tvLo);
  A.uTV = uTV;
  const sofaL = Math.max(1.3, Math.min(1.8, 2 * (uTV - .78))), sofaS = Math.max(sw - 2.5, 1.0);
  add('tv', uTV, sw - T / 2 - .19, tvL, .38, [0, -1]);
  add('sofa', uTV, sofaS, sofaL, .92, [0, 1]);
  add('coffee', uTV, (sofaS + .46 + sw - .75) / 2 - .05, .9, .55, [0, 1]);
  add('plant', w - .25, .21, .34, .34, [0, 1]);
  A.rug = { u: uTV, s: (sofaS + sw - .45) / 2, w: 1.5, d: 1.2 };
  // ---- banheiro: tudo encostado na parede do jardim (a passagem fica do lado da porta)
  add('shower', free - .4, s0b + .4, .8, .8, [-1, 0], { w: .8 });
  add('toilet', free - .345, s0b + 1.1, .38, .69, [-1, 0]);
  add('basin', free - .21, s0b + 1.62, .5, .42, [-1, 0]);
  // ---- quartos: cama de casal 1,38 × 1,88. Quarto fundo (>= 0,95 m livres depois da cama): cabeceira na parede do fundo.
  //      Quarto raso: cabeceira na parede lateral (corredor no quarto 1, jardim no quarto 2), cama atravessada, porta livre.
  const bedW = 1.42, bedD = 1.84, deep = bedLen - T / 2 - bedD >= .95;
  A.bedDeep = deep;
  for (const [key, z] of [['qa', A.zones.qa], ['qb', A.zones.qb]]) {
    const cu = (z.u0 + z.u1) / 2, rw = z.u1 - z.u0;
    if (deep) {
      add('bed', cu, l - bedD / 2, bedW, bedD, [0, -1], { room: key });
      if (rw >= 2.4) add('night', cu + bedW / 2 + .26, l - .22, .44, .4, [0, -1], { room: key });
      if (bedLen - T / 2 - bedD - .5 >= .55) { const dr = key === 'qa' ? A.qaDoor : A.qbDoor, lo = dr[1] + .08, lw = Math.min(1.1, z.u1 - lo - .02); if (lw >= .7) add('wardrobe', lo + lw / 2, z.s0 + .27, lw, .5, [0, 1], { w: lw, room: key }); }
    } else if (key === 'qa') add('bed', z.u0 + bedD / 2, l - bedW / 2, bedW, bedD, [1, 0], { room: key });
    else add('bed', z.u1 - bedD / 2, l - bedW / 2, bedW, bedD, [-1, 0], { room: key });
  }
  return A;
}

/** retângulos de teste: peças que colidem entre si ou com varreduras de porta, ou saem do cômodo */
export function collisions(A) {
  const out = [], inter = (a, b) => a.u0 < b.u1 - 1e-6 && b.u0 < a.u1 - 1e-6 && a.s0 < b.s1 - 1e-6 && b.s0 < a.s1 - 1e-6;
  const solid = A.items;
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) if (inter(solid[i], solid[j])) out.push(`${solid[i].k} × ${solid[j].k}`);
  for (const sw of [...A.swings, ...A.clear]) for (const it of solid) if (inter(sw, it)) out.push(`${sw.n} × ${it.k}`);
  const Z = A.zones, bathBox = { u0: A.uWo, u1: A.free, s0: A.sJ0, s1: A.s1b + A.T };
  for (const it of solid) {
    if (['toilet', 'shower', 'basin'].includes(it.k)) { const b = Z.bath; if (it.u0 < b.u0 - 1e-6 || it.u1 > b.u1 + 1e-6 || it.s0 < b.s0 - 1e-6 || it.s1 > b.s1 + 1e-6) out.push(`${it.k} fora do banheiro`); continue; }
    if (it.room) { const z = Z[it.room]; if (it.u0 < z.u0 - 1e-6 || it.u1 > z.u1 + 1e-6 || it.s0 < z.s0 - 1e-6 || it.s1 > z.s1 + 1e-6) out.push(`${it.k} fora do ${it.room}`); continue; }
    if (it.u0 < -1e-6 || it.u1 > A.w + 1e-6 || it.s0 < -1e-6 || it.s1 > A.sw + 1e-6) out.push(`${it.k} fora da sala`);
    if (inter(it, bathBox)) out.push(`${it.k} dentro do banheiro`);
    if (inter(it, Z.jard)) out.push(`${it.k} dentro do jardim`);
  }
  return out;
}
