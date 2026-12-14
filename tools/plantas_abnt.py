import json, math, collections
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon, Rectangle, Arc, Circle, Ellipse
from matplotlib.backends.backend_pdf import PdfPages
O = 'E:/_Sistema/Temp/claude/9519414f725d5b3e/d5555cff-69c5-4709-b676-216bddb823a1/scratchpad/'
D = json.load(open(O + 'model_dump.json')); LY = json.load(open(O + 'layout_dump.json'))
plt.rcParams['font.family'] = ['Arial', 'DejaVu Sans']; plt.rcParams['pdf.fonttype'] = 42
INK, WALL, GREY = '#101215', '#23262b', '#8a8f96'
f2 = lambda v: f'{v:.2f}'.replace('.', ',')
T = lambda p: (-p[0], p[1])   # planta: x invertido (giro de 180°) -> entrada (z-) embaixo, lado da loja (z+) em cima
lot, Sw, xc, c, world = LY['lot'], LY['Sw'], LY['xc'], LY['c'], LY['world']
rowsS = {int(k): v for k, v in LY['sides'].items()}
UL, UR = LY['util']['-1'], LY['util']['1']
DATE = '14/12/2026'
NSHEETS = 9
R = D['rooms']; FURN = D['furn']; CARS = D.get('cars', [])
apts = D['info']['apts']; INFO = D['info']
zB, zF, zP, zsF = INFO['zB'], INFO['zF'], INFO['zP'], Sw[0][1]
zsI = zsF - LY['STAIR_LEN']

# paleta viva
COL = {'sala': '#f0e4cc', 'quarto': '#f3e9d9', 'banheiro': '#bfe0e6', 'varanda': '#d5dbe0', 'circulacao': '#e3e6ea', 'servico': '#ebe4d2', 'comercial': '#dfe6ee',
       'wc': '#bfe0e6', 'jardim': '#d3e6c3', 'lazer': '#e9f0e0', 'churrasqueira': '#e3d6c6'}
NAMES = {'Sala com cozinha integrada': 'SALA COM COZINHA\nINTEGRADA', 'Quarto 1': 'QUARTO 1', 'Quarto 2': 'QUARTO 2', 'Jardim de inverno': 'JARDIM DE\nINVERNO', 'Banheiro': 'BANHEIRO', 'Corredor': 'CORREDOR', 'Escada em U': 'ESCADA',
         'Hall + Escada do Condomínio': 'HALL + ESCADA', 'Bicicletário / Depósito': 'BICICLETÁRIO /\nDEPÓSITO', 'Lixo e Zeladoria': 'LIXO E\nZELADORIA',
         'Depósito do condomínio (sobre a loja)': 'DEPÓSITO DO\nCONDOMÍNIO', 'Casa de máquinas e reservatório (sobre a loja)': 'CASA DE MÁQUINAS\nE RESERVATÓRIO',
         'Supremo Veículos': 'SUPREMO VEÍCULOS', 'WC': 'WC', 'Sacada': 'SACADA', 'Área de lazer': 'ÁREA DE LAZER'}


def edge_z(P, i, x):
    a, b = P[i], P[(i + 1) % len(P)]
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])


def pa(P):
    return abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))) / 2


def room_area(r):
    return r.get('area') or r['w'] * r['d']


# ---------------- folha ----------------
def sheet(title, scale, n):
    fig = plt.figure(figsize=(420 / 25.4, 297 / 25.4))
    s = fig.add_axes([0, 0, 1, 1]); s.set_xlim(0, 420); s.set_ylim(0, 297); s.axis('off')
    s.add_patch(Rectangle((25, 10), 385, 277, fill=False, ec=INK, lw=1.6))
    x0, y0, w, h = 235, 10, 175, 36
    s.add_patch(Rectangle((x0, y0), w, h, fc='white', ec=INK, lw=1.1, zorder=10))
    for yy in (y0 + 12, y0 + 24):
        s.plot([x0, x0 + w], [yy, yy], color=INK, lw=.6, zorder=11)
    for xx in (x0 + 105, x0 + 140):
        s.plot([xx, xx], [y0, y0 + 24], color=INK, lw=.6, zorder=11)
    t_ = lambda x, y, t, **k: s.text(x, y, t, zorder=12, **k)
    t_(x0 + 3, y0 + 31, 'SUPREMO VEÍCULOS · RESIDENCIAL SUPREMO', fontsize=9, weight='bold', va='center')
    t_(x0 + 3, y0 + 26.3, 'Matrícula 67.124 · 275,00 m² · gerado a partir do modelo 3D', fontsize=5.5, va='center', color='#444')
    t_(x0 + 3, y0 + 20, 'CONTEÚDO', fontsize=4.8, color='#555'); t_(x0 + 3, y0 + 14.2, title, fontsize=7.6, weight='bold')
    t_(x0 + 108, y0 + 20, 'ESCALA', fontsize=4.8, color='#555'); t_(x0 + 108, y0 + 14.2, scale, fontsize=8, weight='bold')
    t_(x0 + 143, y0 + 20, 'FOLHA', fontsize=4.8, color='#555'); t_(x0 + 143, y0 + 14.2, f'{n:02d}/{NSHEETS:02d}', fontsize=8, weight='bold')
    t_(x0 + 3, y0 + 8, 'UNIDADES: metros (cotas) · DATA: ' + DATE, fontsize=5.5)
    t_(x0 + 3, y0 + 3.2, 'Representação conforme NBR 6492 · folha conforme NBR 10068 · RT/CREA: a definir · Norte: não informado', fontsize=5, color='#444')
    t_(x0 + 108, y0 + 8, 'DESENHO', fontsize=4.8, color='#555'); t_(x0 + 108, y0 + 3.2, 'Modelo 3D', fontsize=6.5)
    return fig, s


