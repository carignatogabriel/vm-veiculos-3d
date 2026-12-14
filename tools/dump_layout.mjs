import * as L from 'file:///E:/Producao_Gabri/Projetos_3D/prancha_vm/app/src/layout.js';
import fs from 'fs';
const lay = L.computeLayout();
const out = { lot: L.LOCAL_LOT, world: L.WORLD_LOT, foot_area: L.FOOT_AREA, util: lay.util, area: L.LOT_AREA, Sw: L.shrink(L.LOCAL_LOT, [L.T_END, L.T_EXT, L.T_END, L.T_EXT]), xc: lay.xc, c: L.C_W,
  sides: lay.sides, T_COR: L.T_COR, T_ROW: L.T_ROW, T_EXT: L.T_EXT, T_END: L.T_END, STAIR_LEN: L.STAIR_LEN, BD: L.BD, T_GUARD: L.T_GUARD, setback: L.SETBACK, footz: L.FOOT_Z };
fs.writeFileSync('E:/_Sistema/Temp/claude/9519414f725d5b3e/d5555cff-69c5-4709-b676-216bddb823a1/scratchpad/layout_dump.json', JSON.stringify(out));
console.log(out.lot.map(p=>p.map(v=>v.toFixed(3))), out.area.toFixed(2));
