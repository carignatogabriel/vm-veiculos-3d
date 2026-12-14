import json, math, collections
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon, Rectangle, Arc
from matplotlib.backends.backend_pdf import PdfPages
O = 'E:/_Sistema/Temp/claude/9519414f725d5b3e/d5555cff-69c5-4709-b676-216bddb823a1/scratchpad/'
D = json.load(open(O + 'model_dump.json')); LY = json.load(open(O + 'layout_dump.json'))
plt.rcParams['font.family'] = ['Arial', 'DejaVu Sans']; plt.rcParams['pdf.fonttype'] = 42
INK, WALL, GREY = '#111111', '#2b2d31', '#8a8f96'
f2 = lambda v: f'{v:.2f}'.replace('.', ',')
T = lambda p: (-p[0], p[1])   # planta: x invertido (giro de 180°) -> entrada (z-) embaixo, loja (z+) em cima
lot, Sw, xc, c = LY['lot'], LY['Sw'], LY['xc'], LY['c']
rowsS = {int(k): v for k, v in LY['sides'].items()}
DATE = '14/12/2026'
world = LY['world']
UL, UR = LY['util']['-1'], LY['util']['1']
NSHEETS = 8


def edge_z(P, i, x):
    a, b = P[i], P[(i + 1) % len(P)]
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])


def pa(P):
    return abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))) / 2


# ---------------- folha ----------------
def sheet(title, scale, n):
    fig = plt.figure(figsize=(420 / 25.4, 297 / 25.4))
    s = fig.add_axes([0, 0, 1, 1]); s.set_xlim(0, 420); s.set_ylim(0, 297); s.axis('off')
    s.add_patch(Rectangle((25, 10), 385, 277, fill=False, ec=INK, lw=1.4))
    x0, y0, w, h = 235, 10, 175, 36
    s.add_patch(Rectangle((x0, y0), w, h, fc='white', ec=INK, lw=1.0, zorder=10))
    for yy in (y0 + 12, y0 + 24):
        s.plot([x0, x0 + w], [yy, yy], color=INK, lw=.6, zorder=11)
    for xx in (x0 + 105, x0 + 140):
        s.plot([xx, xx], [y0, y0 + 24], color=INK, lw=.6, zorder=11)
    T_ = lambda x, y, t, **k: s.text(x, y, t, zorder=12, **k)
    T_(x0 + 3, y0 + 31, 'VM VEÍCULOS · EDIFÍCIO MISTO (COMÉRCIO + 18 APARTAMENTOS)', fontsize=8.5, weight='bold', va='center')
    T_(x0 + 3, y0 + 26.3, 'Matrícula 67.124 · 275,00 m² · gerado a partir do modelo 3D', fontsize=5.5, va='center', color='#444')
    T_(x0 + 3, y0 + 20, 'CONTEÚDO', fontsize=4.8, color='#555'); T_(x0 + 3, y0 + 14.2, title, fontsize=7.6, weight='bold')
    T_(x0 + 108, y0 + 20, 'ESCALA', fontsize=4.8, color='#555'); T_(x0 + 108, y0 + 14.2, scale, fontsize=8, weight='bold')
    T_(x0 + 143, y0 + 20, 'FOLHA', fontsize=4.8, color='#555'); T_(x0 + 143, y0 + 14.2, f'{n:02d}/{NSHEETS:02d}', fontsize=8, weight='bold')
    T_(x0 + 3, y0 + 8, 'UNIDADES: metros (cotas) · DATA: ' + DATE, fontsize=5.5)
    T_(x0 + 3, y0 + 3.2, 'Representação conforme NBR 6492 · folha conforme NBR 10068 · RT/CREA: a definir · Norte: não informado', fontsize=5, color='#444')
    T_(x0 + 108, y0 + 8, 'DESENHO', fontsize=4.8, color='#555'); T_(x0 + 108, y0 + 3.2, 'Modelo 3D VM', fontsize=6.5)
    return fig, s