def plan_ax(fig, xmm, ymm, xr, yr, N):
    k = 1000.0 / N
    w, h = (xr[1] - xr[0]) * k, (yr[1] - yr[0]) * k
    ax = fig.add_axes([xmm / 420, ymm / 297, w / 420, h / 297]); ax.set_xlim(*xr); ax.set_ylim(*yr); ax.axis('off')
    return ax


# ---------------- desenho ----------------
def poly(ax, P, fc=WALL, ec=INK, lw=.5, z=3, **kw):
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
        ax.add_patch(Polygon([pt(s0, t / 2), pt(s1, t / 2), pt(s1, -t / 2), pt(s0, -t / 2)], closed=True, fc=WALL, ec=INK, lw=.5, zorder=3))

    for o in ops:
        rect(cur, o['s0']); cur = o['s1']; s0, s1 = o['s0'], o['s1']
        if o['type'] in ('window', 'glass'):
            ax.add_patch(Polygon([pt(s0, t / 2), pt(s1, t / 2), pt(s1, -t / 2), pt(s0, -t / 2)], closed=True, fc='#cfe8f6', ec=INK, lw=.45, zorder=3.5))
            line(ax, pt(s0, 0), pt(s1, 0), lw=.5, color='#2f6f9f', z=3.6)
            if o['type'] == 'glass' and (s1 - s0) > 1.6:
                line(ax, pt(s0, t / 4), pt((s0 + s1) / 2 + .05, t / 4), lw=1.0, color='#1f4f73', z=3.7)
        elif o['type'] == 'door':
            ax.add_patch(Polygon([pt(s0, t / 2), pt(s1, t / 2), pt(s1, -t / 2), pt(s0, -t / 2)], closed=True, fc='white', ec=INK, lw=.4, zorder=3.5))
            tw = o.get('toward') or [0, 1]
            td = T(tw); m = math.hypot(*td) or 1; td = (td[0] / m, td[1] / m)
            H = pt(s0, 0); W = s1 - s0
            line(ax, H, (H[0] + td[0] * W, H[1] + td[1] * W), lw=1.0, color='#7a4a21', z=4)
            a1 = math.degrees(math.atan2(td[1], td[0])); a2 = math.degrees(math.atan2(u[1], u[0]))
            df = (a2 - a1 + 180) % 360 - 180
            t1, t2 = (a1, a1 + df) if df > 0 else (a1 + df, a1)
            ax.add_patch(Arc(H, 2 * W, 2 * W, theta1=t1, theta2=t2, lw=.4, color='#7a4a21', zorder=4, ls=(0, (3, 2))))
    rect(cur, L)


def stairs(ax):
    n, tread, zb = 8, .28, zsI + .12
    for xcen in (xc - .3, xc + .3):
        poly(ax, [(xcen - .25, zb), (xcen + .25, zb), (xcen + .25, zb + n * tread), (xcen - .25, zb + n * tread)], fc='#f4f4f4', lw=.5, z=2.6)
        for k in range(1, n):
            line(ax, T((xcen - .25, zb + k * tread)), T((xcen + .25, zb + k * tread)), lw=.3)
    poly(ax, [(xc - c / 2 + .06, zb + n * tread), (xc + c / 2 - .06, zb + n * tread), (xc + c / 2 - .06, zsF), (xc - c / 2 + .06, zsF)], fc='#ececec', lw=.4, z=2.6)
    ax.annotate('', xy=T((xc - .3, zb + n * tread - .15)), xytext=T((xc - .3, zb + .15)), arrowprops=dict(arrowstyle='-|>', lw=.6, color=INK, mutation_scale=6), zorder=5)
    ax.text(*T((xc + .3, zb + n * tread / 2)), 'SOBE', fontsize=4, rotation=90, ha='center', va='center', zorder=5)


def bands(ax, f):
    if f in (0, 'L'):
        a, b = ([lot[3], lot[0], Sw[0], Sw[3]], [lot[1], lot[2], Sw[2], Sw[1]])
        if f == 'L':
            clip = lambda P: [(x, max(z, zP - .1)) for x, z in P]
            a, b = clip(a), clip(b)
        poly(ax, a); poly(ax, b); return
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


# ---- móveis em planta (símbolos coloridos) ----
def loc(f, dx, dz):
    """ponto local (dx ao longo do eixo local x, dz ao longo de z) -> plano da planta"""
    s, c_ = math.sin(f['yaw']), math.cos(f['yaw'])
    wx = f['x'] + dx * c_ + dz * s
    wz = f['z'] - dx * s + dz * c_
    return T((wx, wz))


def lrect(ax, f, dx0, dx1, dz0, dz1, fc, ec=INK, lw=.35, z=5):
    ax.add_patch(Polygon([loc(f, dx0, dz0), loc(f, dx1, dz0), loc(f, dx1, dz1), loc(f, dx0, dz1)], closed=True, fc=fc, ec=ec, lw=lw, zorder=z))


def lcirc(ax, f, dx, dz, r, fc, ec=INK, lw=.3, z=6):
    ax.add_patch(Circle(loc(f, dx, dz), r, fc=fc, ec=ec, lw=lw, zorder=z))


