"""Rebuild annotated review sheets from saved outputs without rerunning models."""
import json
from common import ROOT,NAMES,contact_sheet

for folder in ("mobile-small","mobile-coreml","mobile-da3","mobile-moge","final"):
    out=ROOT/"results"/folder
    for name in NAMES:
        metadata=out/f"{name}-geometry.json"
        if not metadata.exists():
            continue
        row=json.loads(metadata.read_text())
        model=row["model"]
        normals=("Normals from relative-depth proxy" if model.startswith("da2")
                 else "Normals from predicted depth" if model.startswith("da3")
                 else "Raw direct-normal prediction")
        items=[("Input (outer UI cropped)",ROOT/"results/inputs"/f"{name}.png"),
               (normals,ROOT/"results/predictions"/model/f"{name}-normal.png"),
               ("Depth prediction / proxy",ROOT/"results/predictions"/model/f"{name}-depth.png"),
               ("Geometry regions",out/f"{name}-segments.png"),
               ("Structure over photo",out/f"{name}-structure.png"),
               ("Structure on charcoal",out/f"{name}-structure-charcoal.png"),
               ("Flat faces / curved bands",out/f"{name}-faces.png"),
               ("Region proposals before UI exclusion",ROOT/"results/predictions"/row["proposals"]/f"{name}-masks.png")]
        title=f"{name} | {model}{' REFERENCE ONLY' if model=='moge-large' else ''} | geometry work size {row.get('work_size',1024)}"
        contact_sheet(items,out/f"{name}-contact-sheet.png",columns=4,cell=(440,480),title=title)