def plan_ax(fig, xmm, ymm, xr, yr, N):
    """eixos em metros (planta X=-x, Y=z); escala 1:N; xr, yr = (min, max) em metros"""
    k = 1000.0 / N
    w, h = (xr[1] - xr[0]) * k, (yr[1] - yr[0]) * k
    ax = fig.add_axes([xmm / 420, ymm / 297, w / 420, h / 297]); ax.set_xlim(*xr); ax.set_ylim(*yr); ax.axis('off')
    return ax


# ---------------- desenho ----------------
def poly(ax, P, fc=WALL, ec=INK, lw=.4, z=3, **kw):
    ax.add_patch(Polygon([T(p) for p in P], closed=True, fc=fc, ec=ec, lw=lw, zorder=z, **kw))


def line(ax, a, b, lw=.4, color=INK, z=4, ls='-'):
    ax.plot([a[0], b[0]], [a[1], b[1]], color=color, lw=lw, zorder=z, ls=ls, solid_capstyle='butt')


def draw_wall(ax, w):
    a, b = T(w['a']), T(w['b']); L = w['len']; t = w['t']
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); nrm = (-u[1], u[0])
    ops = sorted(w.get('open', []), key=lambda o: o['s0']); cur = 0

    def pt(s, off):
        return (a[0] + u[0] * s + nrm[0] * off, a[1] + u[1] * s + nrm[1] * off)

    def rect(s0, s1):
        if s1 - s0 < 1e-3:
            return
        ax.add_patch(Polygon([pt(s0, t / 2), pt(s1, t / 2), pt(s1, -t / 2), pt(s0, -t / 2)], closed=True, fc=WALL, ec=INK, lw=.4, zorder=3))

    for o in ops:
        rect(cur, o['s0']); cur = o['s1']; s0, s1 = o['s0'], o['s1']
        if o['type'] in ('window', 'glass'):
            for off in (-t / 2, 0, t / 2):
                line(ax, pt(s0, off), pt(s1, off), lw=.35 if off == 0 else .5)
            for s in (s0, s1):
                line(ax, pt(s, -t / 2), pt(s, t / 2), lw=.5)
            if o['type'] == 'glass':
                line(ax, pt(s0, t / 4), pt((s0 + s1) / 2 + .05, t / 4), lw=.9, color=GREY)
        elif o['type'] == 'door':
            for s in (s0, s1):
                line(ax, pt(s, -t / 2), pt(s, t / 2), lw=.5)
            tw = o.get('toward') or [0, 1]
            td = T(tw); m = math.hypot(*td) or 1; td = (td[0] / m, td[1] / m)
            H = pt(s0, 0); W = s1 - s0
            line(ax, H, (H[0] + td[0] * W, H[1] + td[1] * W), lw=.7)
            a1 = math.degrees(math.atan2(td[1], td[0])); a2 = math.degrees(math.atan2(u[1], u[0]))
            df = (a2 - a1 + 180) % 360 - 180
            t1, t2 = (a1, a1 + df) if df > 0 else (a1 + df, a1)
            ax.add_patch(Arc(H, 2 * W, 2 * W, theta1=t1, theta2=t2, lw=.35, color=INK, zorder=4))
    rect(cur, L)


def stairs(ax):
    zs0 = Sw[2][1]; zs1 = zs0 + LY['STAIR_LEN']; front = zs1 - .12
    for xcen in (xc - .36, xc + .36):
        poly(ax, [(xcen - .31, front - 8 * .28), (xcen + .31, front - 8 * .28), (xcen + .31, front), (xcen - .31, front)], fc='white', lw=.4, z=2)
        for k in range(1, 8):
            line(ax, T((xcen - .31, front - k * .28)), T((xcen + .31, front - k * .28)), lw=.25)
    ax.annotate('', xy=T((xc - .36, front - .2)), xytext=T((xc - .36, front - 8 * .28 + .1)), arrowprops=dict(arrowstyle='-|>', lw=.5, color=INK, mutation_scale=5), zorder=5)
    ax.text(*T((xc + .36, (zs0 + front) / 2)), 'SOBE', fontsize=3.8, rotation=90, ha='center', va='center', zorder=5)


