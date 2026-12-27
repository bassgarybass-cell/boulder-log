"""Conservative 2-D structure proposals; no ground-truth coordinates or priors
about a particular volume's face count. These are hypotheses, not recovered 3-D.
"""
from collections import defaultdict
import cv2
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union, polygonize, nearest_points


def samples(line, count=32):
    return np.asarray(line)[0] + np.linspace(.05, .95, count)[:, None] * (np.asarray(line)[1] - np.asarray(line)[0])


def sample_map(field, points):
    points = np.rint(points).astype(int)
    x = np.clip(points[:, 0], 0, field.shape[1] - 1)
    y = np.clip(points[:, 1], 0, field.shape[0] - 1)
    return field[y, x]


def segment_match(a, b, distance=3.5, angle=.10):
    a, b = np.asarray(a), np.asarray(b)
    u, v = a[1] - a[0], b[1] - b[0]
    la, lb = np.linalg.norm(u), np.linalg.norm(v)
    if min(la, lb) < 1:
        return False
    u, v = u / la, v / lb
    if abs(u[0]*v[1]-u[1]*v[0]) > angle:
        return False
    normal = np.array([-u[1], u[0]])
    if np.max(np.abs((b - a[0]) @ normal)) > distance:
        return False
    t = np.sort((b - a[0]) @ u)
    overlap = max(0, min(la, t[1]) - max(0, t[0]))
    return overlap > .35 * min(la, lb)


def fuse_lines(records, shape, ignore, profile="reference"):
    """Group agreeing detectors; variants of one detector count as one vote."""
    h, w = shape
    candidates = []
    for key, data in records.items():
        method, variant = key.split("-", 1)
        for line, score in zip(data["lines"], data["scores"]):
            line = np.array(line, float)
            length = np.linalg.norm(line[1] - line[0])
            if length < 13 or np.mean(sample_map(ignore, samples(line))) > .15:
                continue
            if method == "hawpv3" and score < .1:
                continue
            candidates.append({"line": line, "length": length, "methods": {method},
                               "variants": {variant}, "members": [(method, variant, float(score))]})
    # Prefer DeepLSD's line location, then HAWP's connected endpoints.
    order = {"deeplsd": 0, "hawpv3": 1, "elsed": 2, "sold2": 3, "lsd": 4}
    candidates.sort(key=lambda x: (order[next(iter(x["methods"]))], -x["length"]))
    grouped = []
    starts = np.zeros((len(candidates), 2))
    directions = np.zeros_like(starts)
    lengths = np.zeros(len(candidates))
    for c in candidates:
        count = len(grouped)
        match = None
        if count:
            # Same test/order as segment_match, vectorized across existing groups.
            u = directions[:count]
            normal = np.stack([-u[:, 1], u[:, 0]], axis=1)
            relative = c["line"][None] - starts[:count, None]
            v = (c["line"][1] - c["line"][0]) / c["length"]
            perpendicular = np.max(np.abs(np.sum(relative * normal[:, None], axis=2)), axis=1)
            projections = np.sort(np.sum(relative * u[:, None], axis=2), axis=1)
            overlap = np.maximum(0, np.minimum(lengths[:count], projections[:, 1]) -
                                 np.maximum(0, projections[:, 0]))
            agreeing = ((np.abs(u[:, 0]*v[1]-u[:, 1]*v[0]) <= .10) &
                         (perpendicular <= 3.5) &
                         (overlap > .35 * np.minimum(lengths[:count], c["length"])))
            ids = np.flatnonzero(agreeing)
            if len(ids):
                match = grouped[ids[0]]
        if match is None:
            grouped.append(c)
            starts[count] = c["line"][0]
            directions[count] = (c["line"][1]-c["line"][0])/c["length"]
            lengths[count] = c["length"]
        else:
            match["methods"] |= c["methods"]
            match["variants"] |= c["variants"]
            match["members"] += c["members"]
    result = []
    for g in grouped:
        votes = len(g["methods"])
        persistent = "shadowformer" in g["variants"] and "raw" in g["variants"]
        g["confidence"] = min(.95, .25 + .13 * votes + .15 * persistent)
        g["shadow_persistent"] = persistent
        if profile == "mobile" and votes >= 2:
            # Agreement is only image-edge evidence, NOT shadow rejection.
            g["confidence"] = .65
            result.append(g)
        elif votes >= 2 and (persistent or votes >= 3):
            result.append(g)
    return result


