"""Execute exported Core ML components, including full automatic mask sampling.

Executed on macOS, not a phone. Equivalent fixed 12x12 grid to efficient12.
"""
import json
from common import *
from sam_variants import save_masks


def main():
    import coremltools as ct
    build = ROOT / "research/build/mobile"
    with Timer() as load:
        encoder = ct.models.MLModel(str(build/"efficient-sam-ti-encoder.mlpackage"))
        decoder = ct.models.MLModel(str(build/"efficient-sam-ti-decoder.mlpackage"))
    rows = []
    for path in sorted((ROOT/"results/inputs").glob("*.png")):
        image = read_rgb(path)
        h, w = image.shape[:2]
        folder = ROOT/"results"/path.stem
        with Timer() as timer:
            x = cv2.resize(image.astype(np.float32)/255, (1024, 1024)).transpose(2, 0, 1)[None]
            embeddings = encoder.predict({"rgb": x})["embeddings"]
            yy, xx = np.meshgrid((np.arange(12)+.5)*1024/12,
                                 (np.arange(12)+.5)*1024/12, indexing="ij")
            points = np.stack([xx, yy], -1).reshape(-1, 2).astype(np.float32)
            found = []
            for start in range(0, 144, 16):
                pred = decoder.predict({"embeddings": embeddings,
                                        "points": points[start:start+16][None, :, None],
                                        "labels": np.ones((1, 16, 1), np.float32)})
                for logits, scores in zip(pred["logits"][0], pred["scores"][0]):
                    for a, score in zip(logits, scores):
                        if score < .70:
                            continue
                        a = cv2.resize(a, (w, h), interpolation=cv2.INTER_CUBIC)
                        mask = a > 0
                        area = mask.sum()
                        stability = float((a > 1).sum()/max(1, (a > -1).sum()))
                        if 100 < area < h*w*.95 and stability >= .85:
                            found.append((float(score), stability, mask))
            found.sort(key=lambda m:m[0]*m[1], reverse=True)
            kept, thumbnails = [], []
            for item in found:
                thumb = cv2.resize(item[2].astype(np.uint8), (128, 128), interpolation=cv2.INTER_NEAREST).astype(bool)
                if any((thumb&q).sum()/max(1, (thumb|q).sum()) > .82 for q in thumbnails):
                    continue
                thumbnails.append(thumb)
                kept.append(item)
                if len(kept) == 160:
                    break
        original = np.load(folder/"efficient12.npz")["masks"].astype(bool)
        matches = [max((float((m&q).sum()/max(1,(m|q).sum())) for _,_,q in kept), default=0)
                   for m in original]
        metadata = {"device": "Core ML ALL on Mac M5 Pro; NOT phone",
                    "seconds": timer.seconds, "load_seconds": load.seconds,
                    "grid": 12, "queries": 144, "decoder_batch": 16,
                    "fp16": True, "predicted_iou_threshold": .70, "stability_threshold": .85,
                    "pytorch_masks": len(original), "pytorch_mask_best_iou": matches}
        save_masks(folder, "coreml12", image, kept, metadata)
        rows.append({"image":path.stem, **metadata, "mask_count":len(kept)})
        print(path.stem, "Core ML masks", len(kept), round(timer.seconds, 3), flush=True)
    write_json(ROOT/"research/evaluation/coreml-full-grid.json", rows)


if __name__ == "__main__":
    main()