def bands(ax, f):
    if f == 0:
        poly(ax, [lot[3], lot[0], Sw[0], Sw[3]]); poly(ax, [lot[1], lot[2], Sw[2], Sw[1]]); return
    for sd in (-1, 1):
        r = rowsS[sd]
        zm = [(r[0]['z1'] + r[1]['z0']) / 2, (r[1]['z1'] + r[2]['z0']) / 2]
        inner = [[r[0]['xo'], edge_z(lot, 2, r[0]['xo'])], [r[0]['xo'], zm[0]], [r[1]['xo'], zm[0]], [r[1]['xo'], zm[1]], [r[2]['xo'], zm[1]], [r[2]['xo'], edge_z(lot, 0, r[2]['xo'])]]
        poly(ax, [lot[3], lot[0], *inner[::-1]] if sd < 0 else [lot[1], lot[2], *inner])
        XI = xc + sd * (c / 2 + LY['T_COR'])
        for i in range(2):
            ra, rb = r[i], r[i + 1]
            xo = ra['xo'] if abs(ra['xo'] - XI) > abs(rb['xo'] - XI) else rb['xo']
            poly(ax, [[XI, ra['z1']], [xo, ra['z1']], [xo, rb['z0']], [XI, rb['z0']]])


def room_area(r):
    return r.get('area') or r['w'] * r['d']


SHORT = {'Sala + Cozinha': 'SALA + COZ.', 'Dormitório': 'DORM.', 'Banheiro': 'BWC', 'Corredor': 'CORREDOR', 'Escada em U': 'ESCADA',
         'Hall + Escada do Condomínio': 'HALL + ESCADA\nDO CONDOMÍNIO', 'Bicicletário / Depósito': 'BICICLETÁRIO /\nDEPÓSITO',
         'Medidores, Lixo e Zeladoria': 'MEDIDORES, LIXO\nE ZELADORIA', 'Loja de Veículos': 'LOJA DE VEÍCULOS', 'WC': 'WC'}


def labels(ax, f, fs=4.6):
    for r in D['rooms']:
        if r['floor'] != f:
            continue
        k = r['kind']; x, y = T((r['cx'], r['cz']))
        if k == 'varanda':
            ax.text(x, y, f"VARANDA\n{f2(room_area(r))}", fontsize=fs - .6, ha='center', va='center', zorder=6); continue
        if k in ('lazer', 'churrasqueira'):
            continue
        nm = SHORT.get(r['name'], r['name'].upper())
        if k == 'sala':
            nm = r['aptName'].split(' · ')[0].upper() + '\n' + nm
        ax.text(x, y, f"{nm}\n{f2(room_area(r))} m²", fontsize=fs, ha='center', va='center', zorder=6, color=INK, linespacing=1.15)


def dim(ax, p1, p2, off, txt, fs=4.8, side=1, auto=False):
    a, b = T(p1), T(p2); L = math.hypot(b[0] - a[0], b[1] - a[1])
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); n = (-u[1] * side, u[0] * side)
    if auto:   # empurra a cota para FORA do lote (afasta do centro)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if math.hypot(mx + n[0], my + n[1] + .35) < math.hypot(mx, my + .35):
            n = (-n[0], -n[1])
    A = (a[0] + n[0] * off, a[1] + n[1] * off); B = (b[0] + n[0] * off, b[1] + n[1] * off)
    line(ax, A, B, lw=.35, z=7)
    for P0, P in ((a, A), (b, B)):
        line(ax, (P0[0] + n[0] * .12, P0[1] + n[1] * .12), (P[0] + n[0] * .2, P[1] + n[1] * .2), lw=.25, z=7)
        line(ax, (P[0] - u[0] * .1 - n[0] * .1, P[1] - u[1] * .1 - n[1] * .1), (P[0] + u[0] * .1 + n[0] * .1, P[1] + u[1] * .1 + n[1] * .1), lw=.7, z=7)
    ang = math.degrees(math.atan2(u[1], u[0]))
    if ang > 90 or ang < -90:
        ang += 180
    ax.text((A[0] + B[0]) / 2 + n[0] * .08, (A[1] + B[1]) / 2 + n[1] * .08, txt, fontsize=fs, rotation=ang, ha='center', va='bottom', zorder=8, rotation_mode='anchor', bbox=dict(fc='white', ec='none', pad=.4))


