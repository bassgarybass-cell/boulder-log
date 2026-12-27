# F-series: geometric vectorization of the route (no photo pixels in output).
# outline from refined cutout mask -> smoothed contour; interior -> posterized tonal regions (k-levels on L)
import cv2, numpy as np, json
from scipy.ndimage import gaussian_filter1d, gaussian_filter
S = json.load(open('data/scene.json'))
im = cv2.imread('data/warp.jpg'); H, W = im.shape[:2]
R = cv2.imread('data/e_route.png', -1)
alpha = (R[..., 3] > 127).astype(np.uint8)
labE = cv2.cvtColor(R[..., :3], cv2.COLOR_BGR2LAB).astype(np.float32)
Lraw = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32)
Lc = labE[..., 0]  # lighting-corrected L from E pipeline

def pmask(p, d=0):
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.round(np.array(p)).astype(np.int32)], 1)
    return cv2.dilate(m, np.ones((2*d+1, 2*d+1), np.uint8)) if d else m

def contour(m, sig=1.6, step=1):
    cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cs: return None
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(np.float64)
    if len(c) < 8: return None
    c = np.stack([gaussian_filter1d(c[:, 0], sig, mode='wrap'), gaussian_filter1d(c[:, 1], sig, mode='wrap')], 1)
    # resample to ~every 'step*4' px then RDP-lite (keep for Catmull-Rom)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    n = max(10, int(d[-1] / 5))
    t = np.linspace(0, d[-1], n, endpoint=False)
    c = np.stack([np.interp(t, d, c[:, 0]), np.interp(t, d, c[:, 1])], 1)
    return (c + 0.5).round(2).tolist()

def smooth_bin(m, s):
    return (gaussian_filter(m.astype(np.float32), s) > 0.5).astype(np.uint8)

holds = [r for r in S['route'] if r['kind'] == 'hold']
vols = sorted([r for r in S['route'] if r['kind'] == 'volume'], key=lambda r: r['c'][0])
volmask = np.zeros((H, W), np.uint8)
for v in vols: volmask |= pmask(v['raw'], 4)
volmask |= pmask(json.load(open('data/e_meta.json'))['tri'], 2)

out = {'holds': [], 'volumes': [], 'knobs': [], 'tri': None}
# ---- organic holds
tiny = [h for h in holds if h['area'] < 1500]
for h in holds:
    if h in tiny:
        # split merged component between the two tiny holds by nearest polygon
        others = [t for t in tiny if t is not h]
        m = alpha & pmask(h['pts'], 4)
        if others:
            dm = cv2.distanceTransform(1 - pmask(h['pts']), cv2.DIST_L2, 5)
            do = cv2.distanceTransform(1 - pmask(others[0]['pts']), cv2.DIST_L2, 5)
            m &= (dm <= do).astype(np.uint8)
    else:
        n, lb = cv2.connectedComponents(alpha * (1 - volmask))
        cx, cy = map(int, h['c']); m = (lb == lb[cy, cx]).astype(np.uint8)
    m = smooth_bin(m, 1.5)
    area = int(m.sum())
    sig_tone = 3.0 if area > 2000 else 1.8
    Ls = gaussian_filter(np.where(m > 0, Lc, 0), sig_tone) / np.maximum(gaussian_filter(m.astype(np.float32), sig_tone), 1e-3)
    core = cv2.erode(m, np.ones((3, 3), np.uint8)) > 0
    vals = Ls[core]
    # 4 tonal bands per hold by quantiles (deep/mid/base/hi) -> robust to per-hold exposure
    q = np.quantile(vals, [0.14, 0.40, 0.84]) if area > 2000 else np.quantile(vals, [0.22, 0.55, 0.88])
    band = np.digitize(Ls, q)  # 0 deep,1 mid,2 base,3 hi
    regs = []
    for tone in (1, 0, 3):  # mid covers deep; hi separate
        ind = ((band <= tone) if tone in (0, 1) else (band >= 3)) & (m > 0)
        ind = smooth_bin(ind, 2.2 if area > 2000 else 1.3) & m
        nn, lb2, st, _ = cv2.connectedComponentsWithStats(ind)
        for i in range(1, nn):
            if st[i, 4] < (max(90, 0.05 * area) if area > 2000 else 40): continue
            c = contour(lb2 == i, sig=2.0)
            if c: regs.append({'tone': {1: 'mid', 0: 'deep', 3: 'hi'}[tone], 'pts': c})
    # bolt hole: darkest compact blob in raw L inside eroded mask
    inner = cv2.erode(m, np.ones((9, 9), np.uint8)) > 0
    bolt = None
    if inner.any():
        Lb = gaussian_filter(Lraw, 1.2); bg = gaussian_filter(Lraw, 6)
        dark = np.where(inner, Lb - bg, 0)
        y, x = np.unravel_index(np.argmin(dark), dark.shape)
        if dark[y, x] < -18: bolt = [float(x) + .5, float(y) + .5, 3.6 if area > 2000 else 2.2]
    out['holds'].append({'c': h['c'], 'area': area, 'outline': contour(m, sig=2.2), 'regions': regs, 'bolt': bolt, 'role': h['role']})
    print('hold', [round(v) for v in h['c']], area, len(regs), bolt)

