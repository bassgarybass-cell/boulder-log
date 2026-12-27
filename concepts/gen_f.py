# F-series renderer: pure vector (SVG) route illustration from f_geom.json. No photo pixels.
import json, numpy as np, sys
G = json.load(open('data/f_geom.json')); S = json.load(open('data/scene.json'))
HM = np.array(json.load(open('data/homog.json'))['warp_to_orig'])
TRI = json.load(open('data/tri_faces.json'))
Wd, Ht = 1080, 1920
TOP, BOT = 520, 1920 - 168

# ---------------- palettes ----------------
Y = dict(hi='#FFD54A', base='#F7B925', mid='#E29C14', deep='#BB780B', edge='#9A6107', bolt='#3A2804')
GREY_L = dict(hi='#E3E1DC', base='#CFCCC6', mid='#B9B6B0', deep='#9D9A94', edge='#77746E', bolt='#5E5B56')
GREY_D = dict(hi='#7A7E85', base='#62666C', mid='#51555A', deep='#3F4247', edge='#2C2E32', bolt='#2A2C30')
V = {
 'F1': dict(name='charcoal', bg='#16181B', planes=dict(left='#1B1D21', right='#121417', floor='#101113'),
            line='rgba(238,235,228,.50)', seam='rgba(238,235,228,.22)', bolts='rgba(238,235,228,.16)', grey=GREY_D,
            sh=('#000000', .42), dark=True),
 'F2': dict(name='paper', bg='#EEEBE4', planes=dict(left='#E8E4DC', right='#E5E1D8', floor='#E0DBD1'),
            line='rgba(27,28,30,.52)', seam='rgba(27,28,30,.22)', bolts='rgba(27,28,30,.20)', grey=GREY_L,
            sh=('#3A2E1C', .16)),
 'F3': dict(name='studio', bg='#E9E5DE', grad=True, planes=None, line=None, seam=None, bolts=None, grey=GREY_L,
            sh=('#4A3A22', .13), sh2=True),
 'F4': dict(name='pureflat', bg='#EEEBE4', planes=dict(left='#E8E4DC', right='#E5E1D8', floor='#E0DBD1'),
            line='rgba(27,28,30,.52)', seam='rgba(27,28,30,.22)', bolts='rgba(27,28,30,.20)', grey=GREY_L,
            sh=('#3A2E1C', .14), flat=True, ink='#1E1A14'),
}

f1 = lambda n: f'{n:.1f}'.rstrip('0').rstrip('.')
def P(pts): return ' '.join(f'{f1(x)},{f1(y)}' for x, y in pts)
def catmull(pts):
    n = len(pts); p = np.array(pts); d = f'M{f1(p[0][0])},{f1(p[0][1])}'
    for i in range(n):
        p0, p1, p2, p3 = p[(i-1) % n], p[i], p[(i+1) % n], p[(i+2) % n]
        c1 = p1 + (p2 - p0) / 6; c2 = p2 - (p3 - p1) / 6
        d += f'C{f1(c1[0])},{f1(c1[1])} {f1(c2[0])},{f1(c2[1])} {f1(p2[0])},{f1(p2[1])}'
    return d + 'Z'
def polyd(pts): return 'M' + 'L'.join(f'{f1(x)},{f1(y)}' for x, y in pts) + 'Z'
def lined(pts): return 'M' + 'L'.join(f'{f1(x)},{f1(y)}' for x, y in pts)