def chain(ax, pts, x, off, side=1, fs=4.6):
    for i in range(len(pts) - 1):
        d = pts[i + 1] - pts[i]
        if d > .3:
            dim(ax, (x, pts[i]), (x, pts[i + 1]), off, f2(d), fs, side)


def draw_floor(ax, f, lab=True):
    bands(ax, f)
    for w in D['dimWalls'][f]:
        draw_wall(ax, w)
    stairs(ax)
    for r in D['rooms']:
        if r['floor'] == f and r['kind'] == 'varanda' and 'poly' in r:
            P = r['poly']; poly(ax, P, fc='#ececec', lw=.35, z=1.5)
            far = sorted(P, key=lambda p: -abs(p[1]))[:2]; line(ax, T(far[0]), T(far[1]), lw=1.4, z=5)
    if lab:
        labels(ax, f)


def row_chain_pts():
    r = rowsS[-1]; z = [edge_z(lot, 2, r[0]['xo'])]
    for rw in r:
        z += [rw['z0'], rw['z1']]
    z.append(edge_z(lot, 0, r[2]['xo']))
    return z


figs = []
XR, YR = (-11.2, 10.8), (-16.2, 15.6)


def floor_sheet(n, f, title):
    fig, s = sheet(title, '1:125', n)
    ax = plan_ax(fig, 48, 14, XR, YR, 125)
    draw_floor(ax, f)
    dim(ax, lot[3], lot[2], 1.2, f2(math.dist(lot[3], lot[2])), 5.2, side=-1, auto=True)
    dim(ax, lot[0], lot[1], 1.2, f2(math.dist(lot[0], lot[1])), 5.2, side=1, auto=True)
    dim(ax, lot[3], lot[0], 1.2, f2(math.dist(lot[3], lot[0])), 5.2, side=1, auto=True)
    dim(ax, lot[2], lot[1], 1.2, f2(math.dist(lot[2], lot[1])), 5.2, side=-1, auto=True)
    if f in (1, 2, 3):
        chain(ax, row_chain_pts(), -6.1, 2.6, side=1)
        for sd in (-1, 1):
            rr = rowsS[sd]
            for rw in rr[:2]:
                dim(ax, (rw['xi'], rw['z1'] + .075), (rw['xo'], rw['z1'] + .075), 0, f2(abs(rw['xo'] - rw['xi'])), 4.4, side=1)
            rw = rr[2]
            dim(ax, (rw['xi'], rw['z0'] - .075), (rw['xo'], rw['z0'] - .075), 0, f2(abs(rw['xo'] - rw['xi'])), 4.4, side=-1)
    return fig, s, ax


def notes(s, x, y, lines, fs=6):
    for i, (t, b) in enumerate(lines):
        s.text(x, y - i * 4.6, t, fontsize=fs, weight='bold' if b else 'normal', va='top')


def tabela(s, x, y, rows, widths, fs=5.6, rh=5.2):
    xx = [x]
    for w in widths:
        xx.append(xx[-1] + w)
    for i, r in enumerate(rows):
        yy = y - i * rh
        s.add_patch(Rectangle((x, yy - rh), sum(widths), rh, fc='#15171a' if i == 0 else 'white', ec=INK, lw=.4))
        for j, v in enumerate(r):
            s.text(xx[j] + 1.2, yy - rh / 2, str(v), fontsize=fs, va='center', color='white' if i == 0 else INK, weight='bold' if i == 0 else 'normal')
        for j in range(1, len(widths)):
            s.plot([xx[j]] * 2, [yy, yy - rh], color=INK, lw=.3)


R = D['rooms']


def sumk(f, kind):
    return sum(room_area(r) for r in R if r['floor'] == f and r['kind'] == kind)


apts = D['info']['apts']
util = sum(a['util'] for a in apts)
lot_area = pa(lot)

