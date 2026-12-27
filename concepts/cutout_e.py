# E-series: high-quality real-photo cutouts of route holds (+ supporting grey volume)
import cv2, numpy as np, json
from scipy import ndimage as ndi
im = cv2.imread('data/warp.jpg'); H, W = im.shape[:2]
S = json.load(open('data/scene.json'))
TRI = [[143,838],[322,786],[342,806],[420,930],[300,1064],[138,1008]]  # grey triangular volume carrying 2 route holds

def poly_mask(p):
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.array(p, np.int32)], 1); return m

def refine(pm, iters=5, ring=7, sure=5):
    """GrabCut refine around a polygon mask; returns binary mask."""
    ys, xs = np.where(pm); pad = 30
    y0, y1, x0, x1 = max(ys.min()-pad, 0), min(ys.max()+pad, H), max(xs.min()-pad, 0), min(xs.max()+pad, W)
    sub = im[y0:y1, x0:x1]; p = pm[y0:y1, x0:x1]
    k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1))
    gm = np.full(p.shape, cv2.GC_BGD, np.uint8)
    gm[cv2.dilate(p, k(ring)) > 0] = cv2.GC_PR_BGD
    gm[p > 0] = cv2.GC_PR_FGD
    gm[cv2.erode(p, k(sure)) > 0] = cv2.GC_FGD
    bg, fg = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(sub, gm, None, bg, fg, iters, cv2.GC_INIT_WITH_MASK)
    r = ((gm == cv2.GC_FGD) | (gm == cv2.GC_PR_FGD)).astype(np.uint8)
    r = ndi.binary_fill_holes(cv2.morphologyEx(r, cv2.MORPH_OPEN, k(1))).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(r)
    if n > 2: r = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    out = np.zeros((H, W), np.uint8); out[y0:y1, x0:x1] = r; return out

