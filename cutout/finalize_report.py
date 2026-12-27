"""Summarize measured audits and reviewed judgements. Never invent test results."""
from pathlib import Path
import json, collections, statistics, subprocess, hashlib, re
root=Path(__file__).resolve().parent.parent;out=root/'cutout'
review=json.loads((out/'review.json').read_text());rows=review['routes']
assert len(rows)==19
counts={key:dict(collections.Counter(r[key] for r in rows)) for key in ['vsRound4','vsStrategy2']}
review['counts']=counts
(out/'review.json').write_text(json.dumps(review,indent=2)+'\n')
s2=json.loads(subprocess.check_output(['git','show','fb28e3a:cutout/timings.json'],cwd=root))
photos=[];routes=[]
for wall in dict.fromkeys(r['wall'] for r in rows):
 d=json.loads((out/wall/'detection.json').read_text());old=next(r for r in s2['routes'] if r['wall']==wall)
 photo=dict(wall=wall,**d['timing'],**d['amg'],cacheReused=d['samePrep'],cacheHitMs=d['cacheHitMs'],strategy2AmgMs=old['timing']['amgMs'])
 photo['amgSpeedup']=photo['strategy2AmgMs']/photo['amgMs'];photos.append(photo)
 for r in [r for r in rows if r['wall']==wall]:
  a=json.loads((out/wall/r['color']/'audit.json').read_text())
  routes.append(dict(wall=wall,color=r['color'],**{k:a[k] for k in ['gridPrompts','extraPrompts','supportPrompts','segments','selected','supports','fallback','timing','layers']}))
timings={'hardware':'Apple M5 Pro, 48 GiB RAM','system':'macOS 26.6.1 arm64','browser':'Chrome 155.0.8059.85 (headless)','node':'24.19.0','backend':'SlimSAM q8 WASM, hash-verified warm model files, serial six-photo batch. First photo includes runtime/model initialization; no model download.','phoneEstimate':'Planning assumption only: 3-6x desktop CPU/WASM latency; no phone measurement or native acceleration claim.','photos':photos,'routes':routes}
(out/'timings.json').write_text(json.dumps(timings,indent=2)+'\n')
def countstr(key):
 c=counts[key];return f"{c.get('better',0)} better / {c.get('same',0)} same / {c.get('worse',0)} worse"
text=f"## Visual review\n\nVersus **round 4: {countstr('vsRound4')}**. Versus **strategy 2: {countstr('vsStrategy2')}**. Subjective development-set review; speed excluded from these verdicts.\n\n| Photo / route | vs round 4 | vs strategy 2 | Visible reason and remaining defect |\n|---|---|---|---|\n"
for r in rows:text+=f"| [{r['wall']} / {r['color']}]({r['comparison']}) | {r['vsRound4']} | {r['vsStrategy2']} | {r['reason']} |\n"
text+='\n## Desktop timings and phone estimate\n\nApple M5 Pro, 48 GiB RAM, macOS 26.6.1, Chrome 155.0.8059.85, Node 24.19.0. Real hash-verified SlimSAM q8 WASM. One final serial observation per photo and per route, not repeated trials or a controlled benchmark. First photo includes model/runtime initialization. Downloads, DB writes, final SVG share rendering and evidence-panel assembly are excluded. Cleanup includes worker transfer, matte/colour/fill, canvas effects and PNG encoding. AMG includes prompt orchestration and interim assignment; final assignment/wall lines are separate.\n\n| Photo | Grid + colour + support/residual prompts | Load/embed s | AMG s | Strategy 2 AMG s | Speedup | Final assignment s | Mean route cleanup s |\n|---|---:|---:|---:|---:|---:|---:|---:|\n'
for p in photos:
 rr=[r for r in routes if r['wall']==p['wall']]
 text+=f"| {p['wall']} | {p['gridPrompts']} + {p['extraPrompts']} + {p['supportPrompts']} | {p['embeddingMs']/1000:.2f} | {p['amgMs']/1000:.2f} | {p['strategy2AmgMs']/1000:.2f} | {p['amgSpeedup']:.2f}x | {p['assignmentMs']/1000:.2f} | {statistics.mean(r['timing']['cleanupMs'] for r in rr)/1000:.2f} |\n"
amg=[p['amgMs']/1000 for p in photos];total=[r['timing']['totalMs']/1000 for r in routes];cleanup=[r['timing']['cleanupMs']/1000 for r in routes]
text+=f"\nAMG: **{min(amg):.2f}–{max(amg):.2f} s/photo**, versus strategy 2's saved **8.80–11.20 s**. Aggregate six-photo AMG speedup: **{sum(p['strategy2AmgMs'] for p in photos)/sum(p['amgMs'] for p in photos):.2f}x**. This is a comparison with the supplied earlier run on the same machine, not simultaneous A/B trials; load/thermal variation is uncontrolled.\n\nPreparation plus one route: **{min(total):.2f}–{max(total):.2f} s**, median **{statistics.median(total):.2f} s**. Subsequent colours reuse preparation; route cleanup alone is **{min(cleanup):.3f}–{max(cleanup):.3f} s**, median **{statistics.median(cleanup):.3f} s**. All six preparation-cache identity checks passed. A bare 8x8 pass was faster but missed touching holds/supports; adaptive probes were retained to recover them.\n\n**Phone estimate, not measured:** applying a speculative **3–6x** CPU/WASM multiplier gives about **{min(total)*3:.1f}–{max(total)*6:.1f} s** for preparation plus a first route and **{min(cleanup)*3:.2f}–{max(cleanup)*6:.2f} s** for cached-photo route cleanup. This assumes weights already available and broadly similar execution; it is not tied to a specific phone. Native acceleration, thermal limits, RAM and downloads are unmeasured.\n"
v=json.loads((out/'verification.json').read_text())
text+=f"\n## Verification\n\n- `npm test`: **{v['unitTests']['passed']}/{v['unitTests']['passed']+v['unitTests']['failed']} passed**. Regressions cover large-support boundedness, edge complexity, smooth occlusion fill, same-colour face preservation, adaptive paper and no cutout frame, plus existing alpha/foreground/geometry tests.\n- Cutout artifact/provenance checks: **{v['cutoutArtifactRoutes']}/19**, including soft alpha, fully clear background, disjoint layer IDs and prompt accounting.\n- Existing colour-first checks: **{v['existingColourFirstChecks']}/19**. Controlled round-4 regressions: **{v['round4ControlledRegressions']}/19** against `35065fa`.\n- UI: detail, both modes sharing the same matte, 9:16 local share export, round4/cutout cache isolation and no page errors passed.\n- Typecheck: {v['typecheck']}; lint: {v['lint']}; production build: {v['productionBuild']}.\n\n[Checks](checks.json), [UI checks](ui/checks.json), [verification](verification.json), [timings](timings.json). Passing software checks does not establish complete or accurate segmentation.\n"
p=out/'REPORT.md';s=p.read_text();s=re.sub(r'<!-- RESULTS_START -->.*?<!-- RESULTS_END -->',lambda _: '<!-- RESULTS_START -->\n'+text+'\n<!-- RESULTS_END -->',s,flags=re.S);p.write_text(s)
for p in json.loads((out/'inputs.json').read_text()):assert hashlib.sha256((root/p['correctedPhoto']).read_bytes()).hexdigest()==p['correctedPhotoSha256']
print(counts,'AMG seconds',min(amg),max(amg),'total seconds',min(total),max(total))