def largest_contour(mask):
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return max(contours, key=cv2.contourArea) if contours else None


def select_objects(image, sam, ignore):
    """Use mask geometry and local appearance to retain sizeable object regions.

    SAM supplies instances, not semantic volume/hold/plane labels. This selector
    is explicitly heuristic and its rejected masks remain in sam.npz.
    """
    h, w = image.shape[:2]
    lab = cv2.cvtColor(image, cv2.COLOR_RGB2LAB).astype(float)
    hsv = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)
    proposals = []
    for idx, (mask, score) in enumerate(zip(sam["masks"], sam["scores"])):
        mask = mask.astype(bool)
        area = int(mask.sum())
        if not .0018 * h * w < area < .20 * h * w:
            continue
        contour = largest_contour(mask)
        if contour is None:
            continue
        x, y, bw, bh = cv2.boundingRect(contour)
        # Large masks truncated by the frame are usually background regions
        # (floor/ceiling/wall); their boundary may still supply a wall line.
        if area > .03 * h * w and (x <= 1 or y <= 1 or x + bw >= w - 1 or y + bh >= h - 1):
            continue
        if min(bw, bh) < 14 or max(bw, bh) / min(bw, bh) > 5:
            continue
        if np.mean(ignore[mask]) > .035:
            continue
        border = cv2.dilate(mask.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool) & ~mask
        if border.sum() == 0:
            continue
        inside_color = np.median(lab[mask], axis=0)
        outside_color = np.median(lab[border], axis=0)
        contrast = float(np.linalg.norm(inside_color - outside_color))
        saturation = float(np.median(hsv[..., 1][mask]))
        if contrast < 13:
            continue
        perimeter = cv2.arcLength(contour, True)
        hull_area = cv2.contourArea(cv2.convexHull(contour))
        solidity = area / max(1, hull_area)
        if solidity < .55:
            continue
        # A wide orange boundary ribbon often has a concave bend and very low
        # occupancy of its box. Generic slender/concave artifact rejection.
        occupancy = area / (bw * bh)
        if occupancy < .23:
            continue
        approx = cv2.approxPolyDP(contour, max(1.4, perimeter * .014), True)[:, 0].astype(float)
        if len(approx) < 3:
            continue
        curved = len(approx) >= 8 and solidity > .78
        # Large nearly rectangular masks that contain OCR boxes are likely signs.
        in_box_ignore = float(np.mean(ignore[y:y+bh, x:x+bw]))
        if in_box_ignore > .04 and len(approx) <= 6:
            continue
        polygon = Polygon(approx).buffer(0)
        if polygon.geom_type != "Polygon" or polygon.area < 90:
            continue
        proposals.append({
            "mask": mask, "polygon": polygon, "contour": contour[:, 0],
            "sam_id": idx, "score": float(score), "area": area,
            "curved": curved, "contrast": contrast, "saturation": saturation,
            "solidity": solidity, "bbox": [x, y, bw, bh],
        })
    # Whole-object candidates take precedence over their contained face masks.
    proposals.sort(key=lambda p: p["area"], reverse=True)
    keep = []
    for p in proposals:
        if any((p["mask"] & q["mask"]).sum() / p["area"] > .80 for q in keep):
            continue
        keep.append(p)
    return keep


