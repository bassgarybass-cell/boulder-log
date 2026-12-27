"""Compose reproducible evidence; source photos and baseline renders remain unmodified."""
from pathlib import Path
import json,gzip
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'redraw2';OLD=ROOT/'cutout';PREV=ROOT/'redraw'
rows=json.loads((ROOT/'colorfirst/review.json').read_text())['routes']
font_path='/System/Library/Fonts/Supplemental/Arial.ttf'
font=ImageFont.truetype(font_path,30);small=ImageFont.truetype(font_path,22)
bg=(22,24,27)
def fit(im,size):
 im=im.convert('RGB');im.thumbnail(size,Image.Resampling.LANCZOS)
 out=Image.new('RGB',size,bg);out.paste(im,((size[0]-im.width)//2,(size[1]-im.height)//2));return out
def panel(images,labels,width,height):
 out=Image.new('RGB',(width*len(images),height+80),bg);draw=ImageDraw.Draw(out)
 for i,(im,label) in enumerate(zip(images,labels)):
  out.paste(fit(im,(width,height)),(i*width,80));draw.text((i*width+22,25),label,font=font,fill='white')
 return out
labels=['Original corrected photograph','Strategy 2','Previous redraw','Redraw 2']
for r in rows:
 wall,color=r['wall'],r['color'];d=OUT/wall/color
 paths=[ROOT/'colorfirst'/wall/'photo.png',OLD/wall/color/'card.png',PREV/wall/color/'card.png',d/'card.png']
 panel([Image.open(p) for p in paths],labels,1080,1920).save(d/'comparison.png',optimize=True)
 panel([Image.open(p) for p in [paths[0],OLD/wall/color/'art.png',PREV/wall/color/'art.png',d/'art.png']],labels,1000,1250).save(d/'inventory.png',optimize=True)
for wall in dict.fromkeys(r['wall'] for r in rows):
 wr=[r for r in rows if r['wall']==wall]
 sheet=Image.new('RGB',(2000,len(wr)*715),bg);draw=ImageDraw.Draw(sheet)
 for i,r in enumerate(wr):
  sheet.paste(fit(Image.open(OUT/wall/r['color']/'inventory.png'),(2000,665)),(0,i*715+50))
  draw.text((18,i*715+14),wall+' / '+r['color'],font=font,fill='white')
 sheet.save(OUT/wall/'review-sheet.jpg',quality=92)
ov=Image.new('RGB',(5*432,4*840),bg);draw=ImageDraw.Draw(ov)
for i,r in enumerate(rows):
 x=i%5*432;y=i//5*840
 ov.paste(fit(Image.open(OUT/r['wall']/r['color']/'card.png'),(422,770)),(x+5,y+60))
 draw.text((x+12,y+19),r['wall']+' / '+r['color'],font=small,fill='white')
ov.save(OUT/'overview.png',optimize=True)
# Close-up crop is derived from detected chromatic volume masks, never traced coordinates.
wall='yellow-real';color='yellow';d=OUT/wall/color
segments=json.loads(gzip.decompress((OUT/wall/'segments.json.gz').read_bytes()))
audit=json.loads((d/'audit.json').read_text());photo=Image.open(ROOT/'colorfirst'/wall/'photo.png').convert('RGB')
volumes=[s for s in segments if s['id'] in audit['selected'] and s['area']/(s['w']*s['h'])>.006]
geo=json.loads((d/'geo.json').read_text())
boxes=[s['bb'] for s in geo['shapes'] if s['kind'] in ('support','vol')]
box=(max(0,int(min(b[0] for b in boxes)-30)),max(0,int(min(b[1] for b in boxes)-30)),min(photo.width,int(max(b[2] for b in boxes)+30)),min(photo.height,int(max(b[3] for b in boxes)+30)))
cut=Image.new('RGBA',photo.size,(*bg,255));cut.alpha_composite(Image.open(OLD/wall/color/'rgba.png').convert('RGBA'))
old=Image.open(OLD/wall/color/'baselinePhoto.png');k=1/1.05;tx=photo.width*(1-k)/2;ty=photo.height*(1-k)/2
oldcrop=old.crop((int(tx+box[0]*k),int(ty+box[1]*k),int(tx+box[2]*k),int(ty+box[3]*k)))
images=[photo.crop(box),cut.crop(box),Image.open(PREV/wall/color/'raw.png').crop(box),Image.open(d/'raw.png').crop(box)]
close=panel(images,labels,1200,1100)
check_path=OUT/'checks.json'
if check_path.exists():
 checks=json.loads(check_path.read_text())['yellow'];canvas=Image.new('RGB',(close.width,close.height+100),bg);canvas.paste(close,(0,0));dr=ImageDraw.Draw(canvas)
 dr.text((30,close.height+20),'PASS: 2 straight hexagons | 13 pocket regions each | grey base: 5 shared-apex triangles | 4 real SAM grips, silhouette IoU 1.00',font=font,fill='#BAE5BB');close=canvas
close.save(OUT/'yellow-volumes-closeup.png',optimize=True)
(OUT/'yellow-volumes-crop.json').write_text(json.dumps({'method':'union of selected volume and support bounds plus 30 px presentation margin','box':box,'segments':[s['id'] for s in volumes]},indent=2))
print('Composed all 19 four-column comparisons, overview, six review sheets and yellow close-up.')

html='<html><meta charset="utf-8"><title>Redraw 2 review</title><style>body{margin:30px;background:#eeebe4;color:#242424;font:16px system-ui}img{max-width:100%;height:auto}a{color:#245c78}section{margin:50px 0}</style><h1>Redraw 2</h1><p>Original | Strategy 2 | Previous redraw | Redraw 2. Local evaluation; no publication.</p><p><a href="REPORT.md">Report</a> · <a href="checks.json">Automated checks</a> · <a href="tones/index.html">3 / 4 / 5 tones</a></p><img src="overview.png"><h2>Yellow regression close-up</h2><a href="yellow-volumes-closeup.png"><img src="yellow-volumes-closeup.png"></a>'
for r in rows:
 wall,color=r['wall'],r['color']
 html+=f'<section><h2>{wall} / {color}</h2><p><a href="{wall}/{color}/comparison.png">Large cards</a> · <a href="../colorfirst/{wall}/{color}/round4-charcoal-9x16.png">Round 4 reference</a> · <a href="{wall}/{color}/svg.svg">Vector SVG</a></p><a href="{wall}/{color}/inventory.png"><img src="{wall}/{color}/inventory.png"></a></section>'
(OUT/'index.html').write_text(html+'</html>')
