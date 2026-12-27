import json
import numpy as np
from common import OUT
latest={}
for line in (OUT/"runs.jsonl").read_text().splitlines():
    row=json.loads(line)
    if row.get("event")=="inference":latest[row["method"],row["image"]]=row
summary=[]
for method in sorted(set(key[0] for key in latest)):
    runs=[v for (m,n),v in latest.items() if m==method]
    warm=[v["seconds"]*1000 for v in runs if v["image"]!="yellow-real"]
    summary.append({"method":method,"images":len(runs),"warm_median_ms":float(np.median(warm)),
                    "warm_min_ms":min(warm),"warm_max_ms":max(warm),
                    "first_image_ms":next((v["seconds"]*1000 for v in runs if v["image"]=="yellow-real"),None)})
(OUT/"timings.json").write_text(json.dumps(summary,indent=2))
for row in summary:print(row["method"],round(row["warm_median_ms"],1),round(row["warm_min_ms"],1),round(row["warm_max_ms"],1))
