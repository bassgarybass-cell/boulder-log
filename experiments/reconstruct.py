"""Build and render the Strategy C prototype from cached measured evidence."""
import argparse
import json
from common import *
from geometry import *

METHODS = ["lsd", "elsed", "deeplsd", "hawpv3", "sold2"]


def text_mask(name, shape, ocr):
    h, w = shape
    mask = np.zeros((h, w), np.uint8)
    for item in ocr.get(name, {}).get("boxes", []):
        x0, y0, x1, y1 = np.array(item["box"]) * [w, h, w, h]
        # Padding removes sign borders and short callout tails near glyphs.
        pad = max(4, round((y1 - y0) * .45))
        cv2.rectangle(mask, (max(0, int(x0 - pad)), max(0, int(y0 - pad))),
                      (min(w - 1, int(x1 + pad)), min(h - 1, int(y1 + pad))), 1, -1)
    return mask


def draw_polygon(image, poly, color, outline=None):
    coords = np.rint(np.array(poly.exterior.coords)).astype(np.int32)
    cv2.fillPoly(image, [coords], tuple(map(int, color)), cv2.LINE_AA)
    if outline:
        cv2.polylines(image, [coords], True, outline, 1, cv2.LINE_AA)


def wall_candidates(evidence, objects, image, ignore, profile="reference"):
    h, w = image.shape[:2]
    occupied = np.zeros((h, w), np.uint8)
    for obj in objects:
        occupied[obj["mask"]] = 1
    hsv = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    selected = []
    for record in sorted(evidence, key=lambda r: -r["length"] * r["confidence"]):
        line = record["line"]
        if record["length"] < max(h, w) * .13 or record["confidence"] < (.60 if profile == "mobile" else .73):
            continue
        pts = samples(line, 50)
        if np.mean(sample_map(occupied, pts)) > .22:
            continue
        if np.mean(sample_map(ignore, pts)) > .05:
            continue
        if np.mean(pts[:, 1]) < h * .28 and np.median(sample_map(gray, pts)) < 75:
            continue
        v = line[1] - line[0]
        n = np.array([-v[1], v[0]]) / np.linalg.norm(v)
        # Painted saturated ribbons are photometric boundaries, not folds.
        a, b = sample_map(hsv, pts + n * 3), sample_map(hsv, pts - n * 3)
        if np.mean((np.maximum(a[:, 1], b[:, 1]) > 130) &
                   (np.abs(a[:, 1].astype(float) - b[:, 1]) > 65)) > .45:
            continue
        if any(segment_match(line, other["line"], distance=5) for other in selected):
            continue
        selected.append(record)
        if len(selected) == 14:
            break
    return selected