def draw_furn(ax, f):
    k, lw_, ld = f['k'], f['lw'], f['ld']
    h, d = lw_ / 2, ld / 2
    if k == 'bed':
        lrect(ax, f, -h, h, -d, d, '#c4694c')
        for sx in (-.36, .36): lrect(ax, f, sx - .27, sx + .27, -d + .12, -d + .5, '#efe3cc')
        lrect(ax, f, -h, h, -d + .02, -d + .08, '#7b4b33', lw=.25)
        lrect(ax, f, -h + .04, h - .04, -d + .62, d - .04, '#d9805f', lw=.25)
    elif k == 'sofa':
        lrect(ax, f, -h, h, -d, d, '#cdbb9d')
        lrect(ax, f, -h, h, -d, -d + .2, '#b9a583'); lrect(ax, f, -h, -h + .2, -d, d, '#b9a583'); lrect(ax, f, h - .2, h, -d, d, '#b9a583')
        lrect(ax, f, -h + .22, h - .22, -d + .22, d - .04, '#e0d0b3', lw=.25)
    elif k == 'tv':
        lrect(ax, f, -h, h, -d, d, '#7d8087'); lrect(ax, f, -h * .72, h * .72, -d + .05, -d + .1, '#111')
    elif k == 'coffee':
        lrect(ax, f, -h, h, -d, d, '#ffffff'); lrect(ax, f, -h + .06, h - .06, -d + .06, d - .06, '#eef1f4', lw=.2)
    elif k == 'kitchen':
        lrect(ax, f, -h, h, -d, d, '#8aa37d'); lrect(ax, f, -h, h, -d + .02, d, '#f2f2ee', lw=.25)
        lrect(ax, f, -h / 2 - .22, -h / 2 + .22, -.17, .17, '#c9ced6'); lcirc(ax, f, -h / 2, 0, .035, '#6b7380')
        lrect(ax, f, h / 2 - .25, h / 2 + .25, -.23, .23, '#17191c')
        for ax_, az_ in [(-.1, -.1), (-.1, .1), (.1, -.1), (.1, .1)]: lcirc(ax, f, h / 2 + ax_, az_, .05, '#444', lw=.2)
    elif k == 'fridge':
        lrect(ax, f, -h, h, -d, d, '#c4c9d1'); line(ax, loc(f, -h, 0), loc(f, h, 0), lw=.3, color='#5d636c', z=6)
    elif k == 'toilet':
        lrect(ax, f, -.19, .19, -d, -d + .17, '#ffffff')
        ax.add_patch(Ellipse(loc(f, 0, .12), .36, .5, angle=math.degrees(f['yaw']), fc='#ffffff', ec=INK, lw=.35, zorder=5))
    elif k == 'basin':
        ax.add_patch(Ellipse(loc(f, 0, 0), .5, .4, angle=math.degrees(f['yaw']), fc='#ffffff', ec=INK, lw=.35, zorder=5)); lcirc(ax, f, 0, -.08, .02, '#6b7380')
    elif k == 'shower':
        lrect(ax, f, -h, h, -d, d, '#e8f4f8'); line(ax, loc(f, -h, -d), loc(f, h, d), lw=.25, color='#5d9bb0', z=6); line(ax, loc(f, h, -d), loc(f, -h, d), lw=.25, color='#5d9bb0', z=6); lcirc(ax, f, 0, 0, .04, '#6b7380')
    elif k == 'wardrobe':
        lrect(ax, f, -h, h, -d, d, '#b79d7d'); line(ax, loc(f, 0, -d), loc(f, 0, d), lw=.3, color='#5b4a36', z=6)
    elif k == 'night':
        lrect(ax, f, -h, h, -d, d, '#b79d7d'); lcirc(ax, f, 0, 0, .07, '#f3e7c8')
    elif k == 'plant':
        for dx, dz, r in [(0, 0, .2), (.12, .1, .13), (-.12, .1, .13), (0, -.14, .13)]: lcirc(ax, f, dx, dz, r, '#5f9a45', lw=.2)


def draw_cars(ax):
    for cr in CARS:
        f = {'x': cr['x'], 'z': cr['z'], 'yaw': cr['yaw']}
        lrect(ax, f, -.9, .9, -2.2, 2.2, cr['color'], lw=.5, z=5)
        lrect(ax, f, -.72, .72, -.7, .55, '#2b3440', lw=.3, z=6)
        lrect(ax, f, -.66, .66, .62, 1.05, '#aebccb', lw=.25, z=6)


def labels(ax, f, fs=4.8):
    for r in R:
        if r['floor'] != f:
            continue
        k = r['kind']; x, y = T((r['cx'], r['cz']))
        if 'kindLabel' in r:
            ax.text(x, y + .55, r['kindLabel'].upper(), fontsize=3.8, ha='center', va='center', zorder=8, weight='bold', color='#1a3d7c' if r['kindLabel'] == 'água' else '#7a5a00'); continue
        if k in ('lazer', 'churrasqueira') or r['name'].startswith('Recuo'):
            continue
        nm = NAMES.get(r['name'], r['name'].upper())
        if r['name'] == 'Sacada':
            ax.text(x, y, f"SACADA\n{f2(room_area(r))} m²", fontsize=fs - .8, ha='center', va='center', zorder=8, weight='bold', color='#333'); continue
        if k == 'sala':
            nm = r['aptName'].split(' · ')[0].upper() + '\n' + nm
        ax.text(x, y, f"{nm}\n{f2(room_area(r))} m²", fontsize=fs, ha='center', va='center', zorder=8, color=INK, linespacing=1.15, weight='bold' if k == 'sala' else 'normal')


def fill_rooms(ax, f):
    for r in R:
        if r['floor'] != f or r['kind'] in ('lazer',) or r['name'].startswith(('Recuo', 'Medidor')):
            continue
        if 'poly' in r and r['poly']:
            poly(ax, r['poly'], fc=COL.get(r['kind'], '#eee'), ec='none', lw=0, z=1.2)
        else:
            ax.add_patch(Rectangle(T((r['cx'] + r['w'] / 2, r['cz'] - r['d'] / 2)), r['w'], r['d'], fc=COL.get(r['kind'], '#eee'), ec='none', zorder=1.2))


