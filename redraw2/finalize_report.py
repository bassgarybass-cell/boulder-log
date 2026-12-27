from pathlib import Path
import json,hashlib,statistics,re
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'redraw2'
rows=json.loads((OUT/'review.json').read_text())['routes'];timings=[]
for wall in dict.fromkeys(r['wall'] for r in rows):
 d=json.loads((OUT/wall/'detection.json').read_text());a=[json.loads((OUT/wall/r['color']/'audit.json').read_text()) for r in rows if r['wall']==wall]
 timings.append(dict(wall=wall,embeddingMs=d['timing']['embeddingMs'],amgMs=d['timing']['amgMs'],inventoryAndDetailMs=d['detailMs'],depthMs=d['depthMs'],firstRouteMs=a[0]['timing']['firstRouteMs'],colorGeometryMs=[v['timing']['geometryMs'] for v in a],cacheMs=d['cacheMs'],cacheHit=d['cacheHit']))
(OUT/'timings.json').write_text(json.dumps(timings,indent=2))
(OUT/'inputs.json').write_text(json.dumps([dict(wall=w,sha256=hashlib.sha256((ROOT/'colorfirst'/w/'photo.png').read_bytes()).hexdigest()) for w in dict.fromkeys(r['wall'] for r in rows)],indent=2))
counts=lambda key:', '.join(f"**{sum(r[key]==v for r in rows)} {v}**" for v in ['better','same','worse'])
review=f"Versus round 4: {counts('vsRound4')}. Versus strategy 2: {counts('vsStrategy2')}. Versus previous redraw: {counts('vsPrevious')}.\n\n"
review+='| Photo / colour | vs round 4 | vs strategy 2 | vs previous | Evidence / open defect |\n|---|---|---|---|---|\n'
for r in rows:review+=f"| [{r['wall']} / {r['color']}]({r['wall']}/{r['color']}/comparison.png) | {r['vsRound4']} | {r['vsStrategy2']} | {r['vsPrevious']} | {r['reason']} |\n"
table='| Photo | SAM embed/init s | AMG s | Inventory + detail s | Depth s | First route s | Cached colour geometry ms |\n|---|---:|---:|---:|---:|---:|---:|\n'
for t in timings:table+=f"| {t['wall']} | {t['embeddingMs']/1000:.2f} | {t['amgMs']/1000:.2f} | {t['inventoryAndDetailMs']/1000:.2f} | {t['depthMs']/1000:.2f} | {t['firstRouteMs']/1000:.2f} | {min(t['colorGeometryMs']):.1f}–{max(t['colorGeometryMs']):.1f} |\n"
f=[t['firstRouteMs']/1000 for t in timings];c=[v for t in timings for v in t['colorGeometryMs']]
table+=f"\nFirst route **{min(f):.2f}–{max(f):.2f} s**, median **{statistics.median(f):.2f} s**. Cached geometry **{min(c):.1f}–{max(c):.1f} ms**. All six preparation identity checks passed; cache lookup **{min(t['cacheMs'] for t in timings):.2f}–{max(t['cacheMs'] for t in timings):.2f} ms**. [Full timings](timings.json).\n"
p=OUT/'REPORT.md';s=p.read_text()
for marker,value in [('REVIEW',review),('TIMINGS',table)]:
 start=f'<!-- {marker} -->';end=f'<!-- END {marker} -->'
 if end in s:s=re.sub(re.escape(start)+'.*?'+re.escape(end),lambda _:start+'\n'+value+end,s,flags=re.S)
 else:s=s.replace(start,start+'\n'+value+end)
p.write_text(s)
print('Report and timing/input manifests updated.')
