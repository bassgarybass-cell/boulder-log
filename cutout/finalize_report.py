from pathlib import Path
import json,collections,statistics,platform,subprocess,hashlib,re
root=Path(__file__).resolve().parent.parent;out=root/'cutout'
judgements=[
('yellow-real','yellow','better','Real pocket walls, bevels and mounted-hold pixels survive, including the small pale fitting on the right volume that round 4 omits. The grey carrier is retained. Soft edges and dirt remain.'),
('yellow-real','green','worse','Partial neighbouring route: a pale false fragment persists and the grey carrier of the tiny green hold is missing. Very dark clipped edge holds are less legible.'),
('yellow-real','teal','better','The clipped vertical and diagonal bodies keep their actual curves and shading instead of planar slabs. The sunlight band is still visible; this is not relighting.'),
('yellow-real','pink','better','The cropped pink crescent follows the photograph and preserves its scoop. The adjacent teal body is excluded in the final run. The chalked lip is still soft.'),
('yellow-real','grey','worse','Neutral ownership differs materially from round 4: the left carrier is extracted, while the previously selected right grey body is absent. Foreign-hold removal leaves holes. Not a confirmed grey route.'),
('wall-red-blue','pink','same','Small pink selections and several real dark carriers remain. Their photographic faces are faithful but difficult to read on charcoal; tiny fallback objects and support edges are unresolved.'),
('wall-red-blue','green','better','Clipped green forms retain smooth photographic surfaces and sensible silhouettes. This is only the visible fragment of a route.'),
('wall-red-blue','blue','better','Rounded blue bodies and small mounted blue holds retain real shape. Red carriers under blue holds are deliberately retained as differently coloured supports; they are not recoloured blue. Dark/soft boundary remnants remain.'),
('wall-red-blue','black','worse','Very dark photographic faces lose readability and remain fragmented compared with the cleaner baseline. Neutral ownership is ambiguous; a grey edge fragment is still included.'),
('wall-red-blue','red','better','Real concave gaps and separate red surfaces replace the large filled geometric wedge. The red sign is rejected in the final run. Tiny red fragments and worn texture remain.'),
('wall-red-blue','teal','better','The large clipped shell has its actual curved surface instead of faceted geometry. The photo crop still prevents full-body assessment.'),
('wc-render-1','teal','better','Actual round holds and concave cups replace false angular approximations; purple supports carrying teal holds are retained. Some very small mounted selections remain unresolved.'),
('wc-render-1','purple','same','The major purple volumes retain photographic faces, but the baseline already had clear planar structure. Removing foreign teal holds leaves transparent holes and the darker result is less clean.'),
('wc-render-2','pink','same','The large pink hold is faithful and the black carriers remain. Tiny pink detections still depend partly on colour fallback; no reliable inventory improvement is established.'),
('wc-render-2','black','better','The actual curved black bodies replace the falsely faceted right-hand body. Chalk remains strongly visible and contrast on charcoal is low.'),
('wc-render-3','green','better','The broad lower carrier and several real mounted-hold supports are recovered photographically. The large wall-panel false positive is gone. Some central sliver supports are missing, leaving small green holds floating.'),
('wc-render-3','black','worse','The partial dark/wood-faced selections are fragmented and foreign-hold holes are conspicuous. This ambiguous neutral palette entry is not a separately confirmed black route.'),
('wc-render-3','grey','same','Real face shading replaces invented tones on the retained neutral bodies, but the selection is incomplete and the baseline has crisper plane edges. No clear net improvement.'),
('wc-render-4','red','better','The real circular recesses, dual-material rings and upper grey carrier are preserved. Heavy chalk, a narrow attached tape tail and small boundary fragments remain; cleanup is visibly incomplete.'),
]
reviews=[dict(wall=w,color=c,verdict=v,reason=r,comparison=f'{w}/{c}/comparison.png') for w,c,v,r in judgements]
counts=dict(collections.Counter(r['verdict'] for r in reviews))
(out/'review.json').write_text(json.dumps({'method':'Subjective visual review of all development fixtures; no ground-truth masks or held-out evaluation.','counts':counts,'routes':reviews},indent=2)+'\n')
rows=[]
for r in reviews:
 a=json.loads((out/r['wall']/r['color']/'audit.json').read_text());rows.append(dict(wall=r['wall'],color=r['color'],**{k:a[k] for k in ['gridPrompts','extraPrompts','segments','selected','supports','fallback','timing']}))