def dim(ax, p1, p2, off, txt, fs=4.8, side=1, auto=False):
    a, b = T(p1), T(p2); L = math.hypot(b[0] - a[0], b[1] - a[1])
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); n = (-u[1] * side, u[0] * side)
    if auto:
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if math.hypot(mx + n[0], my + n[1] + .35) < math.hypot(mx, my + .35):
            n = (-n[0], -n[1])
    A = (a[0] + n[0] * off, a[1] + n[1] * off); B = (b[0] + n[0] * off, b[1] + n[1] * off)
    line(ax, A, B, lw=.4, z=7, color='#b3261e')
    for P0, P in ((a, A), (b, B)):
        line(ax, (P0[0] + n[0] * .12, P0[1] + n[1] * .12), (P[0] + n[0] * .2, P[1] + n[1] * .2), lw=.3, z=7, color='#b3261e')
        line(ax, (P[0] - u[0] * .1 - n[0] * .1, P[1] - u[1] * .1 - n[1] * .1), (P[0] + u[0] * .1 + n[0] * .1, P[1] + u[1] * .1 + n[1] * .1), lw=.8, z=7, color='#b3261e')
    ang = math.degrees(math.atan2(u[1], u[0]))
    if ang > 90 or ang < -90:
        ang += 180
    ax.text((A[0] + B[0]) / 2 + n[0] * .08, (A[1] + B[1]) / 2 + n[1] * .08, txt, fontsize=fs, rotation=ang, ha='center', va='bottom', zorder=8, rotation_mode='anchor', color='#b3261e', weight='bold', bbox=dict(fc='white', ec='none', pad=.3))


def chain(ax, pts, x, off, side=1, fs=4.6):
    for i in range(len(pts) - 1):
        d = pts[i + 1] - pts[i]
        if d > .3:
            dim(ax, (x, pts[i]), (x, pts[i + 1]), off, f2(d), fs, side)


def draw_floor(ax, f, labels_on=True, furn=True, only_apt=None):
    fill_rooms(ax, f)
    if f == 0:
        strip = [p for p in INFO.get('strip', [])]
    bands(ax, f)
    di = 5 if f == 'L' else f
    for w in D['dimWalls'][di]:
        draw_wall(ax, w)
    if f in (0, 1, 2, 3):
        stairs(ax)
    for r in R:
        if r['floor'] == f and r['kind'] == 'varanda' and 'poly' in r:
            far = sorted(r['poly'], key=lambda p: -abs(p[1]))[:2]; line(ax, T(far[0]), T(far[1]), lw=1.5, z=5)
    if furn and f in (1, 2, 3):
        for it in FURN:
            if it['floor'] == f and (only_apt is None or it['apt'] == only_apt):
                draw_furn(ax, it)
    if f == 'L':
        draw_cars(ax)
    if labels_on:
        labels(ax, f)


def row_chain_pts():
    r = rowsS[-1]; z = [edge_z(lot, 2, r[0]['xo'])]
    for rw in r:
        z += [rw['z0'], rw['z1']]
    z.append(edge_z(lot, 0, r[2]['xo']))
    return z


def notes(s, x, y, lines, fs=6):
    for i, (t, b) in enumerate(lines):
        s.text(x, y - i * 4.6, t, fontsize=fs, weight='bold' if b else 'normal', va='top')


def tabela(s, x, y, rows, widths, fs=5.6, rh=5.2):
    xx = [x]
    for w in widths:
        xx.append(xx[-1] + w)
    for i, r in enumerate(rows):
        yy = y - i * rh
        s.add_patch(Rectangle((x, yy - rh), sum(widths), rh, fc='#15171a' if i == 0 else ('#f6f7f8' if i % 2 else 'white'), ec=INK, lw=.4))
        for j, v in enumerate(r):
            s.text(xx[j] + 1.2, yy - rh / 2, str(v), fontsize=fs, va='center', color='white' if i == 0 else INK, weight='bold' if i == 0 else 'normal')
        for j in range(1, len(widths)):
            s.plot([xx[j]] * 2, [yy, yy - rh], color=INK, lw=.3)


def sumk(f, kind):
    return sum(room_area(r) for r in R if r['floor'] == f and r['kind'] == kind)


util = sum(a['util'] for a in apts)
figs = []
XR, YR = (-11.4, 10.6), (-16.4, 15.4)


def floor_sheet(n, f, title, dims=True):
    fig, s = sheet(title, '1:125', n)
    ax = plan_ax(fig, 46, 14, XR, YR, 125)
    # divisa do terreno (tracejada) e recuo
    ax.add_patch(Polygon([T(p) for p in world], closed=True, fc='none', ec='#b3261e', lw=.7, ls=(0, (6, 3)), zorder=2))
    draw_floor(ax, f)
    if dims:
        dim(ax, lot[3], lot[2], 1.2, f2(math.dist(lot[3], lot[2])), 5.2, side=-1, auto=True)
        dim(ax, lot[0], lot[1], 1.2, f2(math.dist(lot[0], lot[1])), 5.2, side=1, auto=True)
        dim(ax, lot[3], lot[0], 1.2, f2(math.dist(lot[3], lot[0])), 5.2, side=1, auto=True)
        dim(ax, lot[2], lot[1], 1.2, f2(math.dist(lot[2], lot[1])), 5.2, side=-1, auto=True)
    if f in (1, 2, 3):
        chain(ax, row_chain_pts(), -6.3, 2.6, side=1)
        for sd in (-1, 1):
            rr = rowsS[sd]
            for rw in rr[:2]:
                dim(ax, (rw['xi'], rw['z1'] + .075), (rw['xo'], rw['z1'] + .075), 0, f2(abs(rw['xo'] - rw['xi'])), 4.4, side=1)
            rw = rr[2]
            dim(ax, (rw['xi'], rw['z0'] - .075), (rw['xo'], rw['z0'] - .075), 0, f2(abs(rw['xo'] - rw['xi'])), 4.4, side=-1)
    return fig, s, ax