class Map:
    """scene(warp) coords -> card px; mode front = similarity; original = homography to photo then similarity"""
    def __init__(self, mode, fmt='9x16'):
        self.mode = mode
        if mode == 'front': BB = [40, 300, 1165, 1500]
        elif mode == 'sticker': BB = [120, 330, 1000, 1330]
        else: BB = [0, 640, 1206, 2260]   # original photo coords
        if mode == 'sticker':
            self.W, self.H = 1200, int(1200 * (BB[3]-BB[1]) / (BB[2]-BB[0])); self.s = 1200 / (BB[2]-BB[0])
            self.tx, self.ty = -BB[0] * self.s, -BB[1] * self.s; return
        top, bot = TOP, BOT
        self.s = min(Wd / (BB[2]-BB[0]) if mode == 'orig' else 9e9, (bot - top - 24) / (BB[3]-BB[1]))
        cx = 553 if mode == 'front' else 603 * 1.0 + 0
        if mode == 'orig': cx = (BB[0]+BB[2]) / 2
        self.tx = Wd / 2 - cx * self.s; self.ty = (top + bot) / 2 - (BB[1]+BB[3]) / 2 * self.s
    def raw(self, pts):
        p = np.array(pts, float).reshape(-1, 2)
        if self.mode == 'orig':
            q = np.c_[p, np.ones(len(p))] @ HM.T; p = q[:, :2] / q[:, 2:]
        return p
    def __call__(self, pts):
        p = self.raw(pts); return (p * self.s + [self.tx, self.ty]).tolist()
    def scale_at(self, x, y):
        a = np.array(self([[x, y], [x + 1, y], [x, y + 1]])); u, w = a[1]-a[0], a[2]-a[0]; return float(np.sqrt(abs(u[0]*w[1]-u[1]*w[0])))
    def orig_pts(self, pts):  # points given directly in original-photo coords (orig mode only)
        return (np.array(pts, float) * self.s + [self.tx, self.ty]).tolist()

def tone4(t, flat):
    if not flat: return t
    return {'hi': 'base', 'base': 'base', 'mid': 'shade', 'deep': 'shade'}[t]

def hold_svg(h, M, ramp, v, uid):
    flat = v.get('flat'); out = []
    R = dict(ramp); R['shade'] = ramp['mid'] if not flat else ramp['mid']
    od = catmull(M(h['outline']))
    out.append(f'<clipPath id="c{uid}"><path d="{od}"/></clipPath>')
    out.append(f'<path d="{od}" fill="{R["base"]}"/>')
    g = []
    order = {'mid': 0, 'deep': 1, 'hi': 2}
    for r in sorted(h['regions'], key=lambda r: order[r['tone']]):
        if flat and r['tone'] != 'mid': continue
        g.append(f'<path d="{catmull(M(r["pts"]))}" fill="{R[tone4(r["tone"], flat)]}"/>')
    out.append(f'<g clip-path="url(#c{uid})">' + ''.join(g) + '</g>')
    if h['bolt']:
        x, y, rr = h['bolt']; (cx, cy), = M([[x, y]]); k = M.scale_at(x, y)
        out.append(f'<circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(rr*k*1.05)}" fill="{ramp["bolt"]}"/>')
    if flat: out.append(f'<path d="{od}" fill="none" stroke="{v["ink"]}" stroke-width="2.4" stroke-linejoin="round"/>')
    else: out.append(f'<path d="{od}" fill="none" stroke="{ramp["edge"]}" stroke-opacity=".55" stroke-width="1.1"/>')
    return ''.join(out)

def vol_tone(f):
    if f['face'] == 'top': return 'base'
    L = f['L']; return 'hi' if L >= 172 else 'mid' if L >= 122 else 'deep'