timings={'hardware':subprocess.check_output(['sysctl','-n','machdep.cpu.brand_string'],text=True).strip(),'system':platform.platform(),'backend':'Headless Chrome; WASM q8; verified warm model files; shared desktop under concurrent development load','routes':rows}
(out/'timings.json').write_text(json.dumps(timings,indent=2)+'\n')
text=f"## Per-route visual verdicts\n\n**{counts.get('better',0)} better / {counts.get('same',0)} same / {counts.get('worse',0)} worse** versus round 4. These judge shape fidelity, inclusion and cleanliness together; they are not accuracy scores.\n\n| Photo / colour | Verdict | Visible evidence / remaining defect |\n|---|---|---|\n"
for r in reviews:text+=f"| [{r['wall']} / {r['color']}]({r['comparison']}) | {r['verdict']} | {r['reason']} |\n"
text+='\n## Measured desktop timing\n\nApple M5 Pro, headless Chrome, WASM/q8, warm verified model files. One full automatic run per photo, reused across colours. Shared-machine load varied; these are one-run measurements, not controlled benchmark medians. PNG export and comparison-panel assembly are excluded.\n\n| Photo | Grid + extra prompts | Load/embed (s) | AMG (s) | Assignment + wall lines (s) | Mean cleanup per colour (s) |\n|---|---:|---:|---:|---:|---:|\n'
for wall in dict.fromkeys(r['wall'] for r in rows):
 rr=[r for r in rows if r['wall']==wall];r=rr[0];t=r['timing']
 text+=f"| {wall} | 256 + {r['extraPrompts']} | {t['embeddingMs']/1000:.2f} | {t['amgMs']/1000:.2f} | {t['assignmentMs']/1000:.2f} | {statistics.mean(q['timing']['cleanupMs'] for q in rr)/1000:.2f} |\n"
amg=[r['timing']['amgMs']/1000 for r in rows];total=[r['timing']['totalMs']/1000 for r in rows]
text+=f"\nAMG ranged **{min(amg):.2f}–{max(amg):.2f} s/photo**. First-route preparation plus cleanup ranged **{min(total):.2f}–{max(total):.2f} s**. Only the first photo includes model initialization in the load/embed column. With the explicitly speculative 3–6× mobile-WASM multiplier, budget approximately **{min(total)*3:.0f}–{max(total)*6:.0f} s** for a first route on a phone; no phone inference was measured. Dense 32×32 prompting would require four times as many grid queries.\n"
text+='\n## Verification\n\n- `npm test`: **40/40 passed**, including existing geometry tests and new containment, NMS, connected-object, guided-alpha, foreground-decontamination and neutral-colour checks.\n- `tests/cutout-checks.mjs`: **19/19** artifact/provenance/soft-alpha checks passed. These do not assert perfect recall or support correctness.\n- Existing `tests/colorfirst-checks.mjs`: **19/19** passed. `tests/colorfirst-regression.ts`: **19 controlled comparisons** against `35065fa` passed.\n- `tests/cutout-ui.mjs`: detail view, both modes, 9:16 share rendering, round4/cutout cache isolation and no page errors passed. Export was rendered locally; no share/send action was invoked.\n- Typecheck, lint and production build passed. Lint retains existing repository warnings; Vite retains existing ineffective-dynamic-import warnings. No new runtime dependency.\n- The historical `test:round3` batch was not invoked because it explicitly includes the prohibited wall-banana fixture. Its relevant core tests are included in `npm test`; the full requested six-photo/19-route batch is separate.\n\nSee `checks.json`, `ui/checks.json`, `timings.json`, and each route’s `audit.json`.\n'
p=out/'REPORT.md';s=p.read_text();s=re.sub(r'<!-- RESULTS_START -->.*?<!-- RESULTS_END -->',lambda _: '<!-- RESULTS_START -->\n'+text+'\n<!-- RESULTS_END -->',s,flags=re.S) if '<!-- RESULTS_START -->' in s else s.replace('<!-- RESULTS -->','<!-- RESULTS_START -->\n'+text+'\n<!-- RESULTS_END -->');p.write_text(s)
manifest=[]
for wall in dict.fromkeys(r['wall'] for r in reviews):
 d=json.loads((root/'colorfirst'/wall/'detection.json').read_text());f=root/'colorfirst'/wall/'photo.png'
 manifest.append({'wall':wall,'sourceFixtureSha256':d.get('sourceSha256'),'correctedPhoto':str(f.relative_to(root)),'correctedPhotoSha256':hashlib.sha256(f.read_bytes()).hexdigest(),'colours':[r['color'] for r in reviews if r['wall']==wall]})
(out/'inputs.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(counts, 'AMG',min(amg),max(amg),'total',min(total),max(total))