# 1) implantação
fig, s = sheet('IMPLANTAÇÃO E QUADRO DE ÁREAS', '1:200', 1)
ax = plan_ax(fig, 46, 40, (-11, 11), (-14.5, 14.5), 200)
poly(ax, world, fc='#eef3e4', lw=1.2, z=1)
poly(ax, lot, fc='#cdd2d8', lw=.9, z=2)
strip = [p for p in world]
ax.add_patch(Polygon([T(p) for p in world], closed=True, fc='none', ec='#b3261e', lw=1.0, ls=(0, (6, 3)), zorder=5))
ax.text(*T((0, 0.5)), 'PROJEÇÃO DA EDIFICAÇÃO\n(fachadas retas · sacadas de 0,70 m)', fontsize=6, ha='center', va='center', zorder=6, weight='bold')
ax.text(*T((0, zB - .55)), 'RECUO FRONTAL 1,00 m\n(medidores de água e energia)', fontsize=4.6, ha='center', va='center', zorder=6, color='#1a3d7c')
dim(ax, world[3], world[2], 1.8, f2(math.dist(world[3], world[2])) + '  (FUNDOS DA MATRÍCULA · ENTRADA, NÍVEL 0,00)', 5.2, side=-1, auto=True)
dim(ax, world[0], world[1], 1.8, f2(math.dist(world[0], world[1])) + '  (FRENTE DA MATRÍCULA · LOJA, COTA -5,50)', 5.2, side=1, auto=True)
dim(ax, world[3], world[0], 1.8, f2(math.dist(world[3], world[0])) + '  (LADO DIREITO)', 5.2, side=1, auto=True)
dim(ax, world[2], world[1], 1.8, f2(math.dist(world[2], world[1])) + '  (LADO ESQUERDO)', 5.2, side=-1, auto=True)
foot, wa = LY['foot_area'], pa(world)
rows = [['QUADRO DE ÁREAS', 'm²'], ['Terreno (matrícula 67.124)', f2(wa)], ['Projeção da edificação (por pavimento)', f2(foot)], ['Taxa de ocupação (projeção ÷ terreno)', f2(100 * foot / wa) + ' %'],
        ['Loja Supremo Veículos (cota -5,50)', f2(sumk('L', 'comercial'))], ['Recuo frontal de 1,00 m (nível 0,00)', f2(sum(room_area(r) for r in R if r['floor'] == 0 and r['name'].startswith('Recuo')))],
        [f'Pav. tipo: 6 aptos ({f2(UL)} / {f2(UR)} m² úteis cada)', f2(util)], ['Pav. tipo: 6 sacadas (0,70 m de profundidade)', f2(sumk(1, 'varanda'))],
        ['Pav. tipo: corredor e escada', f2(sumk(1, 'circulacao'))], ['Total de apartamentos (3 pav. × 6)', '18'], ['Área útil residencial total (18 aptos)', f2(util * 3)],
        ['Cobertura: área de lazer (telhado zinco preto)', f2(sumk(4, 'lazer'))]]
tabela(s, 235, 270, rows, [112, 28], fs=6, rh=6.4)
notes(s, 235, 188, [('OBSERVAÇÕES', True), ('1. Matrícula 67.124: 13,00 m de frente, 25,07 m (lado direito), 21,85 m (lado esquerdo), 11,00 m aos fundos, 275,00 m².', False),
                    ('2. Entrada do condomínio no lado de 11,00 m, nível 0,00. Loja pela rua do lado de 13,00 m, na cota -5,50 (desnível de 5,50 m).', False),
                    ('3. Recuo frontal de 1,00 m com medidores de água (lado direito de quem entra) e energia (lado esquerdo) em painéis nas divisas laterais.', False),
                    ('4. Fachadas retas para as sacadas terem 0,70 m: sobram cunhas livres do lote junto à divisa de 11,00 m.', False),
                    ('5. Corredor no mínimo (1,20 m); 6 aptos por andar com a maior área útil que cabe.', False),
                    ('6. Recuos legais e taxa de ocupação NÃO foram verificados. Norte solar não informado.', False), ('7. Áreas obtidas do modelo 3D; conferir antes de qualquer aprovação.', False)])
figs.append(fig)

# 2) planta da loja
fig, s, ax = floor_sheet(2, 'L', 'PLANTA BAIXA · LOJA (COTA -5,50)')
ax.text(*T((0, zF + .85)), 'RUA DA LOJA · ENTRADA (COTA -5,50)', fontsize=5.4, ha='center', weight='bold')
notes(s, 235, 270, [('NOTAS', True), ('• Loja Supremo Veículos no nível da rua do lado de 13 m (cota -5,50), sob o 1º pavimento (nível 0,00).', False),
                    ('• Pé-direito de 5,35 m; forro de gesso branco com iluminação LED.', False), ('• Fachada em granito preto (igual à entrada) com vitrines e porta; placa SUPREMO VEÍCULOS.', False),
                    ('• Desnível de 5,50 m em relação à entrada do condomínio (nível 0,00).', False)])
figs.append(fig)

# 4) pavimento tipo
fig, s, ax = floor_sheet(3, 1, 'PLANTA BAIXA · 1º PAV. (NÍVEL 0,00) E TIPO')
for r in R:
    if r['floor'] == 0 and r['name'].startswith('Recuo'):
        poly(ax, r['poly'], fc='#d9d3c3', ec='none', lw=0, z=1.3); ax.text(*T((0, zB - .5)), 'RECUO 1,00 m', fontsize=4.4, ha='center', va='center', zorder=8, color='#1a3d7c', weight='bold')
    if r['floor'] == 0 and r['name'].startswith('Medidor'):
        ax.add_patch(Rectangle(T((r['cx'] + .3, r['cz'] - .3)), .6, .6, fc='#2a72d6' if 'água' in r['name'] else '#e6b422', ec=INK, lw=.5, zorder=6))
for w in D['dimWalls'][0]:
    draw_wall(ax, w)