def knob_svg(x, y, r, M, ramp, v):
    (cx, cy), = M([[x, y]]); k = M.scale_at(x, y); R = r * k * 1.08
    flat = v.get('flat')
    s = f'<circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(R)}" fill="{ramp["base"]}"/>'
    # shade crescent lower-right (light from top) = circle minus offset circle
    s += f'<clipPath id="k{int(x)}{int(y)}"><circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(R)}"/></clipPath>'
    s += f'<g clip-path="url(#k{int(x)}{int(y)})"><path fill-rule="evenodd" d="M{f1(cx-R*2)},{f1(cy-R*2)}h{f1(R*4)}v{f1(R*4)}h{f1(-R*4)}Z M{f1(cx-R*.26)},{f1(cy-R*.3)}m{f1(-R*.92)},0a{f1(R*.92)},{f1(R*.92)} 0 1,0 {f1(R*1.84)},0a{f1(R*.92)},{f1(R*.92)} 0 1,0 {f1(-R*1.84)},0" fill="{ramp["deep"] if not flat else ramp["mid"]}"/>'
    if not flat: s += f'<ellipse cx="{f1(cx-R*.32)}" cy="{f1(cy-R*.38)}" rx="{f1(R*.36)}" ry="{f1(R*.24)}" transform="rotate(-25 {f1(cx-R*.32)} {f1(cy-R*.38)})" fill="{ramp["hi"]}"/>'
    s += '</g>'
    s += f'<circle cx="{f1(cx+R*.05)}" cy="{f1(cy+R*.02)}" r="{f1(max(R*.16,1.8))}" fill="{ramp["bolt"]}"/>'
    s += f'<circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(R)}" fill="none" stroke="{v["ink"] if flat else ramp["edge"]}" stroke-opacity="{1 if flat else .5}" stroke-width="{2.0 if flat else 1}"/>'
    return s

def facet_group(faces, M, ramp, v, outer):
    flat = v.get('flat'); s = ''
    for f in faces:
        t = tone4(f['tone'], flat); col = ramp[t] if t in ramp else ramp['mid']
        s += f'<path d="{polyd(M(f["pts"]))}" fill="{col}" stroke="{col}" stroke-width=".8" stroke-linejoin="round"/>'
    # facet edges
    ec = v['ink'] if flat else ramp['edge']; eo = .9 if flat else .5
    for f in faces:
        s += f'<path d="{polyd(M(f["pts"]))}" fill="none" stroke="{ec}" stroke-opacity="{eo}" stroke-width="{1.4 if flat else 1.0}" stroke-linejoin="round"/>'
    s += f'<path d="{polyd(M(outer))}" fill="none" stroke="{ec}" stroke-opacity="{1 if flat else .7}" stroke-width="{2.4 if flat else 1.2}" stroke-linejoin="round"/>'
    return s

def hex_faces(vol):
    faces = []
    top = [f for f in vol['faces'] if f['face'] == 'top'][0]
    for f in vol['faces']:
        if f['face'] != 'top': faces.append({'pts': f['pts'], 'tone': vol_tone(f)})
    tp = np.array(top['pts']); c = tp.mean(0)
    h = tp[:, 1].max() - tp[:, 1].min()
    inset = c + 0.80 * (tp - c) + [0, -0.035 * h]
    faces.append({'pts': tp.tolist(), 'tone': 'base'})
    for k in range(6):
        q = [tp[k], tp[(k+1) % 6], inset[(k+1) % 6], inset[k]]
        my = (tp[k][1] + tp[(k+1) % 6][1]) / 2 - c[1]; mx = (tp[k][0] + tp[(k+1) % 6][0]) / 2 - c[0]
        # inner walls: a wall on the lower side of the pocket faces up -> but sits in shade of the rim (as photographed)
        t = 'deep' if my > 0.25 * h else 'mid' if my > -0.1 * h and mx > 0 else 'hi' if my < -0.25 * h else 'mid' if mx > 0 else 'hi'
        faces.append({'pts': [list(map(float, p)) for p in q], 'tone': t})
    faces.append({'pts': inset.tolist(), 'tone': 'base'})
    return faces

def silhouettes(M):
    out = []
    for h in G['holds']: out.append(catmull(M(h['outline'])))
    for vv in G['volumes']: out.append(polyd(M(vv['outer'])))
    out.append(polyd(M(TRI['outer'])))
    for x, y, r in G['knobs']:
        (cx, cy), = M([[x, y]]); R = r * M.scale_at(x, y) * 1.08
        out.append(f'M{f1(cx-R)},{f1(cy)}a{f1(R)},{f1(R)} 0 1,0 {f1(2*R)},0a{f1(R)},{f1(R)} 0 1,0 {f1(-2*R)},0Z')
    return out

