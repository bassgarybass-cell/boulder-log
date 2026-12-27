"""Crop screenshot UI, retain provenance, produce 768px experiment inputs."""
from common import *
import hashlib


def main():
    target = ROOT / "results" / "inputs"
    target.mkdir(parents=True, exist_ok=True)
    records, panels = [], []
    for filename in INPUT_NAMES:
        path = ROOT / "tests" / "fixtures" / filename
        raw = read_rgb(path)
        # Screenshot detection is used only for screenshot inputs. Real photos
        # keep their full frame including the ceiling and floor for evaluation.
        x0, y0, x1, y1 = screenshot_crop(raw) if filename.startswith("wc-") else (0, 0, raw.shape[1], raw.shape[0])
        cropped = raw[y0:y1, x0:x1]
        image = resize_long(cropped, 768)
        name = path.stem
        save_rgb(target / f"{name}.png", image)
        records.append({
            "name": name, "source": str(path.relative_to(ROOT)),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "source_wh": [raw.shape[1], raw.shape[0]],
            "crop_xyxy": [x0, y0, x1, y1],
            "working_wh": [image.shape[1], image.shape[0]],
            "crop_to_work_scale_xy": [image.shape[1] / cropped.shape[1], image.shape[0] / cropped.shape[0]],
        })
        panels.append((name, image))
        print(records[-1], flush=True)
    write_json(target / "manifest.json", records)
    contact_sheet(panels + [("User annotation (evaluation only)", ROOT / "ref/grey-support-user-annotation.jpg")],
                  ROOT / "research/input-contact-sheet.jpg", columns=4)


if __name__ == "__main__":
    main()
