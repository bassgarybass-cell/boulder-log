"""Small-model alternative: DeepLSD -> bounded line completion -> planar cells.

No SAM, shadow model, target-face-count prior or evaluation annotations.
Extending measured segments can invent connections; every result is a proposal.
"""
import argparse
import json
from common import *
from geometry import segment_match, estimate_vps
from reconstruct import text_mask, draw_polygon
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union, polygonize


def graph(image, record, ignore, gap=8):
    h, w = image.shape[:2]
    lines = np.array(record["lines"], float).reshape(-1, 2, 2)
    length = np.linalg.norm(lines[:, 1]-lines[:, 0], axis=1)
    lines = lines[length >= max(15, .025*max(h, w))]
    merged = []
    for line in sorted(lines, key=lambda l: -np.linalg.norm(l[1]-l[0])):
        p = line[0] + np.linspace(0, 1, 30)[:, None]*(line[1]-line[0])
        q = np.rint(p).astype(int)
        q[:, 0] = np.clip(q[:, 0], 0, w-1)
        q[:, 1] = np.clip(q[:, 1], 0, h-1)
        if ignore[q[:, 1], q[:, 0]].mean() > .15:
            continue
        if any(segment_match(a, line, distance=2.5, angle=.08) for a in merged):
            continue
        merged.append(line)
    network = []
    for line in merged:
        u = (line[1]-line[0])/np.linalg.norm(line[1]-line[0])
        network.append(LineString([line[0]-u*gap, line[1]+u*gap]))
    frame = Polygon([(0, 0), (w-1, 0), (w-1, h-1), (0, h-1)])
    cells = []
    for cell in polygonize(unary_union(network)):
        area = cell.area
        if not max(45, .0005*h*w) < area < .15*h*w:
            continue
        if not frame.covers(cell) or area / cell.convex_hull.area < .70:
            continue
        x0, y0, x1, y1 = cell.bounds
        if min(x1-x0, y1-y0) < 8:
            continue
        cells.append(cell)
    return cells, merged


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--method", default="deeplsd")
    parser.add_argument("--variant", default="raw")
    parser.add_argument("--gap", type=float, default=8)
    parser.add_argument("--images", default="")
    args = parser.parse_args()
    root = ROOT / "results"
    output = root / f"linegraph-{args.method}-{args.variant}-gap{args.gap:g}"
    ocr = json.loads((root / "ocr.json").read_text())
    for path in sorted((root / "inputs").glob("*.png")):
        if args.images and path.stem not in args.images.split(","):
            continue
        image = read_rgb(path)
        record = json.loads((root/path.stem/f"{args.method}-{args.variant}.json").read_text())
        ignore = text_mask(path.stem, image.shape[:2], ocr)
        with Timer() as timer:
            cells, lines = graph(image, record, ignore, args.gap)
        photo, flat, charcoal = image.copy(), np.full_like(image, CHARCOAL), np.full_like(image, CHARCOAL)
        rendered = []
        for cell in cells:
            p = np.rint(np.array(cell.exterior.coords)).astype(np.int32)
            m = np.zeros(image.shape[:2], np.uint8)
            cv2.fillPoly(m, [p], 1)
            pixels = image[m > 0]
            color = np.median(pixels, axis=0) if len(pixels) else (120, 120, 120)
            draw_polygon(flat, cell, color, (40, 45, 50))
            for target, col in [(photo, (49, 229, 208)), (charcoal, (200, 210, 220))]:
                cv2.polylines(target, [p], True, col, 1, cv2.LINE_AA)
            ring = np.array(cell.exterior.coords)
            rendered.extend(np.stack([ring[:-1], ring[1:]], axis=1))
        folder = output / path.stem
        save_rgb(folder/f"{path.stem}-structure.png", np.concatenate([photo, charcoal], axis=1))
        save_rgb(folder/f"{path.stem}-structure-photo.png", photo)
        save_rgb(folder/f"{path.stem}-structure-charcoal.png", charcoal)
        save_rgb(folder/f"{path.stem}-faces.png", flat)
        write_json(folder/"structure.json", {
            "image": path.stem, "profile": "unsegmented line graph", "method": args.method,
            "variant": args.variant, "gap_pixels": args.gap, "seconds": timer.seconds,
            "faces": [np.array(c.exterior.coords)[:-1].tolist() for c in cells],
            "final_line_segments": np.array(rendered).reshape(-1, 2, 2).tolist(),
            "vanishing_points": estimate_vps([l for l in lines if np.linalg.norm(l[1]-l[0]) > max(image.shape[:2])*.15], image.shape[:2]),
            "limitations": "Closed image cells are not semantic volumes or verified physical faces.",
        })
        contact_sheet([("Input", image), ("Bounded completion: proposals", photo),
                       ("Structure on charcoal", charcoal), ("Flat image cells", flat)],
                      folder/f"{path.stem}-result-sheet.jpg", columns=4, width=440, height=560)
        print(path.stem, args.method, args.gap, "cells", len(cells), "seconds", round(timer.seconds, 3), flush=True)


if __name__ == "__main__":
    main()
