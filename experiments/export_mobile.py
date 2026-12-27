"""Export and execute EfficientSAM-Ti components on this Mac.

Fixed shapes are intentional: encoder RGB 1024²; decoder 16 one-point prompts,
coordinates in that square. Caller resizes low-resolution logits to the photo.
No claim that a Mac execution is a phone latency measurement.
"""
import argparse
import json
import time
import traceback
from common import *
from models import AutomaticSAM
import torch
import torch.nn.functional as F


class Encoder(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        from efficient_sam.efficient_sam_encoder import get_abs_pos
        encoder = model.image_encoder
        self.patch_embed = encoder.patch_embed
        self.blocks = encoder.blocks
        self.neck = encoder.neck
        # Fixed 1024 input => fixed 64² token grid. This is an exact constant
        # evaluation of upstream's bicubic position interpolation, not a model
        # approximation or a replacement with bilinear interpolation.
        with torch.no_grad():
            position = get_abs_pos(encoder.pos_embed, encoder.pretrain_use_cls_token, [64, 64])
        self.register_buffer("position", position.detach())
        self.register_buffer("mean", model.pixel_mean)
        self.register_buffer("std", model.pixel_std)

    def forward(self, rgb):
        x = self.patch_embed((rgb - self.mean) / self.std).permute(0, 2, 3, 1)
        x = (x + self.position).reshape(1, 4096, 192)
        for block in self.blocks:
            x = block(x)
        return self.neck(x.reshape(1, 64, 64, 192).permute(0, 3, 1, 2))


class Decoder(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.prompt = model.prompt_encoder
        self.decoder = model.mask_decoder

    def forward(self, embeddings, points, labels):
        padded_points = F.pad(points, (0, 0, 0, 5), value=-1.)
        padded_labels = F.pad(labels, (0, 5), value=-1.)
        sparse = self.prompt(padded_points.reshape(16, 6, 2),
                             padded_labels.reshape(16, 6))
        masks, scores = self.decoder(embeddings, self.prompt.get_dense_pe(),
                                    sparse_prompt_embeddings=sparse[None],
                                    multimask_output=True)
        return masks.reshape(1, 16, 3, 256, 256), scores.reshape(1, 16, 3)


def measure(fn, repeats=3):
    fn()
    times = []
    for _ in range(repeats):
        start = time.perf_counter()
        fn()
        times.append(time.perf_counter() - start)
    return times


def main():
    torch.set_num_threads(6)
    torch.manual_seed(2026)
    output = ROOT / "research/build/mobile"
    output.mkdir(parents=True, exist_ok=True)
    evidence = ROOT / "research/evaluation"
    model = AutomaticSAM("cpu").model
    image = read_rgb(ROOT / "results/inputs/yellow-real.png")
    rgb = torch.from_numpy(cv2.resize(image, (1024, 1024))).permute(2, 0, 1)[None].float() / 255
    enc = Encoder(model).eval()
    dec = Decoder(model).eval()
    points = torch.tensor([[[[(x + .5) * 256, (y + .5) * 256]] for y in range(4) for x in range(4)]])
    labels = torch.ones(1, 16, 1)
    with torch.inference_mode():
        embeddings = enc(rgb)
        encoder_error = float((embeddings - model.get_image_embeddings(rgb)).abs().max())
        baseline = dec(embeddings, points, labels)
        upstream = model.predict_masks(embeddings, points, labels, True, 1024, 1024)
    report = {"device": "Mac CPU/Core ML; not an iPhone benchmark",
              "encoder_wrapper_vs_upstream_max_abs": encoder_error,
              "fixed_shapes": {"rgb": list(rgb.shape), "embeddings": list(embeddings.shape),
                               "points": list(points.shape), "labels": list(labels.shape)},
              "wrapper_vs_upstream_max_abs": [float((a - b).abs().max()) for a, b in zip(baseline, upstream)],
              "components": {}}
    for name, module, args, input_names, output_names in [
            ("encoder", enc, (rgb,), ["rgb"], ["embeddings"]),
            ("decoder", dec, (embeddings, points, labels), ["embeddings", "points", "labels"], ["logits", "scores"])]:
        record = {}
        with torch.inference_mode():
            torch_outputs = module(*args)
            if isinstance(torch_outputs, torch.Tensor):
                torch_outputs = (torch_outputs,)
            expected = [t.numpy() for t in torch_outputs]
        try:
            import onnx
            import onnxruntime as ort
            onnx_path = output / f"efficient-sam-ti-{name}.onnx"
            torch.onnx.export(module, args, str(onnx_path), opset_version=17,
                              dynamo=False, input_names=input_names, output_names=output_names)
            onnx.checker.check_model(str(onnx_path))
            options = ort.SessionOptions()
            options.intra_op_num_threads = 6
            session = ort.InferenceSession(str(onnx_path), options, providers=["CPUExecutionProvider"])
            feed = {key: value.numpy() for key, value in zip(input_names, args)}
            actual = session.run(None, feed)
            record["onnx"] = {"bytes": onnx_path.stat().st_size,
                              "max_abs_error": [float(np.abs(a-b).max()) for a,b in zip(actual,expected)],
                              "mean_abs_error": [float(np.abs(a-b).mean()) for a,b in zip(actual,expected)],
                              "warm_cpu_seconds": measure(lambda: session.run(None, feed))}
        except Exception:
            record["onnx_error"] = traceback.format_exc()
        try:
            import coremltools as ct
            # Freeze precomputes the constant positional embedding resize and
            # avoids exporting an unsupported bicubic operation to Core ML.
            traced = torch.jit.freeze(torch.jit.trace(module, args, check_trace=False).eval())
            package = ct.convert(traced, convert_to="mlprogram",
                                 inputs=[ct.TensorType(name=n, shape=tuple(a.shape))
                                         for n,a in zip(input_names,args)],
                                 outputs=[ct.TensorType(name=n) for n in output_names],
                                 compute_precision=ct.precision.FLOAT16,
                                 minimum_deployment_target=ct.target.iOS16)
            package_path = output / f"efficient-sam-ti-{name}.mlpackage"
            package.save(str(package_path))
            feed = {key: value.numpy() for key,value in zip(input_names,args)}
            actual = package.predict(feed)
            record["coreml_fp16"] = {
                "bytes": sum(p.stat().st_size for p in package_path.rglob("*") if p.is_file()),
                "max_abs_error": [float(np.abs(actual[n]-b).max()) for n,b in zip(output_names,expected)],
                "mean_abs_error": [float(np.abs(actual[n]-b).mean()) for n,b in zip(output_names,expected)],
                "warm_mac_seconds": measure(lambda: package.predict(feed)),
                "compute_units_requested": "ALL; actual ANE/GPU placement not instrumented",
            }
        except Exception:
            record["coreml_error"] = traceback.format_exc()
        report["components"][name] = record
        write_json(evidence / "mobile-export.json", report)
        print(name, json.dumps(record), flush=True)


if __name__ == "__main__":
    main()