def route_svg(M, v):
    s = ''
    sil = silhouettes(M)
    col, op = v['sh']; dx, dy = 5 * M.s, 9 * M.s
    if v.get('sh2'):  # studio: two flat offset layers (soft, still flat)
        s += f'<g fill="{col}" fill-opacity="{op*.55}" transform="translate({f1(dx*2.6)},{f1(dy*2.6)})">' + ''.join(f'<path d="{d}"/>' for d in sil) + '</g>'
    s += f'<g fill="{col}" fill-opacity="{op}" transform="translate({f1(dx)},{f1(dy)})">' + ''.join(f'<path d="{d}"/>' for d in sil) + '</g>'
    # grey triangle volume (support)
    s += facet_group(TRI['faces'], M, v['grey'], v, TRI['outer'])
    for i, vv in enumerate(G['volumes']):
        s += facet_group(hex_faces(vv), M, Y, v, vv['outer'])
    for x, y, r in G['knobs']: s += knob_svg(x, y, r, M, Y, v)
    for i, h in enumerate(G['holds']): s += hold_svg(h, M, Y, v, f'{M.mode}{i}')
    return s

def scene_lines(M, v):
    if not v.get('line'): return ''
    s = ''; W, H = S['W'], S['H']
    corner = S['seams'][0]['pts']; arete = [s_['pts'] for s_ in S['seams'] if s_['k'] == 'arete'][0]
    floor = [s_['pts'] for s_ in S['seams'] if s_['k'] == 'floor'][0]
    def xat(l, y): (x0, y0), (x1, y1) = l; return x0 + (x1 - x0) * (y - y0) / (y1 - y0)
    fy = lambda x: np.interp(x, [p[0] for p in floor], [p[1] for p in floor])
    yb = 1475
    if M.mode == 'orig':
        ytop = 6
    else: ytop = -300
    # extend lines (straight lines stay straight under homography)
    def ext(l, y0, y1): return [[xat(l, y0), y0], [xat(l, y1), y1]]
    cornerL = ext(corner, ytop, fy(xat(corner, 1460)))
    areteL = ext(arete, ytop, 1418)
    planes = v['planes']
    if planes:
        left = [[-400, ytop], cornerL[0], cornerL[1], [-400, fy(0)]]
        right = [areteL[0], [1700, ytop], [1700, 1492 + 0.226 * 535], [1165, 1492], areteL[1]]
        floorP = [[-400, 1470.2], [837.9, 1418], [1700, 1492 + 0.226 * 535], [1700, 2300], [-400, 2300]]
        for poly, k in ((left, 'left'), (right, 'right'), (floorP, 'floor')):
            s += f'<path d="{polyd(M(poly))}" fill="{planes[k]}"/>'
    if v.get('bolts'):
        bl = []; keep = []
        for b in sorted(S['bolts'], key=lambda b: b[2]):
            if not any(np.hypot(k[0]-b[0], k[1]-b[1]) < 16 for k in keep): keep.append(b)
        for b in keep:
            (x, y), = M([b[:2]]); r = 2.3 * M.s
            bl.append(f'<circle cx="{f1(x)}" cy="{f1(y)}" r="{f1(r)}"/>')
        s += f'<g fill="{v["bolts"]}">' + ''.join(bl) + '</g>'
    sw_s, sw_l = 1.5, 2.0
    for sm in S['seams'][1:5]:
        p = sm['pts']
        s += f'<path d="{lined(M(p))}" fill="none" stroke="{v["seam"]}" stroke-width="{sw_s}" stroke-linecap="round"/>'
    for l in (cornerL, areteL):
        s += f'<path d="{lined(M(l))}" fill="none" stroke="{v["line"]}" stroke-width="{sw_l}" stroke-linecap="round"/>'
    fl = [[-400, 1470.2 + (1470.2-1418)/837.9*400], [837.9, 1418], [1700, 1492 + 0.226 * 535]]
    s += f'<path d="{lined(M(fl))}" fill="none" stroke="{v["line"]}" stroke-width="{sw_l}" stroke-linejoin="round"/>'
    if M.mode == 'orig':  # lines only visible in the un-cropped original framing (original photo coords, LSD-traced)
        O = M.orig_pts
        s += f'<path d="{lined(O([[104,680],[1206,721]]))}" fill="none" stroke="{v["line"]}" stroke-width="{sw_l}" stroke-linecap="round"/>'
        s += f'<path d="{lined(O([[-20,605],[104,680]]))}" fill="none" stroke="{v["line"]}" stroke-width="{sw_l}" stroke-linecap="round"/>'
        s += f'<path d="{lined(O([[311,2182],[537,2283],[1206,2586]]))}" fill="none" stroke="{v["seam"]}" stroke-width="{sw_s}" stroke-linecap="round"/>'
    return s