g_ = INFO.get('gate')
if g_:
    A_, B_ = g_['a'], g_['b']; L_ = g_['len']; ux, uz = (B_[0] - A_[0]) / L_, (B_[1] - A_[1]) / L_
    P_ = lambda t: (A_[0] + ux * t, A_[1] + uz * t)
    line(ax, T(P_(0)), T(P_(L_)), lw=2.2, color='#1d1f23', z=6)
    line(ax, T(P_(g_['tc'] - g_['doorW'] / 2)), T(P_(g_['tc'] + g_['doorW'] / 2)), lw=2.6, color='#a8764a', z=7)
    for t_ in (0.17, L_ - .17):
        px, pz = P_(t_); ax.add_patch(Rectangle(T((px + .17, pz - .17)), .34, .34, fc=WALL, ec=INK, lw=.5, zorder=8))
    for sa, sb in g_.get('sides', []):
        line(ax, T(sa), T(sb), lw=1.1, color='#2f8fbf', z=6)
    mx_, mz_ = P_(L_ * .25)
    ax.text(*T((mx_, mz_ - .95)), 'PORTÃO MODERNO · 11,00 m + CERCA ELÉTRICA · LATERAIS EM VIDRO', fontsize=4.8, ha='center', weight='bold', zorder=8, rotation=-math.degrees(g_['th']) * -1 if False else 0)
ax.text(*T((0, zB - 1.7)), 'ENTRADA DO CONDOMÍNIO · NÍVEL 0,00', fontsize=5.4, ha='center', weight='bold')
notes(s, 235, 270, [('NOTAS', True), (f'• 6 apartamentos por pavimento, {f2(UL)} m² (lado esq.) e {f2(UR)} m² (lado dir.) ÚTEIS cada, o máximo que cabe.', False),
                    ('• Larguras livres: ' + ' · '.join(f2(r['w']) for r in rowsS[-1] + rowsS[1]) + ' m (todas ≥ 4,00 m).', False),
                    ('• Corredor de 1,20 m (mínimo); escada em U no lado de 13 m (lances de 0,50 m: a verificar).', False),
                    ('• Portas 0,72 × 2,10 m. Janelas: cozinha e quarto 1,20 × 1,00 m; banheiro maxim-ar 0,60 × 0,60 m.', False),
                    ('• Sem janelas nas laterais externas. Sacadas só nas fachadas, com 0,70 m, paredes em gesso algodão egípcio e LED no teto.', False),
                    ('• Fachada de entrada: granito preto e cortina de vidro na largura do corredor.', False), ('• Forro de gesso branco rebaixado (2,70 m) com LED embutido.', False)])
rows = [['APTO', 'LARG.', 'COMPR.', 'ÚTIL (m²)']] + [[a['apt'].upper(), f2(a['w']), f2(a['l']), f2(a['util'])] for a in apts]
tabela(s, 235, 205, rows, [40, 28, 28, 32], fs=6, rh=5.6)
figs.append(fig)

# 5) cobertura
fig, s, ax = floor_sheet(4, 4, 'PLANTA BAIXA · COBERTURA (LAZER)')
for r in R:
    if r['floor'] == 4 and r['kind'] == 'churrasqueira':
        ax.add_patch(Rectangle(T((r['cx'] + r['w'] / 2, r['cz'] - r['d'] / 2)), r['w'], r['d'], fc='#e3d6c6', ec=INK, lw=.5, zorder=2))
        ax.text(*T((r['cx'], r['cz'])), '3 CHURRASQUEIRAS + PIA', fontsize=4.8, ha='center', va='center', rotation=90, zorder=6, weight='bold')
    if r['floor'] == 4 and r['kind'] == 'lazer':
        poly(ax, r['poly'], fc='#e9f0e0', ec='none', lw=0, z=1.1); ax.text(*T((-1.5, 4)), 'ÁREA DE LAZER', fontsize=6.5, ha='center', zorder=6, weight='bold')
notes(s, 235, 270, [('NOTAS', True), ('• Telhado de uma água em telha de zinco preta sobre toda a cobertura (projeção não representada).', False),
                    ('• 3 churrasqueiras, pia e 3 banheiros (portas 0,72 × 2,10 m).', False), ('• Platibanda: granito preto na fachada de entrada, granito preto também no lado da loja.', False)])
figs.append(fig)

