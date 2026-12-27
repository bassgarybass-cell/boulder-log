# Geometry-first research notes

Checked live upstream repositories, model cards and papers on 2026-10-20–21.
Exact Git revisions are in `source-versions.json`; Hugging Face revisions,
file sizes and weight hashes are in `model-metadata.json`.

| Candidate | Relevant evidence | Licence / selection |
| --- | --- | --- |
| MoGe-2 normals, S/B/L | One forward pass supplies direct normals, point map, depth and estimated intrinsics. Published sizes: 35M / 104M / 331M parameters. Official S/L checkpoints are 140.6 / 1323.8 MB. | MIT model cards; MIT code, Apache-2.0 DINOv2 component. Run S and L. [Repository](https://github.com/microsoft/MoGe), [L model card](https://huggingface.co/Ruicheng/moge-2-vitl-normal). |
| MoGe-3 | Released August 2026; adds sparse volumetric refinement. L checkpoint is 1481.3 MB. This is a newer candidate than the strategy examples. | MIT; current implementation explicitly excludes macOS because FlexGEMM depends on Triton. Research only on this CPU/MPS machine. [Paper](https://arxiv.org/abs/2607.17967), [installation constraints](https://github.com/microsoft/MoGe#-installation). |
| Depth Anything V2 Small | 24.8M-class depth baseline, 99.2 MB checkpoint. Relative disparity does **not** determine metric normals without calibration. | Small is Apache-2.0; B/L/G are CC-BY-NC-4.0. Run Small. [Official repository](https://github.com/DepthAnything/Depth-Anything-V2), [paper](https://arxiv.org/abs/2406.09414). |
| Depth Anything 3 | Current model families include relative, metric and multi-view variants. Small checkpoint is 137.2 MB; the README parameter count and this file size are not interchangeable. | Small/Base and Mono/Metric Large: Apache-2.0. Any-view Large/Giant and Nested: CC-BY-NC-4.0. Run Small. [Official model table](https://github.com/ByteDance-Seed/Depth-Anything-3#-model-cards), [technical report](https://depth-anything-3.github.io/assets/da3_tech_report_2025.pdf). |
| DSINE | Uses viewing rays and learned relative rotations for sharp normals. | Original Imperial licence restricts commercial use, including product-development research. Excluded from execution. [Paper](https://arxiv.org/abs/2403.00712), [actual licence](https://github.com/baegwangbin/DSINE/blob/main/LICENSE). |
| Metric3D v2 | Joint depth/normal estimation and canonical-camera handling; official ONNX support exists. | BSD-2-Clause code; upstream directs commercial inquiries to authors. Weight rights need checkpoint-specific confirmation. Research only. [Repository](https://github.com/YvanYin/Metric3D), [paper](https://arxiv.org/abs/2404.15506). |
| Marigold normals v1.1 | Direct normals from diffusion; 4-step evaluation with ensembling in the paper. FP16 U-Net + VAE + text encoder total 2580 MB. | OpenRAIL++ model licence, with use conditions; not equivalent to MIT. Download started but was stopped after the mobile constraint was reread. **Not executed; no quality claim.** [Model card](https://huggingface.co/prs-eth/marigold-normals-v1-1), [paper](https://arxiv.org/abs/2505.09358). |
| StableNormal | Diffusion normal estimator with stable initialization and refinement; turbo available. FP16 checkpoint components alone total about 4.06 GB, before other required backbone assets. | Apache-2.0 code/model metadata; dependency licences also matter. Research only. [Repository](https://github.com/Stable-X/StableNormal), [paper](https://arxiv.org/abs/2406.16864), [model](https://huggingface.co/Stable-X/stable-normal-v0-1). |
| SAM 2.1 Hiera Tiny | 156.0 MB official checkpoint. Generates region proposals; neither semantic identity nor planarity follows from a SAM mask. | Apache-2.0 model/code, separately licensed optional connected-component component. Run automatic masks locally. [Repository](https://github.com/facebookresearch/sam2). |

The MoGe-2 paper distinguishes global geometric accuracy from visually sharp
depth boundaries, and discusses failures caused by imperfect real depth labels.
This supports testing **both direct normals and point-derived normals**, not
assuming that a sharp depth picture gives the correct small faces.
[MoGe-2 paper](https://arxiv.org/html/2507.02546v1).

For plane recovery, RANSAC with point-to-plane residuals and normal consistency
is established practice. Spatial connectivity is necessary: two disconnected
parallel faces should not become one object. This prototype implements these
small numerical operations in NumPy/SciPy rather than compiling the entire PCL
stack. [PCL plane tutorial](https://pointclouds.org/documentation/tutorials/planar_segmentation.html),
[Open3D plane segmentation](https://www.open3d.org/html/tutorial/geometry/pointcloud.html).

## Browser and cost evidence

Official MoGe-2 ONNX models export **forward only**. Focal/shift recovery,
reprojection and other `infer()` processing must be implemented separately.
The official S ONNX is 140.9 MB FP32. A weight-only FP16 or INT8 size estimate is
not a tested browser deployment. [Official ONNX instructions](https://github.com/microsoft/MoGe/blob/main/docs/onnx.md).

Transformers.js supports WebGPU, but that does not automatically add an
arbitrary model architecture or its geometry postprocessing. ONNX Runtime Web
is the lower-level option. Browser memory and tensor-buffer limits also
matter. [Transformers.js WebGPU](https://huggingface.co/docs/transformers.js/en/guides/webgpu),
[ORT Web large models](https://onnxruntime.ai/docs/tutorials/web/large-models.html).

For an illustrative server budget, Modal lists L4 at $0.000222/GPU-second,
CPU at $0.0000131/core-second and RAM at $0.00000222/GiB-second.
An L4 + 2 physical CPU cores + 8 GiB RAM therefore costs
$0.00026596 per billed second: $0.00266 for 10 seconds or $0.00798 for 30
seconds. These are **conditional cost calculations, not measured GPU latency**.
Model loading and the default 60-second keep-alive can also be billed.
No server was provisioned. [Current pricing](https://modal.com/pricing).

## Native mobile update

The final strategy update allows native iOS/Android and approximately 50–100 MB.
Large/diffusion models remain references, irrespective of desktop speed.

- **DA2 Small:** Apple supplies an Apache-2.0 FP16 Core ML package of about
  49.8 MB. Its published measurements are 31.10 ms on iPhone 12 Pro Max and
  33.90 ms on iPhone 15 Pro Max. We downloaded the package, verified its
  hashes, and actually ran it on all seven images on the Mac. The package's
  declared input is **518×392**, despite the card mentioning 518×396.
  These are inference-only figures. [Apple package and benchmarks](https://huggingface.co/apple/coreml-depth-anything-v2-small).
- **Android DA2:** Qualcomm publishes Small at 518×518, with ONNX/QNN and
  TFLite exports. Listed TFLite NPU times include 30.652 ms on Snapdragon
  8 Gen 3 and 67.65 ms on 8 Gen 1. These vendor benchmarks are not measurements
  of our reconstruction pipeline. Preserve the original Small model's
  Apache-2.0 terms, regardless of wrapper metadata.
  [Qualcomm model/export table](https://huggingface.co/qualcomm/Depth-Anything-V2).
- **MoGe-2 Small:** a community conversion author publishes a 136 MB FP32
  LiteRT graph at 448² and reports ~522 ms on Pixel 8a GPU. This is useful
  evidence of feasibility but exceeds the weight budget as published;
  its forward output still needs geometric calibration. We did not execute
  that Android package. Our own Core ML export attempt and outcome are
  recorded in `moge-coreml-export.json`: **71.645 MB FP16, successfully exported
  and executed on all seven inputs**, with direct-normal parity checks.
  [Conversion author's model card](https://huggingface.co/mlboydaisuke/MoGe-2-LiteRT).
- **SAM:** Apple supplies FP16 Core ML SAM2 Tiny; that does not make hundreds
  of automatic prompts cheap, nor does SAM recover face geometry. It is
  excluded from the proposed minimal mobile pipeline.
  [Apple SAM2 Tiny](https://huggingface.co/apple/coreml-sam2-tiny).
- **Quantization:** weight compression may help memory/latency, but device
  backends can also decompress eagerly. Do not infer phone latency from
  checkpoint megabytes. [Apple optimization guidance](https://apple.github.io/coremltools/docs-guides/source/opt-overview.html).

Additional current candidate: Hyden's MoGe-v2 normals use the FAIR
Noncommercial Research License, so they do not improve this product's
commercial-friendly shortlist. [Author model card](https://huggingface.co/facebook/hyden-mogev2-surface-normal).

The Core ML exporter encountered the known NumPy 2.4 scalar-cast problem.
The experiment applies a narrow, documented in-process scalar `.item()` fix;
it does not edit upstream packages. [Upstream issue](https://github.com/apple/coremltools/issues/2633).

## What the experiment can establish

Seven supplied images are a small qualitative stress test, not a benchmark
demonstrating a globally optimal model. Only the grey support has a supplied
face annotation. No calibrated depth or normal ground truth is supplied.
Measure latency and controlled-perturbation consistency; judge topology and
artifacts visually. A low residual on a model's own point map is not proof of
physical correctness. True surface normals do not change when illumination
changes, but an RGB network's *predictions* can.