def reconstruct(name, base=ROOT / "results", profile="reference", segmentation="sam", output_root=None):
    folder = base / name
    destination = (output_root / name) if output_root else folder
    destination.mkdir(parents=True, exist_ok=True)
    image = read_rgb(base / "inputs" / f"{name}.png")
    h, w = image.shape[:2]
    ocr_path = base / "ocr.json"
    ocr = json.loads(ocr_path.read_text()) if ocr_path.exists() else {}
    ignore = text_mask(name, (h, w), ocr)
    records = {}
    methods = ["lsd", "elsed"] if profile == "mobile" else METHODS
    variants = ["raw", "retinex"] if profile == "mobile" else ["raw", "shadowformer", "retinex"]
    for method in methods:
        for variant in variants:
            path = folder / f"{method}-{variant}.json"
            if path.exists():
                records[f"{method}-{variant}"] = json.loads(path.read_text())
    if profile == "reference" and ("deeplsd-raw" not in records or "deeplsd-shadowformer" not in records):
        raise RuntimeError(f"{name}: missing primary DeepLSD evidence")
    if profile == "mobile" and ("lsd-raw" not in records or "elsed-raw" not in records):
        raise RuntimeError(f"{name}: missing classical detector evidence")
    sam = np.load(folder / f"{segmentation}.npz")
    with Timer() as timer:
        evidence = fuse_lines(records, (h, w), ignore, profile)
        objects = select_objects(image, sam, ignore)
        wall = wall_candidates(evidence, objects, image, ignore, profile)
        wall_lines = [record["line"] for record in wall]
        vps = estimate_vps(wall_lines, (h, w))
        flat = np.full_like(image, CHARCOAL)
        photo_overlay = image.copy()
        structure_flat = np.full_like(image, CHARCOAL)
        graph_records = []
        kept_lines = list(wall_lines)
        for index, obj in enumerate(objects):
            faces, internal, status = face_graph(obj, evidence, sam, image, ignore)
            contour = obj["contour"]
            if obj["curved"]:
                # Keep a smooth contour; a curve is not a polygonal plane.
                contour = cv2.approxPolyDP(contour, .7, True)[:, 0]
                color = np.median(image[obj["mask"]], axis=0).astype(np.uint8)
                cv2.fillPoly(flat, [np.rint(contour).astype(np.int32)], tuple(map(int, color)), cv2.LINE_AA)
                for target, col in [(photo_overlay, (49, 229, 208)), (structure_flat, (141, 177, 178))]:
                    cv2.polylines(target, [np.rint(contour).astype(np.int32)], True, col, 1, cv2.LINE_AA)
                face_coordinates = []
            else:
                face_coordinates = []
                for face in faces:
                    face_mask = np.zeros((h, w), np.uint8)
                    p = np.rint(np.array(face.exterior.coords)).astype(np.int32)
                    cv2.fillPoly(face_mask, [p], 1)
                    pixels = image[(face_mask > 0) & obj["mask"] & (ignore == 0)]
                    color = np.median(pixels, axis=0) if len(pixels) else np.array([110, 113, 119])
                    draw_polygon(flat, face, color, outline=(42, 46, 50))
                    for target, col in [(photo_overlay, (49, 229, 208)), (structure_flat, (210, 218, 220))]:
                        cv2.polylines(target, [p], True, col, 1, cv2.LINE_AA)
                    points = np.array(face.exterior.coords)
                    face_coordinates.append(points[:-1].tolist())
                    kept_lines.extend(np.stack([points[:-1], points[1:]], axis=1))
            graph_records.append({
                "id": index, "sam_id": obj["sam_id"], "bbox_xywh": obj["bbox"],
                "mask_area": obj["area"], "sam_predicted_iou": obj["score"],
                "type": "curved" if obj["curved"] else "polygonal",
                "contour": contour.tolist(), "faces": face_coordinates, **status,
                "supported_internal_lines": [r["line"].tolist() for r in internal],
            })
        for target, col in [(photo_overlay, (245, 225, 159)), (structure_flat, (158, 166, 179)),
                            (flat, (98, 107, 119))]:
            for line in wall_lines:
                cv2.line(target, tuple(np.rint(line[0]).astype(int)), tuple(np.rint(line[1]).astype(int)),
                         col, 1, cv2.LINE_AA)
    save_rgb(destination / f"{name}-structure-photo.png", photo_overlay)
    save_rgb(destination / f"{name}-structure-charcoal.png", structure_flat)
    save_rgb(destination / f"{name}-structure.png", np.concatenate([photo_overlay, structure_flat], axis=1))
    save_rgb(destination / f"{name}-faces.png", flat)
    save_rgb(destination / "artifact-exclusion.png", np.where(ignore[..., None], np.array([255, 80, 100]), image))
    save_rgb(destination / "fused-candidates.png", line_overlay(image, [r["line"] for r in evidence]))
    payload = {
        "image": name, "coordinate_space": f"working crop, xy pixels, {w}x{h}",
        "profile": profile, "segmentation": segmentation,
        "seconds": timer.seconds, "objects": graph_records,
        "wall_lines": [r["line"].tolist() for r in wall],
        "wall_line_confidence": [r["confidence"] for r in wall],
        "vanishing_points": vps,
        "fused_candidates": len(evidence), "final_line_segments": np.asarray(kept_lines).reshape(-1, 2, 2).tolist(),
        "limitations": "2D proposals only; unsplit masks are not verified planes; colors use image medians, not recovered normals.",
    }
    write_json(destination / "structure.json", payload)
    panels = [("Cropped input", image)]
    for title, filename in [("Automatic shadow hint", "shadow-hint.png"),
                            ("ShadowFormer (automatic hint)", "shadowformer.png"),
                            ("Retinex control", "retinex.png")]:
        if (folder / filename).exists():
            panels.append((title, folder / filename))
    panels += [(f"{segmentation} automatic masks", folder / f"{segmentation}-overlay.png"),
               ("Text/artifact exclusion", destination / "artifact-exclusion.png")]
    for method in methods:
        for variant in (["raw", "retinex"] if profile == "mobile" else ["raw", "shadowformer"]):
            path = folder / f"{method}-{variant}.png"
            if path.exists():
                record = records[f"{method}-{variant}"]
                panels.append((f"{method}/{variant}: {len(record['lines'])} lines, {record['seconds']:.2f}s", path))
    panels += [("Conservative structure over photo", photo_overlay),
               ("Structure on charcoal", structure_flat), ("Flat face proposals", flat)]
    contact_sheet(panels, destination / f"{name}-contact-sheet.jpg", columns=4, width=380, height=440)
    # A smaller readable sheet focuses on the outputs, separate from ablations.
    contact_sheet([("Input", image), ("Structure over photo", photo_overlay),
                   ("Structure on charcoal", structure_flat), ("Flat faces / curved silhouettes", flat)],
                  destination / f"{name}-result-sheet.jpg", columns=4, width=440, height=560)
    print(name, "objects", len(objects), "faces", sum(len(o["faces"]) for o in graph_records),
          "wall", len(wall), "seconds", round(timer.seconds, 3), flush=True)
    return payload


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--images", default="")
    parser.add_argument("--profile", choices=["reference", "mobile"], default="reference")
    parser.add_argument("--segmentation", default="sam")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    names = args.images.split(",") if args.images else [p.stem for p in sorted((ROOT / "results/inputs").glob("*.png"))]
    for name in names:
        reconstruct(name, profile=args.profile, segmentation=args.segmentation, output_root=args.output)


if __name__ == "__main__":
    main()
