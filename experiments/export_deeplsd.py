"""Export DeepLSD's dense CNN to Core ML; retain MIT LSD postprocessing on CPU."""
import json
import torch
from common import *
from models import Detector


class Fields(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.backbone = model.backbone
        self.df_head = model.df_head
        self.angle_head = model.angle_head

    def forward(self, gray):
        base = self.backbone(gray)
        return torch.exp(-self.df_head(base)).squeeze(1)*5, self.angle_head(base).squeeze(1)*np.pi


def main():
    import coremltools as ct
    torch.set_num_threads(6)
    detector = Detector("deeplsd", "cpu")
    model = Fields(detector.model).eval()
    image = read_rgb(ROOT/"results/inputs/yellow-real.png")
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY).astype(np.float32)/255
    padded = cv2.copyMakeBorder(gray, 0, 768-gray.shape[0], 0, 768-gray.shape[1], cv2.BORDER_REPLICATE)
    tensor = torch.from_numpy(padded[None, None])
    with torch.inference_mode():
        expected = model(tensor)
        traced = torch.jit.trace(model, tensor, check_trace=False)
    package = ct.convert(traced, convert_to="mlprogram",
                         inputs=[ct.TensorType(name="gray", shape=(1, 1, 768, 768))],
                         outputs=[ct.TensorType(name="distance"), ct.TensorType(name="angle")],
                         compute_precision=ct.precision.FLOAT16,
                         minimum_deployment_target=ct.target.iOS16)
    target = ROOT/"research/build/mobile/deeplsd-fields.mlpackage"
    package.save(str(target))
    result = package.predict({"gray": tensor.numpy()})
    angle_error = np.abs(result["angle"]-expected[1].numpy())
    angle_error = np.minimum(angle_error, np.pi-angle_error)
    metrics = {"device": "Core ML ALL on Mac M5 Pro; NOT phone",
               "input": [1, 1, 768, 768],
               "bytes": sum(p.stat().st_size for p in target.rglob("*") if p.is_file()),
               "max_abs_error": [float(np.abs(result[n]-e.numpy()).max()) for n,e in zip(["distance","angle"],expected)],
               "mean_abs_error": [float(np.abs(result[n]-e.numpy()).mean()) for n,e in zip(["distance","angle"],expected)],
               "angle_circular_error_radians": {
                   "mean":float(angle_error.mean()), "p95":float(np.quantile(angle_error,.95)),
                   "max":float(angle_error.max())},
               "images": []}
    for path in sorted((ROOT/"results/inputs").glob("*.png")):
        image = read_rgb(path)
        h, w = image.shape[:2]
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        padded = cv2.copyMakeBorder(gray.astype(np.float32)/255, 0, 768-h, 0, 768-w, cv2.BORDER_REPLICATE)
        with Timer() as timer:
            result = package.predict({"gray": padded[None, None]})
            lines = detector.model.detect_afm_lines(gray, result["distance"][0,:h,:w],
                                                     result["angle"][0,:h,:w],
                                                     merge=False, filtering="normal", grad_thresh=3, grad_nfa=True)
        record = {"method":"deeplsd", "variant":"coreml", "lines":lines.tolist(),
                  "scores":[1.]*len(lines), "seconds":timer.seconds,
                  "parameters":detector.parameters, "device":metrics["device"]}
        write_json(ROOT/"results"/path.stem/"deeplsd-coreml.json", record)
        save_rgb(ROOT/"results"/path.stem/"deeplsd-coreml.png", line_overlay(image, lines))
        metrics["images"].append({"image":path.stem, "seconds":timer.seconds, "line_count":len(lines)})
        print(path.stem, len(lines), round(timer.seconds,3), flush=True)
    write_json(ROOT/"research/evaluation/deeplsd-coreml.json", metrics)


if __name__ == "__main__":
    main()