# 1) implantação
fig, s = sheet('IMPLANTAÇÃO E QUADRO DE ÁREAS', '1:200', 1)
ax = plan_ax(fig, 48, 40, (-11, 11), (-14.5, 14.5), 200)
poly(ax, world, fc='#f4f4f5', lw=1.2, z=1)
poly(ax, lot, fc='#c9ccd0', lw=.8, z=2)
ax.text(*T((0, -0.4)), 'PROJEÇÃO DA EDIFICAÇÃO\n(fachadas retas · sacadas de 0,70 m)', fontsize=6, ha='center', va='center', zorder=6)
ax.text(*T((0, -12.2)), 'ÁREA LIVRE', fontsize=4.6, ha='center', va='center', zorder=6, color='#444')
dim(ax, world[3], world[2], 1.8, f2(math.dist(world[3], world[2])) + '  (FUNDOS DA MATRÍCULA · ENTRADA)', 5.4, side=-1, auto=True)
dim(ax, world[0], world[1], 1.8, f2(math.dist(world[0], world[1])) + '  (FRENTE DA MATRÍCULA · LOJA)', 5.4, side=1, auto=True)
dim(ax, world[3], world[0], 1.8, f2(math.dist(world[3], world[0])) + '  (LADO DIREITO)', 5.4, side=1, auto=True)
dim(ax, world[2], world[1], 1.8, f2(math.dist(world[2], world[1])) + '  (LADO ESQUERDO)', 5.4, side=-1, auto=True)
foot = LY['foot_area']; wa = pa(world)
rows = [['QUADRO DE ÁREAS', 'm²'], ['Terreno (matrícula 67.124)', f2(wa)], ['Projeção da edificação (por pavimento)', f2(foot)], ['Taxa de ocupação (projeção ÷ terreno)', f2(100 * foot / wa) + ' %'],
        ['Térreo: loja de veículos', f2(sumk(0, 'comercial'))], ['Térreo: hall, escada, bicicletário e medidores', f2(sumk(0, 'circulacao') + sumk(0, 'servico'))],
        [f'Pav. tipo: 6 aptos ({f2(UL)} / {f2(UR)} m² úteis cada)', f2(util)], ['Pav. tipo: 6 varandas (0,70 m de profundidade)', f2(sumk(1, 'varanda'))],
        ['Pav. tipo: corredor e escada', f2(sumk(1, 'circulacao'))], ['Total de apartamentos (3 pav. × 6)', '18'], ['Área útil residencial total (18 aptos)', f2(util * 3)],
        ['Cobertura: área de lazer (telhado zinco preto)', f2(sumk(4, 'lazer'))]]
tabela(s, 235, 270, rows, [112, 28], fs=6, rh=6.4)
notes(s, 235, 188, [('OBSERVAÇÕES', True), ('1. Matrícula 67.124: 13,00 m de frente, 25,07 m (lado direito), 21,85 m (lado esquerdo), 11,00 m aos fundos, 275,00 m².', False),
                    ('2. Loja no lado de 13,00 m; entrada do condomínio no lado de 11,00 m.', False),
                    ('3. Fachadas retas para as sacadas terem 0,70 m: sobram cunhas livres do lote junto à divisa de 11,00 m.', False),
                    ('4. Corredor no mínimo (1,20 m); apartamentos com a maior área útil que cabe (6 por andar).', False),
                    ('5. Recuos legais e taxa de ocupação NÃO foram verificados. Norte solar não informado.', False), ('6. Áreas obtidas do modelo 3D; conferir antes de qualquer aprovação.', False)])
figs.append(fig)

# 2) térreo
fig, s, ax = floor_sheet(2, 0, 'PLANTA BAIXA · TÉRREO')
ax.text(*T((0, -11.4)), 'ENTRADA DO CONDOMÍNIO (GRANITO PRETO)', fontsize=5.2, ha='center')
ax.text(*T((0, 12.2)), 'LOJA · 13,00 m (TIJOLO À VISTA)', fontsize=5.2, ha='center')
notes(s, 235, 270, [('NOTAS', True), ('• Pé-direito 3,00 m (laje de 15 cm); paredes externas e de corredor em textura cinza claro.', False),
                    ('• Fachada de entrada: granito preto absoluto.', False), ('• Fachada da loja (13,00 m): tijolo à vista, com vitrines e porta.', False),
                    ('• Escada do condomínio em U, granito preto.', False)])
figs.append(fig)

