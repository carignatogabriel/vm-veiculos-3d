/* ================================================================
   aptplan.js — planta interna de UM apartamento (geometria pura, sem three.js).
   Coordenadas locais: u = da parede do corredor (0) para a parede externa (w); s = da ponta (sacada / divisa) para dentro (0..l).
   Zonas em s: sala com cozinha integrada [0, sw] · quarto [sw, l] (banheiro no canto do corredor, dentro da faixa do quarto).
   Portas 0,72 × 2,10 · janelas: cozinha e quarto 1,20 (largura) × 1,00 (altura) · banheiro maxim-ar 0,60 × 0,60.
   ================================================================ */
export const BW = 1.8, BL = 1.55;          // banheiro (interno ao quarto): largura (u) × profundidade (s)
export const BEDLEN = 2.85;                // profundidade da faixa do quarto
export const DOOR_W = .72, DOOR_H = 2.10;
export const WIN = { kitchen: { w: 1.2, h: 1.0, sill: 1.1 }, bedroom: { w: 1.2, h: 1.0, sill: 1.0 }, bath: { w: .6, h: .6, sill: 1.5 } };

/** rect (u0,u1,s0,s1) de um móvel: centro (u,s), largura lw (eixo local x), profundidade ld (eixo local z), olhando para face=[fu,fs] */
export function rect(u, s, lw, ld, face) {
  const alongU = Math.abs(face[1]) > Math.abs(face[0]);   // olhando em ±s: a largura corre em u
  const du = alongU ? lw : ld, ds = alongU ? ld : lw;
  return { u0: u - du / 2, u1: u + du / 2, s0: s - ds / 2, s1: s + ds / 2 };
}

export function aptPlan(w, l) {
  const sw = l - BEDLEN, bedLen = BEDLEN;
  const A = { w, l, sw, bedLen, BW, BL, items: [], swings: [], clear: [] };
  // ---- paredes do corredor (u = 0): aberturas ao longo de s
  A.door = [.12, .12 + DOOR_W];                                   // porta de entrada, abre para a sala
  const run = Math.min(2.4, sw - 1.66), rs0 = 1.61, rs1 = rs0 + run, rc = (rs0 + rs1) / 2;
  A.kitchen = { s0: rs0, s1: rs1, len: run, c: rc };
  A.kwin = [rc - WIN.kitchen.w / 2, rc + WIN.kitchen.w / 2];
  A.bwin = [sw + 1.1 - WIN.bath.w / 2, sw + 1.1 + WIN.bath.w / 2];
  A.bedwin = [sw + 1.63, sw + 1.63 + WIN.bedroom.w];
  // ---- paredes internas
  A.partDoor = [BW + .2, BW + .2 + DOOR_W];                       // porta do quarto (na divisória s = sw), abre para o quarto
  A.bathDoor = [.5, .5 + DOOR_W];                                 // porta do banheiro (parede s = sw + BL), abre para o quarto
  A.swings.push({ n: 'porta entrada', u0: 0, u1: DOOR_W + .02, s0: A.door[0], s1: A.door[1] + .02 });
  A.swings.push({ n: 'porta quarto', u0: A.partDoor[0], u1: A.partDoor[1], s0: sw, s1: sw + DOOR_W });
  A.swings.push({ n: 'porta banheiro', u0: A.bathDoor[0], u1: A.bathDoor[1], s0: sw + BL, s1: sw + BL + DOOR_W });
  // faixa livre de circulação na sala, diante da porta do quarto
  A.clear.push({ n: 'acesso ao quarto', u0: A.partDoor[0], u1: A.partDoor[1], s0: sw - .75, s1: sw });
  const add = (k, u, s, lw, ld, face, extra = {}) => A.items.push({ k, u, s, lw, ld, face, ...rect(u, s, lw, ld, face), ...extra });
  // ---- cozinha integrada: geladeira + bancada (cuba sob a janela) ao longo do corredor
  add('fridge', .33, .95 + .33, .64, .66, [1, 0]);
  add('kitchen', .31, rc, run, .62, [1, 0]);
  // ---- sala: TV na parede externa, sofá de frente, mesa de centro
  const sLo = .55, sHi = sw - .75, sc = (sLo + sHi) / 2;
  const sofaL = Math.max(1.4, Math.min(1.9, sHi - sLo)), tvL = Math.min(1.3, sHi - sLo);
  add('tv', w - .19, sc, tvL, .38, [-1, 0]);
  add('sofa', w - 2.24, sc, sofaL, .92, [1, 0]);
  add('coffee', w - 1.08, sc, .9, .55, [1, 0]);
  add('plant', w - .3, .4, .5, .5, [0, 1]);
  // ---- banheiro (canto do corredor, na faixa do quarto): louças
  add('toilet', .42, sw + .5, .38, .69, [0, 1]);                  // caixa encostada na divisória, bacia voltada para o banheiro
  add('shower', BW - .52, sw + .5, .8, .8, [0, 1], { w: .8 });
  add('basin', .26, sw + 1.1, .5, .42, [1, 0]);                   // lavatório na parede do corredor, sob a janela
  // ---- quarto: cama com a cabeceira na parede do fundo, criado-mudo, guarda-roupa na parede externa
  const bedU0 = BW + .55, bedC = bedU0 + .79;
  add('bed', bedC, l - 1.05, 1.58, 2.1, [0, -1]);
  add('night', bedU0 - .27, l - .22, .44, .4, [0, -1]);
  add('wardrobe', .62, l - .27, 1.1, .5, [0, -1], { w: 1.1 });
  return A;
}

/** retângulos de teste: peças que colidem entre si ou com varreduras de porta */
export function collisions(A) {
  const out = [], inter = (a, b) => a.u0 < b.u1 - 1e-6 && b.u0 < a.u1 - 1e-6 && a.s0 < b.s1 - 1e-6 && b.s0 < a.s1 - 1e-6;
  const solid = A.items.filter((i) => !['plant'].includes(i.k) || true);
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) if (inter(solid[i], solid[j])) out.push(`${solid[i].k} × ${solid[j].k}`);
  for (const sw of [...A.swings, ...A.clear]) for (const it of solid) if (inter(sw, it)) out.push(`${sw.n} × ${it.k}`);
  // móveis dentro do cômodo
  const bath = { u0: 0, u1: BW, s0: A.sw, s1: A.sw + BL };
  for (const it of solid) {
    if (['toilet', 'shower', 'basin'].includes(it.k)) { if (it.u0 < bath.u0 - 1e-6 || it.u1 > bath.u1 + 1e-6 || it.s0 < bath.s0 - 1e-6 || it.s1 > bath.s1 + 1e-6) out.push(`${it.k} fora do banheiro`); continue; }
    if (it.u0 < -1e-6 || it.u1 > A.w + 1e-6 || it.s0 < -1e-6 || it.s1 > A.l + 1e-6) out.push(`${it.k} fora do apto`);
    if (inter(it, bath)) out.push(`${it.k} dentro do banheiro`);
    const living = it.s1 <= A.sw + 1e-6, bedroom = it.s0 >= A.sw - 1e-6;
    if (!living && !bedroom) out.push(`${it.k} cruza a divisória`);
  }
  return out;
}
