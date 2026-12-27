"""Evaluation-only annotation access. This module is never used by inference."""
import csv
import json
from common import *
from geometry import samples, sample_map


def distances(points, segments, direction=None):
    if len(segments) == 0:
        return np.full(len(points), np.inf)
    segments = np.asarray(segments).reshape(-1, 2, 2)
    vectors = segments[:, 1] - segments[:, 0]
    lengths = np.linalg.norm(vectors, axis=1)
    if direction is not None:
        u = vectors / np.maximum(lengths[:, None], 1e-8)
        keep = np.abs(u[:, 0]*direction[1]-u[:, 1]*direction[0]) < np.sin(np.deg2rad(10))
        segments, vectors, lengths = segments[keep], vectors[keep], lengths[keep]
    if len(segments) == 0:
        return np.full(len(points), np.inf)
    t = np.sum((points[:, None] - segments[None, :, 0]) * vectors[None], axis=-1) / np.maximum(lengths[None] ** 2, 1e-8)
    closest = segments[None, :, 0] + np.clip(t, 0, 1)[..., None] * vectors[None]
    return np.linalg.norm(points[:, None] - closest, axis=-1).min(axis=1)


def coverage(line, predictions):
    u = np.diff(line, axis=0)[0]
    u /= np.linalg.norm(u)
    return float(np.mean(distances(samples(line, 100), predictions, u) <= 3))


def main():
    evaluation = ROOT / "research/evaluation"
    gt = json.loads((evaluation / "grey-ground-truth.json").read_text())
    manifest = json.loads((ROOT / "results/inputs/manifest.json").read_text())
    entry = next(r for r in manifest if r["name"] == "yellow-real")
    vertices = np.array(gt["raw_xy"]) * entry["crop_to_work_scale_xy"]
    edges = np.array([[vertices[i], vertices[(i+1) % 5]] for i in range(5)] +
                     [[vertices[i], vertices[5]] for i in range(5)])
    # A manually located cast-shadow edge, ONLY an evaluation probe.
    shadow = np.array([[350., 1525.], [335., 1660.]]) * entry["crop_to_work_scale_xy"]
    image = read_rgb(ROOT / "results/inputs/yellow-real.png")
    roi = np.zeros(image.shape[:2], np.uint8)
    cv2.fillPoly(roi, [np.rint(vertices[:5]).astype(np.int32)], 1)
    roi = cv2.dilate(roi, np.ones((5, 5), np.uint8)).astype(bool)
    tight = np.zeros(image.shape[:2], np.uint8)
    cv2.fillPoly(tight, [np.rint(vertices[:5]).astype(np.int32)], 1)
    folders = ROOT / "results/yellow-real"
    predictions = {}
    for method in ["lsd", "elsed", "deeplsd", "hawpv3", "sold2"]:
        for variant in ["raw", "retinex", "shadowformer", "coreml"]:
            p = folders / f"{method}-{variant}.json"
            if p.exists():
                predictions[f"{method}/{variant}"] = json.loads(p.read_text())["lines"]
    for label, directory in [("mobile", "mobile/yellow-real"), ("reference", "yellow-real"),
                              ("reference-sam2", "reference-sam2/yellow-real")]:
        p = ROOT / "results" / directory / "structure.json"
        if p.exists():
            predictions[label] = json.loads(p.read_text())["final_line_segments"]
    table = []
    crop = [max(0, int(vertices[:, 0].min())-14), max(0, int(vertices[:, 1].min())-14),
            int(vertices[:, 0].max())+14, int(vertices[:, 1].max())+14]
    x0, y0, x1, y1 = crop
    overlay = line_overlay(image, edges, (255, 75, 75))
    overlay = line_overlay(overlay, [shadow], (80, 140, 255))
    panels = [("Red=10 true edges; blue=shadow probe", cv2.resize(overlay[y0:y1, x0:x1], (440, 440)))]
    for label, lines in predictions.items():
        lines = np.array(lines).reshape(-1, 2, 2)
        coverages = [coverage(e, lines) for e in edges]
        correct = total = 0
        for line in lines:
            length = np.linalg.norm(line[1] - line[0])
            if length < 1:
                continue
            points = samples(line, max(2, round(length * 2)))
            points = points[sample_map(roi, points)]
            if not len(points):
                continue
            correct += np.sum(distances(points, edges, (line[1]-line[0])/length) <= 3)
            total += len(points)
        row = {"method": label, "mean_true_edge_coverage": float(np.mean(coverages)),
               "outer_edge_coverage": float(np.mean(coverages[:5])),
               "inner_edge_coverage": float(np.mean(coverages[5:])),
               "edges_covered_60_percent": sum(c >= .6 for c in coverages),
               "roi_edge_precision": float(correct/total) if total else None,
               "shadow_probe_coverage": coverage(shadow, lines),
               "per_edge_coverage": coverages}
        table.append(row)
        predicted = line_overlay(image, lines)
        title = f"{label}: {row['edges_covered_60_percent']}/10 edges"
        panels.append((title, cv2.resize(predicted[y0:y1, x0:x1], (440, 440))))
    masks = {}
    for prefix in ["sam-strict", "sam", "efficient12", "efficient-tiles", "sam2", "coreml12"]:
        p = folders / f"{prefix}.npz"
        if p.exists():
            data = np.load(p)
            overlaps = [float((m.astype(bool) & tight.astype(bool)).sum() /
                              max(1, (m.astype(bool) | tight.astype(bool)).sum())) for m in data["masks"]]
            idx = int(np.argmax(overlaps)) if overlaps else None
            masks[prefix] = {"best_mask_iou": max(overlaps, default=0), "mask_id": idx}
    graphs = {}
    for label, directory in [("mobile", "mobile/yellow-real"), ("reference", "yellow-real"),
                              ("reference-sam2", "reference-sam2/yellow-real")]:
        p = ROOT / "results" / directory / "structure.json"
        if not p.exists():
            continue
        data = json.loads(p.read_text())
        objects = []
        for obj in data["objects"]:
            m = np.zeros(image.shape[:2], np.uint8)
            cv2.fillPoly(m, [np.rint(obj["contour"]).astype(np.int32)], 1)
            iou = float((m.astype(bool) & tight.astype(bool)).sum() /
                        max(1, (m.astype(bool) | tight.astype(bool)).sum()))
            objects.append((iou, obj))
        best = max(objects, key=lambda pair: pair[0]) if objects else (0, None)
        graphs[label] = {"best_object_iou": best[0],
                         "face_count_of_best_overlap": len(best[1]["faces"]) if best[0] >= .1 else None,
                         "object_id": best[1]["id"] if best[0] >= .1 else None,
                         "five_face_success": bool(best[0] >= .7 and len(best[1]["faces"]) == 5)}
    write_json(evaluation / "grey-metrics.json", {
        "metric": "3 px distance, 10 degree angle; 100 samples/edge; approximate hand annotation",
        "caveat": "single known test image; includes occluded edges; not benchmark generalization accuracy",
        "annotation": gt, "shadow_probe_raw_xy": [[350, 1525], [335, 1660]],
        "lines": table, "segmentation": masks, "graphs": graphs})
    with (evaluation / "grey-lines.csv").open("w") as f:
        fields = [k for k in table[0] if k != "per_edge_coverage"]
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(table)
    contact_sheet(panels, evaluation / "grey-detector-comparison.jpg", columns=4, width=460, height=490)
    print(json.dumps({"segmentation": masks, "graphs": graphs}, indent=2))


if __name__ == "__main__":
    main()