# 3) pavimento tipo
fig, s, ax = floor_sheet(3, 1, 'PLANTA BAIXA · PAVIMENTO TIPO (1º AO 3º)')
notes(s, 235, 270, [('NOTAS', True), (f'• 6 apartamentos por pavimento, {f2(UL)} m² (lado esq.) e {f2(UR)} m² (lado dir.) ÚTEIS cada, o máximo que cabe.', False),
                    ('• Larguras livres: ' + ' · '.join(f2(r['w']) for r in rowsS[-1] + rowsS[1]) + ' m (todas ≥ 4,00 m).', False), ('• Corredor de 1,20 m (mínimo) com escada em U (lances de 0,50 m: a verificar); portas e janelas dos apartamentos voltadas ao corredor.', False),
                    ('• Sem janelas nas laterais externas.', False), ('• Varandas só nas fachadas, com 0,70 m de profundidade, dentro do lote.', False),
                    ('• Forro de gesso branco rebaixado (2,70 m) com LED embutido.', False)])
rows = [['APTO', 'LARG.', 'COMPR.', 'ÚTIL (m²)']] + [[a['apt'].upper(), f2(a['w']), f2(a['l']), f2(a['util'])] for a in apts]
tabela(s, 235, 215, rows, [40, 28, 28, 32], fs=6, rh=5.6)
figs.append(fig)

# 4) cobertura
fig, s, ax = floor_sheet(4, 4, 'PLANTA BAIXA · COBERTURA (LAZER)')
for r in R:
    if r['floor'] == 4 and r['kind'] == 'churrasqueira':
        ax.add_patch(Rectangle(T((r['cx'] + r['w'] / 2, r['cz'] - r['d'] / 2)), r['w'], r['d'], fc='#e7e7e7', ec=INK, lw=.4, zorder=2))
        ax.text(*T((r['cx'], r['cz'])), '3 CHURRASQUEIRAS + PIA', fontsize=4.6, ha='center', va='center', rotation=90, zorder=6)
    if r['floor'] == 4 and r['kind'] == 'lazer':
        ax.text(*T((-1.5, 6)), 'ÁREA DE LAZER', fontsize=6.5, ha='center', zorder=6)
notes(s, 235, 270, [('NOTAS', True), ('• Telhado de uma água em telha de zinco preta sobre toda a cobertura (projeção não representada).', False),
                    ('• 3 churrasqueiras, pia e 3 banheiros.', False), ('• Platibanda perimetral; acesso pela escada do corredor.', False)])
figs.append(fig)

# 5-7) apartamentos tipo
for idx, k in enumerate((0, 1, 2)):
    n = 5 + idx
    fig, s = sheet(f"APARTAMENTO TIPO {'ABC'[idx]} (APTO {2 * k + 1:02d})", '1:50', n)
    rw = rowsS[-1][k]
    xr = (-rw['xi'] - 1.0, -rw['xo'] + 3.4); yr = (rw['z0'] - (1.5 if k == 0 else 1.0), rw['z1'] + (1.5 if k == 2 else 1.0))
    ax = plan_ax(fig, 55, 20, xr, yr, 50)
    draw_floor(ax, 1, lab=False)
    tag = f'Apto {2 * k + 1:02d}'
    mine = [r for r in R if r['floor'] == 1 and r['aptName'].startswith(tag)]
    for r in mine:
        x, y = T((r['cx'], r['cz']))
        if r['kind'] == 'varanda':
            ax.text(x, y, f"VARANDA {f2(room_area(r))} m²", fontsize=6, ha='center', va='center', zorder=6)
        else:
            ax.text(x, y, f"{SHORT.get(r['name'], r['name']).upper()}\n{f2(room_area(r))} m²", fontsize=6.5, ha='center', va='center', zorder=6, weight='bold' if r['kind'] == 'sala' else 'normal')
    xo, xi = rw['xo'], rw['xi']
    dim(ax, (xi, rw['z1'] + .6), (xo, rw['z1'] + .6), 0, f2(abs(xo - xi)), 6.5, side=1)
    pts = sorted({round(v, 3) for r in mine if r['kind'] in ('sala', 'quarto') for v in (r['cz'] - r['d'] / 2, r['cz'] + r['d'] / 2)})
    for i in range(len(pts) - 1):
        dim(ax, (xo, pts[i]), (xo, pts[i + 1]), 1.9, f2(pts[i + 1] - pts[i]), 6.2, side=-1)
    dim(ax, (xo, pts[0]), (xo, pts[-1]), 2.9, f2(pts[-1] - pts[0]), 6.2, side=-1)
    a = apts[k]
    rows = [['AMBIENTE', 'ÁREA (m²)']]
    for r in mine:
        if r['kind'] != 'varanda':
            rows.append([SHORT.get(r['name'], r['name']).replace('\n', ' '), f2(room_area(r))])
    rows.append(['ÁREA ÚTIL TOTAL', f2(a['util'])])
    rows.append(['Varanda (fora da área útil)', f2(sum(room_area(r) for r in mine if r['kind'] == 'varanda'))])
    tabela(s, 235, 270, rows, [80, 30], fs=6.2, rh=6)
    extra = [('• Varanda com 0,70 m de profundidade (guarda-corpo em vidro).', False)] if k != 1 else [('• Apartamento interno: sem varanda e sem fachada externa.', False)]
    notes(s, 235, 215, [('NOTAS', True), (f'• Apartamento {2 * k + 1:02d} (lado esquerdo); o {2 * k + 2:02d} é espelhado.', False),
                        ('• Porta e janelas voltadas ao corredor.', False), ('• Forro de gesso rebaixado a 2,70 m com LED embutido.', False)] + extra)
    figs.append(fig)

