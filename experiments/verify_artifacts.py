"""Check provenance, completed runs and artifact integrity, not semantic accuracy."""
import hashlib
import json
from common import *


def main():
    base = ROOT/"results"
    manifest = json.loads((base/"inputs/manifest.json").read_text())
    records = outputs = 0
    for row in manifest:
        name = row["name"]
        source = ROOT/row["source"]
        assert hashlib.sha256(source.read_bytes()).hexdigest() == row["sha256"], name
        w, h = row["working_wh"]
        for method in ["lsd", "elsed", "deeplsd", "hawpv3", "sold2"]:
            for variant in ["raw", "retinex", "shadowformer"]:
                record = json.loads((base/name/f"{method}-{variant}.json").read_text())
                a = np.array(record["lines"]).reshape(-1, 2, 2)
                assert len(a) == len(record["scores"]) and np.isfinite(a).all()
                assert record["seconds"] > 0
                assert np.all((a[..., 0] >= 0) & (a[..., 0] < w))
                assert np.all((a[..., 1] >= 0) & (a[..., 1] < h))
                records += 1
        for prefix in ["", "mobile", "native", "reference-sam2"]:
            directory = base/prefix/name
            assert Image.open(directory/f"{name}-structure.png").size == (w*2, h)
            assert Image.open(directory/f"{name}-faces.png").size == (w, h)
            for suffix in ["structure.png", "faces.png", "contact-sheet.jpg", "result-sheet.jpg"]:
                with Image.open(directory/f"{name}-{suffix}") as image:
                    image.verify()
                outputs += 1
            graph = json.loads((directory/"structure.json").read_text())
            assert np.isfinite(np.array(graph["final_line_segments"]).reshape(-1, 2, 2)).all()
        assert (base/name/"deeplsd-coreml.json").exists()
        assert (base/name/"coreml12.npz").exists()
    assets = json.loads((ROOT/"research/sources.json").read_text())["checkpoints"]
    for item in assets:
        path = ROOT/"research/models"/item["filename"]
        assert path.stat().st_size == item["bytes"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == item["sha256"]
    verdict = {
        "status":"passed", "original_images_verified":len(manifest),
        "successful_detector_runs":records, "required_profile_image_artifacts":outputs,
        "checkpoint_hashes_verified":len(assets),
        "scope":"File/provenance/coordinate checks only; physical reconstruction acceptance failed.",
    }
    write_json(ROOT/"research/evaluation/artifact-verification.json", verdict)
    print(json.dumps(verdict, indent=2))


if __name__ == "__main__":
    main()