# 6-8) apartamentos tipo
for idx, k in enumerate((0, 1, 2)):
    n = 5 + idx
    fig, s = sheet(f"APARTAMENTO TIPO {'ABC'[idx]} (APTO {2 * k + 1:02d})", '1:50', n)
    rw = rowsS[-1][k]
    xr = (-rw['xi'] - 1.0, -rw['xo'] + 3.4); yr = (rw['z0'] - (1.2 if k == 0 else .8), rw['z1'] + (1.2 if k == 2 else .8))
    ax = plan_ax(fig, 55, 20, xr, yr, 50)
    tag = f'Apto {2 * k + 1:02d}'
    mine = [r for r in R if r['floor'] == 1 and r['aptName'].startswith(tag)]
    for r in mine:
        poly(ax, r['poly'], fc=COL.get(r['kind'], '#eee'), ec='none', lw=0, z=1.2) if 'poly' in r else ax.add_patch(Rectangle(T((r['cx'] + r['w'] / 2, r['cz'] - r['d'] / 2)), r['w'], r['d'], fc=COL.get(r['kind'], '#eee'), ec='none', zorder=1.2))
    draw_floor(ax, 1, labels_on=False, only_apt=tag)
    for r in mine:
        x, y = T((r['cx'], r['cz']))
        if r['name'] == 'Sacada':
            ax.text(x, y, f"SACADA {f2(room_area(r))} m²", fontsize=6.2, ha='center', va='center', zorder=8, weight='bold')
        elif r['kind'] == 'sala':
            ax.text(x, y - .3, f"SALA COM COZINHA INTEGRADA\n{f2(room_area(r))} m²", fontsize=6.6, ha='center', va='center', zorder=8, weight='bold', bbox=dict(fc='#ffffffb0', ec='none', pad=1.2))
        elif r['kind'] == 'quarto':
            ax.text(x, y, f"{r['name'].upper()}\n{f2(room_area(r))} m²", fontsize=5.6, ha='center', va='center', zorder=8, weight='bold', bbox=dict(fc='#ffffffb0', ec='none', pad=1.0))
        elif r['kind'] == 'jardim':
            ax.text(x, y, f"JARDIM DE INVERNO · 0,60 m\n{f2(room_area(r))} m²", fontsize=4.4, ha='center', va='center', zorder=8, weight='bold', rotation=90, color='#2f5a22')
        else:
            ax.text(x, y, f"BANHEIRO\n{f2(room_area(r))} m²", fontsize=5.0, ha='center', va='center', zorder=8, weight='bold', bbox=dict(fc='#ffffffb0', ec='none', pad=.8))
    xo, xi = rw['xo'], rw['xi']
    dim(ax, (xi, rw['z1'] + .55), (xo, rw['z1'] + .55), 0, f2(abs(xo - xi)), 6.5, side=1)
    pts = sorted({round(v, 3) for r in mine if r['kind'] in ('sala', 'quarto', 'jardim') for v in (r['cz'] - r['d'] / 2, r['cz'] + r['d'] / 2)})
    for i in range(len(pts) - 1):
        dim(ax, (xo, pts[i]), (xo, pts[i + 1]), 1.9, f2(pts[i + 1] - pts[i]), 6.2, side=-1)
    dim(ax, (xo, pts[0]), (xo, pts[-1]), 2.9, f2(pts[-1] - pts[0]), 6.2, side=-1)
    a = apts[k]
    rows = [['AMBIENTE', 'ÁREA (m²)']]
    for r in mine:
        if r['name'] != 'Sacada':
            rows.append([NAMES.get(r['name'], r['name']).replace('\n', ' ').title(), f2(room_area(r))])
    rows.append(['ÁREA ÚTIL TOTAL', f2(a['util'])])
    rows.append(['Sacada (fora da área útil)', f2(sum(room_area(r) for r in mine if r['name'] == 'Sacada'))])
    tabela(s, 235, 270, rows, [80, 30], fs=6.2, rh=6)
    extra = [('• Sacada com 0,70 m (guarda-corpo de vidro, paredes em gesso algodão egípcio, LED no teto).', False)] if k != 1 else [('• Apartamento interno: sem sacada e sem fachada externa.', False)]
    notes(s, 235, 215, [('NOTAS', True), (f'• Apartamento {2 * k + 1:02d} (lado esquerdo); o {2 * k + 2:02d} é espelhado.', False),
                        ('• Portas 0,72 × 2,10 m. Janelas: cozinha e quarto 1 (corredor) 1,20 × 1,00 m; quarto 2 (jardim) 1,20 × 1,00 m; banheiro (jardim) maxim-ar 0,60 × 0,60 m.', False),
                        ('• 2 quartos por apartamento. Jardim de inverno de 0,60 m ao longo da parede lateral externa: as janelas do quarto 2 e do banheiro abrem para ele (precisa de abertura zenital/poço de ventilação).', False),
                        ('• A metragem total do apartamento não mudou em relação à planta de 1 quarto; só a divisão interna.', False),
                        ('• Forro de gesso rebaixado a 2,70 m com LED embutido.', False)] + extra)
    figs.append(fig)

# 9) corte esquemático (desnível)
fig, s = sheet('CORTE ESQUEMÁTICO · DESNÍVEL DE 5,50 m', '1:125', 8)
ax = plan_ax(fig, 40, 54, (-15.5, 14.5), (-7, 14.5), 125)
zN, zS = world[3][1], world[0][1]                                # rua da entrada (nível 0,00) e rua da loja (cota -5,50)
ax.add_patch(Rectangle((zN - 3, -7), zP - (zN - 3), 7, fc='#d9d1b8', ec='none', zorder=1))
ax.add_patch(Rectangle((zP, -7), zF + 3 - zP, 1.5, fc='#d9d1b8', ec='none', zorder=1))
ax.plot([zN - 3, zP], [0, 0], color=INK, lw=1.3, zorder=3); ax.plot([zF, zF + 3], [-5.5, -5.5], color=INK, lw=1.3, zorder=3)
ax.plot([zP, zF], [0, -5.5], color='#8a7a50', lw=.8, ls=(0, (5, 3)), zorder=1.5); ax.text(zP + 1.2, -.7, 'terreno natural (vizinhos)', fontsize=4.4, color='#6f6238', rotation=-24)
for y0_, y1_, fc in [(-5.5, 0, '#dfe6ee')]: ax.add_patch(Rectangle((zP, y0_), zF - zP, y1_ - y0_, fc=fc, ec=INK, lw=.9, zorder=2))
for i, (y0_, y1_) in enumerate([(0, 3), (3, 6), (6, 9)]):
    ax.add_patch(Rectangle((zB, y0_), zF - zB, y1_ - y0_, fc='#f3f0e8', ec=INK, lw=.9, zorder=2))
    ax.add_patch(Rectangle((zB, y1_ - .15), zF - zB, .15, fc=WALL, ec=INK, lw=.4, zorder=3))
ax.add_patch(Rectangle((zB, 9), zF - zB, .95, fc='#2b2d31', ec=INK, lw=.6, zorder=3))
ax.plot([zB, zF], [13.3, 12.1], color='#2b2d31', lw=2.2, zorder=3)
for zz, yy in [(zB + .3, 13.3 - .3 * 1.2 / (zF - zB)), (zF - .3, 12.1 + .3 * 1.2 / (zF - zB))]: ax.plot([zz, zz], [9.95, yy], color='#2b2d31', lw=1.4, zorder=3)
for yv, lab in [(-5.5, 'cota -5,50 (loja)'), (0, 'nível 0,00 (entrada · 1º pav.)'), (3, '+3,00 (2º pav.)'), (6, '+6,00 (3º pav.)'), (9, '+9,00 (cobertura)')]:
    ax.plot([zF + .3, zF + 2.2], [yv, yv], color='#b3261e', lw=.6, zorder=4); ax.text(zF + 2.3, yv, lab, fontsize=5, va='center', color='#b3261e', weight='bold')