# 8) esquadrias e especificações
fig, s = sheet('QUADRO DE ESQUADRIAS E ESPECIFICAÇÕES', 'S/ ESCALA', 8)
agg = collections.defaultdict(lambda: [0, 0, 0, 0, 0])
for f in range(5):
    for w in D['dimWalls'][f]:
        for o in w.get('open', []):
            agg[(o['type'], round(o['s1'] - o['s0'], 2), round(o['y1'] - o['y0'], 2), round(o['y0'], 2))][f] += 1
NM = {'door': 'Porta', 'window': 'Janela', 'glass': 'Porta de correr de vidro'}
rows = [['TIPO', 'LARG. (m)', 'ALT. (m)', 'PEIT. (m)', 'TÉRREO', '1º', '2º', '3º', 'COB.', 'TOTAL']]
for (t, wd, ht, sl), v in sorted(agg.items(), key=lambda kv: (kv[0][0], -kv[0][1])):
    rows.append([NM[t], f2(wd), f2(ht), f2(sl), v[0], v[1], v[2], v[3], v[4], sum(v)])
tabela(s, 32, 278, rows, [50, 20, 20, 20, 17, 12, 12, 12, 14, 16], fs=5.6, rh=5.0)
notes(s, 32, 278 - 5.0 * (len(rows) + 2), [('ESPECIFICAÇÕES (conforme modelo 3D)', True), ('• Fachada frontal (entrada, 11,00 m): granito preto absoluto.', False),
                                           ('• Fachada dos fundos (loja, 13,00 m): tijolo à vista.', False), ('• Paredes laterais externas e paredes dos corredores: textura cinza claro.', False),
                                           ('• Forro: gesso (drywall) branco rebaixado, pé-direito acabado 2,70 m, iluminação LED embutida.', False),
                                           ('• Pé-direito 3,00 m entre pisos (laje de 15 cm). Varandas: no máximo 0,70 m, dentro do lote, guarda-corpo em vidro.', False),
                                           ('• Pisos: porcelanato polido em apartamentos, corredores e varandas; banheiros em cerâmica.', False), ('• Escada do condomínio: granito preto absoluto.', False),
                                           ('• Cobertura: telhado de uma água em telha de zinco preta; 3 churrasqueiras, pia e 3 banheiros.', False),
                                           ('• Quadro de esquadrias e acabamentos extraídos do modelo 3D; não confirmados em projeto executivo.', False)], fs=6.2)
figs.append(fig)

assert len(figs) == NSHEETS, len(figs)
with PdfPages(O + 'Plantas_VM_Veiculos.pdf') as pdf:
    for i, fg in enumerate(figs):
        pdf.savefig(fg)
        if i in (0, 2, 4): fg.savefig(O + f'prev_{i + 1}.png', dpi=75)
        plt.close(fg)
print('ok', len(figs))
