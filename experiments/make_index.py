from common import *
import json


def main():
    names = [r["name"] for r in json.loads((ROOT/"results/inputs/manifest.json").read_text())]
    lines = ["# Strategy C outputs", "",
             "Read [REPORT.md](../REPORT.md) before interpreting these as physical geometry. "
             "**None of these automatic pipelines passed the grey-support five-face requirement.**", "",
             "The main folders contain the full research reference pipeline. `mobile/` uses "
             "EfficientSAM 12x12 plus LSD/ELSED; `native/` uses the tested Core ML EfficientSAM "
             "components on macOS with the same geometry. These are not phone-device benchmarks.", "",
             "| Input | Reference result | Full method contact sheet | Structure PNG | Faces PNG | Compact Core ML result |",
             "|---|---|---|---|---|---|"]
    panels = []
    for name in names:
        lines.append(f"| {name} | [Four views]({name}/{name}-result-sheet.jpg) | "
                     f"[All methods]({name}/{name}-contact-sheet.jpg) | "
                     f"[Photo + charcoal]({name}/{name}-structure.png) | "
                     f"[Faces]({name}/{name}-faces.png) | "
                     f"[Native components](native/{name}/{name}-result-sheet.jpg) |")
        panels += [(f"{name}: input", ROOT/f"results/inputs/{name}.png"),
                   ("Reference face proposals", ROOT/f"results/{name}/{name}-faces.png"),
                   ("Compact Core ML face proposals", ROOT/f"results/native/{name}/{name}-faces.png")]
    lines += ["", "[All-image overview](overview.jpg)",
              "", "[Grey detector close-ups](../research/evaluation/grey-detector-comparison.jpg)",
              "", "Raw detector overlays and their numeric line coordinates are stored together in each image folder. "
              "Names such as `deeplsd-shadowformer.png` mean DeepLSD was applied to the restored image. "
              "`deeplsd-coreml.png` is the separately executed native-model variant.",
              "", "Additional line-only alternatives are under `linegraph-*`; SAM 2 tiny reconstruction is under "
              "`reference-sam2/`. Segmentation masks and measured times remain in the per-image `.npz` and `.json` files."]
    (ROOT/"results/INDEX.md").write_text("\n".join(lines)+"\n")
    contact_sheet(panels, ROOT/"results/overview.jpg", columns=3, width=440, height=510)


if __name__ == "__main__":
    main()