dim_y = lambda x_, y0_, y1_, txt: (ax.plot([x_, x_], [y0_, y1_], color='#b3261e', lw=.5), ax.text(x_ + .15, (y0_ + y1_) / 2, txt, fontsize=5.4, rotation=90, va='center', color='#b3261e', weight='bold'))
dim_y(zP - .6, -5.5, 0, '5,50')
ax.text((zP + zF) / 2, -2.75, 'LOJA SUPREMO VEÍCULOS', fontsize=6, ha='center', weight='bold'); ax.text((zB + zF) / 2, 1.5, '1º PAVIMENTO · 6 APTOS', fontsize=6, ha='center'); ax.text((zB + zF) / 2, 4.5, '2º PAVIMENTO · 6 APTOS', fontsize=6, ha='center'); ax.text((zB + zF) / 2, 7.5, '3º PAVIMENTO · 6 APTOS', fontsize=6, ha='center')
ax.text(zN - 1.2, 1.0, 'ENTRADA DO\nCONDOMÍNIO\n(11 m)', fontsize=5, ha='center', weight='bold'); ax.text(zF + 1.6, -4.7, 'RUA DA LOJA\n(13 m)', fontsize=5, ha='center', weight='bold')
notes(s, 235, 270, [('NOTAS', True), ('• Corte esquemático ao longo do comprimento do lote (sentido entrada → loja), sem escala de espessuras.', False),
                    ('• Terreno a 0,00 até a divisória da loja e descendo 5,50 m até a rua do lado de 13 m.', False), ('• Pé-direito 3,00 m por pavimento (laje de 15 cm); loja com pé-direito de 5,35 m. Do lado de 13 m são 4 pavimentos (loja + 3); do lado de 11 m, 3 pavimentos.', False)])
figs.append(fig)

# 10) esquadrias e especificações
fig, s = sheet('QUADRO DE ESQUADRIAS E ESPECIFICAÇÕES', 'S/ ESCALA', 9)
agg = collections.defaultdict(lambda: [0, 0, 0, 0, 0, 0])
cols = {0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5}
for f in range(6):
    for w in D['dimWalls'][f]:
        for o in w.get('open', []):
            agg[(o['type'], round(o['s1'] - o['s0'], 2), round(o['y1'] - o['y0'], 2), round(o['y0'], 2))][f] += 1
NM = {'door': 'Porta', 'window': 'Janela', 'glass': 'Porta de correr de vidro / cortina'}
rows = [['TIPO', 'LARG. (m)', 'ALT. (m)', 'PEIT. (m)', 'LOJA', '1º', '2º', '3º', 'COB.', 'TOTAL']]
for (t, wd, ht, sl), v in sorted(agg.items(), key=lambda kv: (kv[0][0], -kv[0][1])):
    rows.append([NM[t], f2(wd), f2(ht), f2(sl), v[5], v[1], v[2], v[3], v[4], sum(v)])
tabela(s, 32, 278, rows, [56, 20, 20, 20, 14, 12, 12, 12, 14, 16], fs=5.6, rh=4.8)
notes(s, 32, 278 - 4.8 * (len(rows) + 2), [('ESPECIFICAÇÕES (conforme modelo 3D)', True), ('• Fachada de entrada (11 m): granito preto absoluto, com cortina de vidro na largura do corredor/escada; só as lajes aparecem em granito preto.', False),
                                           ('• Fachada do lado de 13 m: granito preto (igual à entrada) (loja na cota -5,50 com vitrines). Placa SUPREMO VEÍCULOS na loja e placa delicada RESIDENCIAL SUPREMO na entrada.', False),
                                           ('• Paredes laterais externas e paredes dos corredores: textura cinza claro. Paredes das sacadas: gesso cor algodão egípcio.', False),
                                           ('• Forro: gesso (drywall) branco rebaixado, pé-direito acabado 2,70 m, iluminação LED embutida; LED também no teto das sacadas e nas fachadas.', False),
                                           ('• Pé-direito 3,00 m entre pisos (laje de 15 cm). Sacadas de 0,70 m, dentro do lote, guarda-corpo de vidro.', False),
                                           ('• Portas 0,72 × 2,10 m; janelas de cozinha e quarto 1,20 × 1,00 m; janelas dos banheiros maxim-ar 0,60 × 0,60 m.', False),
                                           ('• Portão moderno de ponta a ponta (11,00 m, ripas pretas e portão social em madeira) com cerca elétrica sobre o portão e laterais fechadas em vidro; só na entrada do condomínio, sem muros. Recuo frontal de 1,00 m com medidores de água e energia em painéis nas divisas laterais.', False),
                                           ('• Pisos: porcelanato polido em apartamentos, corredores e sacadas; banheiros em cerâmica. Escada do condomínio: granito preto absoluto.', False),
                                           ('• Cobertura: telhado de uma água em telha de zinco preta; 3 churrasqueiras, pia e 3 banheiros.', False),
                                           ('• Quadro de esquadrias e acabamentos extraídos do modelo 3D; não confirmados em projeto executivo.', False)], fs=6.2)
figs.append(fig)

assert len(figs) == NSHEETS, len(figs)
with PdfPages(O + 'Plantas_VM_Veiculos.pdf') as pdf:
    for i, fg in enumerate(figs):
        pdf.savefig(fg)
        if i in (2, 3, 4, 5, 7): fg.savefig(O + f'prev_{i + 1}.png', dpi=75)
        plt.close(fg)
print('ok', len(figs))
