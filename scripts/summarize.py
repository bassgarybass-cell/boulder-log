"""Artifact integrity and measured runtime aggregation, without quality claims."""
import json
import hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from common import ROOT,NAMES

mapping={
 "classical":(None,None),
 "mobile-small":("moge-small","geometry-moge-small"),
 "mobile-coreml":("da2-coreml","geometry-da2-coreml"),
 "mobile-da3":("da3-small","geometry-da3-small"),
 "mobile-moge":("moge-coreml","geometry-moge-coreml"),
 "final":("moge-large","geometry-moge-large"),
}
manifest=[]
rows=[]
def assert_finite(value):
    if isinstance(value,float):
        assert np.isfinite(value),value
    elif isinstance(value,list):
        for x in value: assert_finite(x)
    elif isinstance(value,dict):
        for x in value.values(): assert_finite(x)
for folder,(model,proposal) in mapping.items():
    model_rows={}
    proposal_rows={}
    if model:
        model_rows={r["name"]:r for r in json.loads((ROOT/"results/predictions"/model/"timings.json").read_text())["runs"]}
        proposal_rows={r["name"]:r for r in json.loads((ROOT/"results/predictions"/proposal/"timings.json").read_text())}
    for name in NAMES:
        size=Image.open(ROOT/"results/inputs"/f"{name}.png").size
        for suffix in ("structure","structure-charcoal","faces"):
            p=ROOT/"results"/folder/f"{name}-{suffix}.png"
            with Image.open(p) as im:
                assert im.size==size,(p,im.size,size)
                im.verify()
            manifest.append(dict(path=str(p.relative_to(ROOT)),sha256=hashlib.sha256(p.read_bytes()).hexdigest(),size=list(size)))
        assert (ROOT/"results"/folder/f"{name}-contact-sheet.png").exists()
        geometry=json.loads((ROOT/"results"/folder/f"{name}-geometry.json").read_text())
        assert_finite(geometry)
        row=dict(pipeline=folder,name=name,postprocess_seconds=geometry["seconds"],
                 objects=len(geometry.get("objects",[])),wall_lines=len(geometry.get("wall_lines",[])))
        if model:
            m=model_rows[name]
            row.update(inference_seconds=m["seconds"],proposal_seconds=proposal_rows[name]["seconds"],
                       calibration_seconds=m.get("calibration_seconds",0))
            row["staged_total_seconds"]=sum(row[k] for k in ("inference_seconds","proposal_seconds","calibration_seconds","postprocess_seconds"))
        rows.append(row)
summary={}
for folder in mapping:
    selected=[r for r in rows if r["pipeline"]==folder]
    summary[folder]={}
    for key in ("inference_seconds","proposal_seconds","postprocess_seconds","calibration_seconds","staged_total_seconds"):
        times=[r[key] for r in selected if key in r]
        if times:
            summary[folder][key]=dict(median=float(np.median(times)),min=min(times),max=max(times))
record=dict(verified_png_count=len(manifest),all_output_dimensions_match_inputs=True,
            all_geometry_json_finite=True,artifact_manifest=manifest,runtime_rows=rows,
            runtime_summary=summary,
            timing_note="Stage sum, not a phone benchmark. Reconstruction timer includes PNG I/O; contact sheet generation is excluded. Reference total omits SAM and proposal-merging overhead.")
(ROOT/"results/evaluation/artifact-checks.json").write_text(json.dumps(record,indent=2))
print(json.dumps({k:v for k,v in record.items() if k not in ("artifact_manifest","runtime_rows")},indent=2))