def ss_poly(pts, k=4):
    big = np.zeros((H * k, W * k), np.uint8)
    cv2.fillPoly(big, [np.round(np.array(pts, np.float64) * k).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    return cv2.resize(big, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
def clean_shape(m, straight):
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(np.float64)
    if straight:
        c = cv2.approxPolyDP(c.astype(np.float32).reshape(-1, 1, 2), 2.2, True)[:, 0, :]
    else:
        from scipy.ndimage import gaussian_filter1d
        c = np.stack([gaussian_filter1d(c[:, 0], 2.0, mode='wrap'), gaussian_filter1d(c[:, 1], 2.0, mode='wrap')], 1)
    SOFT.append(ss_poly(c + 0.5))
    return (SOFT[-1] > 0.5).astype(np.uint8)
SOFT = []
lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32)
CAST = np.array([2.1, 6.6])          # wall (shade) a/b offset = colour cast
route_m = np.zeros((H, W), np.float32); out_lab = lab.copy()
masks = []
HOLD_AB = np.array([5.5, 58.0])
for r in S['route']:
    pm = poly_mask(r['pts'] if r['kind'] == 'hold' else r['raw'])
    m = refine(pm, ring=6 if r['kind'] == 'hold' else 8, sure=4 if r['kind'] == 'hold' else 10)
    if m.sum() < 0.7 * pm.sum(): m = pm  # safety
    if r['kind'] == 'hold':  # strip the hold's cast shadow on the wall (low chroma, mid L, touching the boundary)
        C = np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)
        sh = ((C < 22) & (lab[..., 0] < 182) & (m > 0)).astype(np.uint8)
        n_, lb = cv2.connectedComponents(sh)
        edge = (m > 0) & (cv2.erode(m, np.ones((3, 3), np.uint8)) == 0)
        for i in range(1, n_):
            if (edge & (lb == i)).any(): m[lb == i] = 0
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        m = ndi.binary_fill_holes(m).astype(np.uint8)
        n_, lb, st, _ = cv2.connectedComponentsWithStats(m)
        if n_ > 2: m = (lb == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    m = clean_shape(m, r['kind'] == 'volume')
    masks.append(m)
    core = cv2.erode(m, np.ones((5, 5), np.uint8)) > 0
    Lm = lab[..., 0][core].mean()
    tgt = 168 if r['kind'] == 'hold' else 160
    g = 1 + 0.65 * (tgt / Lm - 1)
    sel = m > 0
    out_lab[..., 0][sel] = np.clip(lab[..., 0][sel] * g, 0, 255)
    out_lab[..., 1][sel] -= CAST[0] * 0.9; out_lab[..., 2][sel] -= CAST[1] * 0.9
    if r['kind'] == 'hold':  # pull sunlit (lemon) and shaded (ochre) holds toward one shared hue, 50%
        da, db = HOLD_AB - (lab[..., 1:][core].mean(0) - 128)
        out_lab[..., 1][sel] += 0.5 * da; out_lab[..., 2][sel] += 0.5 * db
    route_m = np.maximum(route_m, m)
# per-hold flatten of the hard diagonal sun edge: compress L highlights a touch (soft knee)
L = out_lab[..., 0]; hi = L > 205; L[hi] = 205 + (L[hi] - 205) * 0.55
# grey support volume: desaturated, evenly lit real-photo cutout
tri = refine(poly_mask(TRI), ring=8, sure=12)
tri = np.maximum(tri, poly_mask(TRI) * cv2.erode(poly_mask(TRI), np.ones((9, 9), np.uint8)))
TRI2 = [[140,836],[318,788],[340,808],[418,928],[290,1066],[146,1018]]
tri_soft = ss_poly(TRI2); tri = (tri_soft > 0.5).astype(np.uint8)
tri_lab = lab.copy()
tri_lab[..., 1] = 128 + (lab[..., 1] - 128) * 0.12; tri_lab[..., 2] = 128 + (lab[..., 2] - 128) * 0.12
# flatten the sun/shadow split across the volume: divide by large-scale illumination, keep face shading
Lt = lab[..., 0]; tm = tri > 0
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
illum = blur(Lt * tm, 40) / np.maximum(blur(tm.astype(np.float32), 40), 1e-3)
mu = Lt[tm].mean()
tri_lab[..., 0] = np.clip(150 + (Lt - illum) * 0.85 + (illum - mu) * 0.55, 0, 255)

def to_rgb(L):
    return cv2.cvtColor(np.clip(L, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)

def decontam(rgb, m, sig=2.0):
    """Replace edge-band colours by interior colours pushed outwards (normalized convolution)."""
    inner = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32)
    acc = rgb * inner[..., None]; wsum = inner.copy(); out = rgb.copy()
    for s in (1.5, 3, 6):
        num = blur(acc, s); den = blur(wsum, s)[..., None]
        fill = num / np.maximum(den, 1e-4)
        need = (wsum < 0.5)
        band = need & (den[..., 0] > 0.02)
        out[band] = fill[band]
        acc[band] = fill[band] * 1; wsum[band] = 1
    # blend: keep original in the deep interior, decontaminated in the outer 3px band
    d = cv2.distanceTransform(m, cv2.DIST_L2, 5)
    w = np.clip((d - 1) / 3, 0, 1)[..., None]
    return rgb * w + out * (1 - w)

def alpha_of(m):
    # sub-pixel smooth edge, ~1.5px feather
    a = blur(m.astype(np.float32), 1.1)
    return np.clip((a - 0.5) * 1.6 + 0.5, 0, 1)

rgb = decontam(to_rgb(out_lab), route_m.astype(np.uint8))
a = np.max(np.stack(SOFT), 0)
a = np.clip((cv2.GaussianBlur(a, (0, 0), 0.6) - 0.5) * 1.15 + 0.5, 0, 1)  # ~1.5px feather
cv2.imwrite('data/e_route.png', np.dstack([np.clip(rgb, 0, 255), a * 255]).astype(np.uint8))
trgb = decontam(to_rgb(tri_lab), tri)
ta = np.clip((cv2.GaussianBlur(tri_soft, (0, 0), 0.6) - 0.5) * 1.15 + 0.5, 0, 1) * (1 - a)  # route holds sit on top
cv2.imwrite('data/e_tri.png', np.dstack([np.clip(trgb, 0, 255), ta * 255]).astype(np.uint8))
# raw (uncorrected) cutout for before/after QA
cv2.imwrite('data/e_route_raw.png', np.dstack([im, a * 255]).astype(np.uint8))
json.dump({'tri': TRI2}, open('data/e_meta.json', 'w'))
print('ok', route_m.sum(), tri.sum())