# ---- hexagonal frustum volumes: outer hexagon fitted to refined mask; faces = real face geometry
for v in vols:
    m = alpha & pmask(v['raw'], 6)
    other = [o for o in vols if o is not v][0]
    dm = cv2.distanceTransform(1 - pmask(v['pts']), cv2.DIST_L2, 5); do = cv2.distanceTransform(1 - pmask(other['pts']), cv2.DIST_L2, 5)
    m &= (dm <= do).astype(np.uint8); m = smooth_bin(m, 2)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=cv2.contourArea)
    hull = cv2.convexHull(c)
    eps = 2.0
    while True:
        ap = cv2.approxPolyDP(hull, eps, True)
        if len(ap) <= 6: break
        eps += 0.5
    ap = ap[:, 0, :].astype(float)
    # order to match the manual outer vertices (nearest)
    man = np.array(v['frustum']['sides'])[:, 0, :]
    outer = np.array([ap[np.argmin(np.hypot(*(ap - p).T))] for p in man]) if len(ap) == 6 else man
    inner = np.array(v['frustum']['inner'])
    ctr = inner.mean(0)
    faces = []
    for k in range(6):
        faces.append({'face': f'side{k}', 'pts': [outer[k].tolist(), outer[(k+1) % 6].tolist(), inner[(k+1) % 6].tolist(), inner[k].tolist()]})
    faces.append({'face': 'top', 'pts': inner.tolist()})
    # measured median raw L per face (sun/shade aware is not wanted: use corrected L)
    for f in faces:
        fm = cv2.erode(pmask(f['pts']), np.ones((7, 7), np.uint8)) & m
        f['L'] = float(np.median(Lc[fm > 0])) if fm.any() else 150.
    out['volumes'].append({'c': v['c'], 'outer': outer.tolist(), 'faces': faces})
    print('vol', [round(x) for x in v['c']], [round(f['L']) for f in faces], len(ap))
# ---- screw-on knobs on volumes (route colour only; the white one at (795,1035) is another route -> dropped)
for x, y, r in S['screws']:
    mm = np.zeros((H, W), np.uint8); cv2.circle(mm, (int(x), int(y)), int(r * .8), 1, -1)
    bch = float(np.median(cv2.cvtColor(im, cv2.COLOR_BGR2LAB)[..., 2][mm > 0]))
    if bch < 180: print('skip non-yellow knob', x, y, bch); continue
    out['knobs'].append([x, y, r])
json.dump(out, open('data/f_geom.json', 'w'))
