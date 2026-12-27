# Strategy C outputs

Read [REPORT.md](../REPORT.md) before interpreting these as physical geometry. **None of these automatic pipelines passed the grey-support five-face requirement.**

The main folders contain the full research reference pipeline. `mobile/` uses EfficientSAM 12x12 plus LSD/ELSED; `native/` uses the tested Core ML EfficientSAM components on macOS with the same geometry. These are not phone-device benchmarks.

| Input | Reference result | Full method contact sheet | Structure PNG | Faces PNG | Compact Core ML result |
|---|---|---|---|---|---|
| yellow-real | [Four views](yellow-real/yellow-real-result-sheet.jpg) | [All methods](yellow-real/yellow-real-contact-sheet.jpg) | [Photo + charcoal](yellow-real/yellow-real-structure.png) | [Faces](yellow-real/yellow-real-faces.png) | [Native components](native/yellow-real/yellow-real-result-sheet.jpg) |
| wall-banana | [Four views](wall-banana/wall-banana-result-sheet.jpg) | [All methods](wall-banana/wall-banana-contact-sheet.jpg) | [Photo + charcoal](wall-banana/wall-banana-structure.png) | [Faces](wall-banana/wall-banana-faces.png) | [Native components](native/wall-banana/wall-banana-result-sheet.jpg) |
| wall-red-blue | [Four views](wall-red-blue/wall-red-blue-result-sheet.jpg) | [All methods](wall-red-blue/wall-red-blue-contact-sheet.jpg) | [Photo + charcoal](wall-red-blue/wall-red-blue-structure.png) | [Faces](wall-red-blue/wall-red-blue-faces.png) | [Native components](native/wall-red-blue/wall-red-blue-result-sheet.jpg) |
| wc-render-1 | [Four views](wc-render-1/wc-render-1-result-sheet.jpg) | [All methods](wc-render-1/wc-render-1-contact-sheet.jpg) | [Photo + charcoal](wc-render-1/wc-render-1-structure.png) | [Faces](wc-render-1/wc-render-1-faces.png) | [Native components](native/wc-render-1/wc-render-1-result-sheet.jpg) |
| wc-render-2 | [Four views](wc-render-2/wc-render-2-result-sheet.jpg) | [All methods](wc-render-2/wc-render-2-contact-sheet.jpg) | [Photo + charcoal](wc-render-2/wc-render-2-structure.png) | [Faces](wc-render-2/wc-render-2-faces.png) | [Native components](native/wc-render-2/wc-render-2-result-sheet.jpg) |
| wc-render-3 | [Four views](wc-render-3/wc-render-3-result-sheet.jpg) | [All methods](wc-render-3/wc-render-3-contact-sheet.jpg) | [Photo + charcoal](wc-render-3/wc-render-3-structure.png) | [Faces](wc-render-3/wc-render-3-faces.png) | [Native components](native/wc-render-3/wc-render-3-result-sheet.jpg) |
| wc-render-4 | [Four views](wc-render-4/wc-render-4-result-sheet.jpg) | [All methods](wc-render-4/wc-render-4-contact-sheet.jpg) | [Photo + charcoal](wc-render-4/wc-render-4-structure.png) | [Faces](wc-render-4/wc-render-4-faces.png) | [Native components](native/wc-render-4/wc-render-4-result-sheet.jpg) |

[All-image overview](overview.jpg)

[Grey detector close-ups](../research/evaluation/grey-detector-comparison.jpg)

Raw detector overlays and their numeric line coordinates are stored together in each image folder. Names such as `deeplsd-shadowformer.png` mean DeepLSD was applied to the restored image. `deeplsd-coreml.png` is the separately executed native-model variant.

Additional line-only alternatives are under `linegraph-*`; SAM 2 tiny reconstruction is under `reference-sam2/`. Segmentation masks and measured times remain in the per-image `.npz` and `.json` files.