def art_svg(key, mode='front', standalone=True):
    v = V[key]; M = Map(mode)
    defs = '''<radialGradient id="studio" cx="50%" cy="50%" r="75%"><stop offset="0" stop-color="#F7F4EF"/><stop offset=".6" stop-color="#EAE6DF"/><stop offset="1" stop-color="#D3CEC5"/></radialGradient>
<linearGradient id="fv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/><stop offset=".93" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="fh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".05" stop-color="#fff"/><stop offset=".95" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>''' + \
        f'<mask id="mv" maskUnits="userSpaceOnUse"><rect x="0" y="{TOP-30}" width="{Wd}" height="{BOT-TOP+60}" fill="url(#fv)"/></mask><mask id="mh" maskUnits="userSpaceOnUse"><rect x="0" y="0" width="{Wd}" height="{Ht}" fill="url(#fh)"/></mask>'
    if mode == 'orig':  # fade at the photo's own left/right edges too
        (x0, _), (x1, _) = M.orig_pts([[0, 0], [1206, 0]])
        defs += f'<linearGradient id="fo" gradientUnits="userSpaceOnUse" x1="{f1(x0)}" y1="0" x2="{f1(x1)}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".05" stop-color="#fff"/><stop offset=".95" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="mo" maskUnits="userSpaceOnUse"><rect width="{Wd}" height="{Ht}" fill="url(#fo)"/></mask>'
    bg = f'<rect width="{Wd}" height="{Ht}" fill="url(#studio)"/>' if v.get('grad') else f'<rect width="{Wd}" height="{Ht}" fill="{v["bg"]}"/>'
    ctx = scene_lines(M, v)
    wrap = f'<g mask="url(#mv)"><g mask="url(#mh)">' + (f'<g mask="url(#mo)">{ctx}</g>' if mode == 'orig' else ctx) + '</g></g>'
    body = bg + wrap + route_svg(M, v)
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{Wd}" height="{Ht}" viewBox="0 0 {Wd} {Ht}"><defs>{defs}</defs>{body}</svg>'

def sticker_svg(key='F2'):
    v = dict(V[key]); M = Map('sticker')
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{M.W}" height="{M.H}" viewBox="0 0 {M.W} {M.H}">{route_svg(M, v)}</svg>'

if __name__ == '__main__':
    import os
    os.makedirs('data/f_svg', exist_ok=True)
    jobs = sys.argv[1:] or ['F1:front', 'F2:front', 'F3:front', 'F4:front']
    for j in jobs:
        k, mode = j.split(':')
        if k == 'sticker': open(f'data/f_svg/sticker-{mode}.svg', 'w').write(sticker_svg(mode)); continue
        open(f'data/f_svg/{k}-{mode}.svg', 'w').write(art_svg(k, mode))
    print('ok', jobs)