def snap_network(lines, tolerance=3):
    """Snap nearby endpoints, then node crossings with GEOS unary_union."""
    if not lines:
        return []
    points = np.asarray(lines, float).reshape(-1, 2)
    parent = list(range(len(points)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in cKDTree(points).query_pairs(tolerance):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    groups = defaultdict(list)
    for i in range(len(points)):
        groups[find(i)].append(i)
    for ids in groups.values():
        points[ids] = points[ids].mean(axis=0)
    return [LineString(p) for p in points.reshape(-1, 2, 2) if np.linalg.norm(p[1] - p[0]) > .5]


def face_graph(obj, evidence, sam, image, ignore):
    polygon, mask = obj["polygon"], obj["mask"]
    if obj["curved"]:
        return [polygon], [], {"status": "curved silhouette; no planar decomposition"}
    x, y, bw, bh = obj["bbox"]
    diag = np.hypot(bw, bh)
    segments = []
    accepted = []
    boundary = polygon.boundary
    distance_inside = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 3)
    for record in evidence:
        line = record["line"]
        points = samples(line)
        if np.mean(sample_map(mask, points)) < .8:
            continue
        if np.median(sample_map(distance_inside, points)) < 2.5:
            continue
        if record["length"] < max(12, .13 * diag):
            continue
        # Extend only locally to close small junction gaps.
        extended = line.copy()
        direction = (line[1] - line[0]) / record["length"]
        extended[0] -= direction * min(7, .08 * diag)
        extended[1] += direction * min(7, .08 * diag)
        clipped = LineString(extended).intersection(polygon)
        if clipped.geom_type != "LineString" or clipped.length < 10:
            continue
        endpoints = np.array(clipped.coords)[[0, -1]]
        for j in range(2):
            point = Point(endpoints[j])
            if point.distance(boundary) < 4:
                endpoints[j] = np.array(nearest_points(point, boundary)[1].coords)[0]
        segments.append(endpoints)
        accepted.append(record)
    # The object's SAM silhouette closes the outer ring. Internal splits need
    # line evidence; no unconstrained triangulation / forced five-face template.
    ring = np.array(polygon.exterior.coords)
    for a, b in zip(ring[:-1], ring[1:]):
        segments.append(np.array([a, b]))
    network = unary_union(snap_network(segments, tolerance=2.8))
    faces = [f.intersection(polygon) for f in polygonize(network)
             if polygon.covers(f.representative_point())]
    faces = [f for f in faces if f.geom_type == "Polygon" and f.area > max(30, polygon.area * .015)]
    coverage = sum(f.area for f in faces) / polygon.area
    if not faces or coverage < .88:
        # An open graph cannot justify planar face claims.
        return [polygon], [], {"status": "unresolved open graph", "coverage": coverage,
                              "candidate_internal_lines": len(accepted)}
    # A valid closed graph may still follow shadows. It is explicitly a proposal.
    return faces, accepted, {"status": "closed 2D face graph" if len(faces) > 1 else "unsplit silhouette",
                             "coverage": coverage, "candidate_internal_lines": len(accepted)}


def estimate_vps(lines, shape):
    """Weighted RANSAC in projective image coordinates, including infinity."""
    if len(lines) < 3:
        return []
    h, w = shape
    center = np.array([w / 2, h / 2])
    scale = max(w, h)
    segments = (np.array(lines) - center) / scale
    length = np.linalg.norm(segments[:, 1] - segments[:, 0], axis=1)
    u = (segments[:, 1] - segments[:, 0]) / np.maximum(length[:, None], 1e-9)
    midpoint = segments.mean(axis=1)
    hp = np.concatenate([segments, np.ones((*segments.shape[:2], 1))], axis=2)
    equations = np.cross(hp[:, 0], hp[:, 1])
    rng = np.random.default_rng(2026)
    remaining = np.ones(len(lines), bool)
    vps = []
    for _ in range(3):
        ids = np.where(remaining)[0]
        if len(ids) < 3:
            break
        candidates = [np.r_[u[i], 0.] for i in ids]
        for _ in range(min(500, len(ids) ** 2)):
            a, b = rng.choice(ids, 2, replace=False)
            vp = np.cross(equations[a], equations[b])
            if np.linalg.norm(vp) > 1e-8:
                candidates.append(vp / np.linalg.norm(vp))
        best = None
        for vp in candidates:
            rays = vp[None, :2] - midpoint * vp[2]
            rays /= np.maximum(np.linalg.norm(rays, axis=1)[:, None], 1e-9)
            residual = np.abs(rays[:, 0] * u[:, 1] - rays[:, 1] * u[:, 0])
            inliers = (residual < np.sin(np.deg2rad(2.5))) & remaining
            score = float((length[inliers] * (1 - residual[inliers] / .044)).sum())
            if inliers.sum() >= 3 and (best is None or score > best[0]):
                best = (score, vp, inliers, residual)
        if best is None or length[best[2]].sum() < .45:
            break
        score, vp, inliers, residual = best
        homogeneous = [float(vp[0] * scale + center[0] * vp[2]),
                       float(vp[1] * scale + center[1] * vp[2]), float(vp[2])]
        vps.append({"homogeneous_xyw": homogeneous, "inliers": np.where(inliers)[0].tolist(),
                    "mean_angle_degrees": float(np.degrees(np.arcsin(residual[inliers])).mean()),
                    "support_length_px": float(length[inliers].sum() * scale),
                    "status": "direction candidate; not calibrated 3D"})
        remaining[inliers] = False
    return vps
