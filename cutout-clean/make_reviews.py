"""Evidence panels only; no image generation or segmentation changes.
Baseline pixels are read from the committed fb28e3a artifacts and the supplied
newwall reference. Crop locations are derived from alpha edges, never authored.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import json, hashlib, os, numpy as np

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'cutout-clean'
REFERENCE=Path(os.environ.get('BOULDER_CUTOUT_REFERENCE',OUT/'reference'))
PAPER=(238,235,228)
FONT=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',24)
SMALL=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',18)
ROWS=json.loads((ROOT/'colorfirst/review.json').read_text())['routes']+[{'wall':'newwall','color':c} for c in ['blue','black']]

def contain(im,size):
    panel=Image.new('RGB',size,PAPER); im=im.copy();im.thumbnail(size,Image.Resampling.LANCZOS)
    panel.paste(im,((size[0]-im.width)//2,(size[1]-im.height)//2));return panel

def composite(im):
    bg=Image.new('RGBA',im.size,(*PAPER,255));bg.alpha_composite(im.convert('RGBA'));return bg.convert('RGB')

def load(row):
    wall,color=row['wall'],row['color'];rd=OUT/wall/color
    olddir=(REFERENCE if wall=='newwall' else ROOT/'cutout')/wall/color
    original=Image.open(ROOT/'colorfirst'/wall/'photo.png').convert('RGB')
    old=Image.open(olddir/'rgba.png').convert('RGBA');new=Image.open(rd/'rgba.png').convert('RGBA')
    assert old.size==new.size==original.size,(wall,color,old.size,new.size,original.size)
    return rd,olddir,original,old,new

def boxes_for(old,new):
    a=np.asarray(old.getchannel('A'),dtype=float)/255
    b=np.asarray(new.getchannel('A'),dtype=float)/255
    # Old soft alpha includes its decorative fringe. The local opaque-colour
    # residual ranks difficult boundaries; changed boundaries get extra weight.
    seed=Image.fromarray(np.uint8(a>.97)*255)
    coverage=np.asarray(seed.filter(ImageFilter.BoxBlur(10)),dtype=float)/255
    rgb=np.asarray(old.convert('RGB'),dtype=float)
    local=np.asarray(old.convert('RGB').filter(ImageFilter.BoxBlur(10)),dtype=float)
    residual=np.linalg.norm(rgb-local,axis=2)/441.7
    band=(a>.015)&(a<.985)
    edge=(np.abs(a-np.roll(a,1,0))+np.abs(a-np.roll(a,1,1)))>.1
    score=(band*(.2+residual)+edge*.2)*(1+np.abs(a-b))
    score*=coverage>.02
    # Pool tiles using an integral image. Space the three crops apart.
    h,w=a.shape;side=max(64,round(max(w,h)*.065));side=min(side,144)
    integral=np.pad(score,((1,0),(1,0))).cumsum(0).cumsum(1)
    candidates=[]
    for y in range(0,max(1,h-side),max(12,side//3)):
        for x in range(0,max(1,w-side),max(12,side//3)):
            x1=min(w,x+side);y1=min(h,y+side)
            value=integral[y1,x1]-integral[y,x1]-integral[y1,x]+integral[y,x]
            if value>0:candidates.append((value,[x,y,x1,y1]))
    chosen=[]
    ranked=sorted(candidates,reverse=True)
    for mode in ['worst-old','retained-edge','another-old']:
        for value,box in ranked:
            cx=(box[0]+box[2])/2;cy=(box[1]+box[3])/2
            if not all(np.hypot(cx-(other[0]+other[2])/2,cy-(other[1]+other[3])/2)>side*.8 for other in chosen):continue
            if mode=='retained-edge':
                region=b[box[1]:box[3],box[0]:box[2]]
                if ((region>.1)&(region<.99)).sum()<max(8,side*.2) or (region>.6).sum()<side:continue
            chosen.append(box);break
        if len(chosen)<['worst-old','retained-edge','another-old'].index(mode)+1:
            for _,box in ranked:
                if box not in chosen:chosen.append(box);break
    assert len(chosen)==3,'Each route must have three real edge crops'
    return chosen

index=[];tiles=[];bywall={}
for row in ROWS:
    wall,color=row['wall'],row['color'];rd,olddir,original,old,new=load(row)
    before,after=composite(old),composite(new)
    before.save(rd/'baseline.png');after.save(rd/'result.png')
    labels=['Original photograph','fb28e3a cutout','New cutout']
    panel=Image.new('RGB',(3*768,1120),PAPER);d=ImageDraw.Draw(panel)
    d.text((20,12),f'{wall} / {color} - same photo coordinates, uniform paper background',font=FONT,fill='#242424')
    for j,im in enumerate([original,before,after]):
        d.text((j*768+18,52),labels[j],font=FONT,fill='#242424')
        panel.paste(contain(im,(760,1016)),(j*768+4,96))
    panel.save(rd/'comparison.png',optimize=True)
    cropboxes=boxes_for(old,new)
    allcrops=Image.new('RGB',(1260,3*466),PAPER);ad=ImageDraw.Draw(allcrops)
    for n,box in enumerate(cropboxes,1):
        crop=Image.new('RGB',(1260,466),PAPER);cd=ImageDraw.Draw(crop)
        cd.text((12,8),f'{wall}/{color} edge {n}: {box} (source pixels)',font=SMALL,fill='#242424')
        for j,im in enumerate([original,before,after]):
            cd.text((j*420+12,38),labels[j],font=SMALL,fill='#242424')
            crop.paste(im.crop(box).resize((408,396),Image.Resampling.NEAREST),(j*420+6,66))
        crop.save(rd/f'edge-{n}.png',optimize=True);allcrops.paste(crop,(0,(n-1)*466))
    allcrops.save(rd/'edges.png',optimize=True)
    audit=json.loads((rd/'audit.json').read_text())
    a=np.asarray(new.getchannel('A'))
    provenance={'wall':wall,'color':color,'baseline':str(olddir.relative_to(ROOT)) if olddir.is_relative_to(ROOT) else str(olddir),
        'baselineRgbaSha256':hashlib.sha256((olddir/'rgba.png').read_bytes()).hexdigest(),
        'sourceSha256':hashlib.sha256((ROOT/'colorfirst'/wall/'photo.png').read_bytes()).hexdigest(),
        'crops':cropboxes,'cropRule':'worst old fringe, retained soft edge, another old fringe; local colour residual and spatial separation',
        'alpha':{'visiblePixels':int((a>0).sum()),'softPixels':int(((a>0)&(a<255)).sum())},
        'counts':{'selected':len(audit['selected']),'supports':len(audit['supports']),
        'rejectedCandidates':len(audit['rejected']),'rejectedReasons':{}},'timing':audit['timing']}
    for r in audit['rejected']:
        reason=r['reason'];provenance['counts']['rejectedReasons'][reason]=provenance['counts']['rejectedReasons'].get(reason,0)+1
    (rd/'evidence.json').write_text(json.dumps(provenance,indent=2)+'\n')
    index.append(provenance)
    tile=panel.resize((768,373),Image.Resampling.LANCZOS);tiles.append(tile);bywall.setdefault(wall,[]).append(tile)
    print(wall,color,provenance['counts'])
for wall,images in bywall.items():
    sheet=Image.new('RGB',(768,len(images)*373),PAPER)
    for i,im in enumerate(images):sheet.paste(im,(0,i*373))
    sheet.save(OUT/wall/'review-sheet.jpg',quality=94)
overview=Image.new('RGB',(768*3,373*7),PAPER)
for i,im in enumerate(tiles):overview.paste(im,((i%3)*768,(i//3)*373))
overview.save(OUT/'overview.png',optimize=True)
(OUT/'evidence.json').write_text(json.dumps({'baselineCommit':'fb28e3a','routes':index},indent=2)+'\n')
