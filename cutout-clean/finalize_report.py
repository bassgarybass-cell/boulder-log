from pathlib import Path
from collections import Counter
import json,gzip
ROOT=Path(__file__).resolve().parent
review=json.loads((ROOT/'review-notes.json').read_text())
evidence=json.loads((ROOT/'evidence.json').read_text())
for row in review['routes']:
    rd=ROOT/row['wall']/row['color']
    audit=json.loads((rd/'audit.json').read_text())
    item=next(r for r in evidence['routes'] if r['wall']==row['wall'] and r['color']==row['color'])
    segments=json.load(gzip.open(ROOT/row['wall']/'segments.json.gz'))
    row.update(counts={**item['counts'],'otherColourAccepted':sum(s['color']!=row['color'] for s in segments),'fallback':len(audit['fallback'])},
               selectedIds=audit['selected'],supportIds=audit['supports'],rejected=audit['rejected'],refinements=audit['refinements'],
               comparison=f"{row['wall']}/{row['color']}/comparison.png",edges=f"{row['wall']}/{row['color']}/edges.png")
review['counts']=dict(Counter(r['verdict'] for r in review['routes']))
review['baselineCommit']='fb28e3a'
review['method']='Agent visual development-fixture review; not held-out ground truth; counts are mask nodes'
(ROOT/'review.json').write_text(json.dumps(review,indent=2)+'\n')
lines=['## Per-route visual review','', ' / '.join(f"**{review['counts'].get(k,0)} {k}**" for k in ['better','same','worse'])+' versus strategy 2. These include inventory, support association and edge quality, not just fewer halos.','',
       '| Photo / colour | Verdict | Selected + supports | Rejected candidates | Reason |','|---|---|---:|---:|---|']
for r in review['routes']:
    c=r['counts'];lines.append(f"| [{r['wall']} / {r['color']}]({r['comparison']}) | {r['verdict']} | {c['selected']} + {c['supports']} | {c['rejectedCandidates']} | {r['reason']} |")
lines+=['','## Remaining inclusions and misses','',
'The visible errors below remain unresolved. Empty per-route arrays mean no additional error was identified at the review scale, not proof of perfect recall or precision. No pixel/instance ground truth was supplied.','']
for r in review['routes']:
    parts=[]
    if r.get('falseInclusions'):parts.append('False inclusions: '+'; '.join(x.rstrip('.') for x in r['falseInclusions']))
    if r.get('misses'):parts.append('Misses: '+'; '.join(x.rstrip('.') for x in r['misses']))
    if r.get('uncertain'):parts.append('Uncertain: '+'; '.join(x.rstrip('.') for x in r['uncertain']))
    if parts:lines.append(f"- **{r['wall']}/{r['color']}** — "+'. '.join(parts)+'.')
lines+=['','Residual edge defects include shadow tongues on yellow holds, clipped/chewed chalked lips, some jagged neutral-volume boundaries, and isolated low-chroma dark fragments near neighbouring objects. Transparent holes remain where other-colour holds were removed. Background/foreground ambiguity and colour/material grouping remain unresolved in these areas; successful tests do not establish halo-free production quality.','',
        '## Measured desktop timings','',
        'Apple M5 Pro; headless Chrome, actual quantized SlimSAM inference, verified warm model files. Each photograph was prepared once and reused across its colours. Stage times are one-run measurements under shared-machine load, not benchmark medians. PNG export, JSON transfer and panel assembly are excluded.','',
        '| Photo | Grid + extra | Load/embed (s) | Ownership probes (s) | AMG (s) | Assignment/lines (s) | Mean cleanup/colour (s) |','|---|---:|---:|---:|---:|---:|---:|']
measurements=[]
for wall in dict.fromkeys(r['wall'] for r in review['routes']):
    d=json.loads((ROOT/wall/'detection.json').read_text());rows=[r for r in evidence['routes'] if r['wall']==wall]
    t=d['timing'];mean=sum(r['timing']['cleanupMs'] for r in rows)/len(rows)
    lines.append(f"| {wall} | {d['amg']['gridPrompts']} + {d['amg']['extraPrompts']} | {t['embeddingMs']/1000:.2f} | {t['ownershipMs']/1000:.2f} | {t['amgMs']/1000:.2f} | {t['assignmentMs']/1000:.2f} | {mean/1000:.2f} |")
    measurements.append({'wall':wall,'preparation':t,'amg':d['amg'],'routes':[{'color':r['color'],'timing':r['timing']} for r in rows]})
(ROOT/'timings.json').write_text(json.dumps({'hardware':'Apple M5 Pro','backend':'Chrome WASM/q8','realInference':True,'phoneMeasured':False,'report':measurements},indent=2)+'\n')
lines+=['',
'No phone runtime or peak-memory measurement was made. The model remains small, but 2048-pixel full-frame colour/alpha/distance arrays and repeated guided filters require substantial temporary memory and keep the main thread busy. This implementation still needs native/device latency and memory testing or ROI tiling before claiming phone readiness.','',
'## Verification','',
'- `npm test`: **53/53 passed**. New coverage includes trimap decontamination against bright/dark/red backgrounds, disconnected object colours, tiny-core preservation, neutral-shadow rejection, wall/exterior rules, colour splitting, shiny-black reconciliation, compact dark candidates versus bolt grids, original mounting silhouettes after colour splitting, automatic versus manual route selections, and paper-theme exports.',
'- `npm run typecheck`, `npm run lint`, and `npm run build`: passed. Lint retains existing repository React warnings; Vite retains ineffective dynamic-import warnings. No new warning in the cutout modules.',
'- Real 21-route browser batch: passed, with shared embeddings and recorded AMG/ownership/cleanup timings. All generated roles in the new colour-first route inputs remain `route`.',
'- `tests/cutout-clean-checks.mjs`: checks the 21 routes, 63 crops, soft alpha, rejection provenance, exact original baseline hashes, recovered large dark bodies, grey carrier, and UI smoke-test results.',
'- Existing colour-first artifact checks: **21/21 passed**, including automatic newwall correction/roles and unchanged yellow topology.',
'- UI smoke test: detail, both angle modes sharing the same matte, 9:16 preview, uniform paper/no dark toggle, renderer cache isolation, and no page errors. Rendering/export only; no external share action.','']
report=(ROOT/'REPORT.md').read_text()
start=report.index('<!-- RESULTS -->')
end=report.index('## Components and licences',start)
report=report[:start]+'<!-- RESULTS -->\n\n'+'\n'.join(lines)+'\n'+report[end:]
(ROOT/'REPORT.md').write_text(report)
print(review['counts'])
