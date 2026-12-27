"""Evidence composition only; all extraction is the app's TypeScript pipeline.
Strategy 2 pixels are read from the pinned commit, never rerendered or modified.
"""
from pathlib import Path
from io import BytesIO
import json, gzip, subprocess
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'cutout'
rows=json.loads((ROOT/'colorfirst/review.json').read_text())['routes']
font_path='/System/Library/Fonts/Supplemental/Arial.ttf'
font=ImageFont.truetype(font_path,23)
small=ImageFont.truetype(font_path,18)
def baseline(path):
 return Image.open(BytesIO(subprocess.check_output(['git','show','fb28e3a:cutout/'+path],cwd=ROOT)))
def fit(image,size,bg=(22,24,27)):
 image=image.convert('RGB'); image.thumbnail(size,Image.Resampling.LANCZOS)
 out=Image.new('RGB',size,bg);out.paste(image,((size[0]-image.width)//2,(size[1]-image.height)//2));return out
for r in rows:
 wall,color=r['wall'],r['color'];d=OUT/wall/color
 imgs=[Image.open(ROOT/'colorfirst'/wall/'photo.png'),Image.open(ROOT/'colorfirst'/wall/color/'round4-charcoal-9x16.png'),baseline(f'{wall}/{color}/card.png'),Image.open(d/'card.png')]
 panel=Image.new('RGB',(2800,1320),(22,24,27));draw=ImageDraw.Draw(panel)
 for i,(im,label) in enumerate(zip(imgs,['Original (corrected photo)','Round 4','Strategy 2','Merged'])):
  panel.paste(fit(im,(700,1250)),(700*i,70));draw.text((700*i+18,25),label,font=font,fill='white')
 panel.save(d/'comparison.png',optimize=True)
 # Same photo-coordinate framing for inventory, kept as an ignored audit asset.
 imgs=[imgs[0],Image.open(d/'baseline.png'),baseline(f'{wall}/{color}/art.png'),Image.open(d/'art.png')]
 panel=Image.new('RGB',(2400,810),(22,24,27));draw=ImageDraw.Draw(panel)
 for i,(im,label) in enumerate(zip(imgs,['Original','Round 4','Strategy 2','Merged'])):
  panel.paste(fit(im,(600,750)),(600*i,60));draw.text((600*i+18,20),label,font=small,fill='white')
 panel.save(d/'inventory.png',optimize=True)
ov=Image.new('RGB',(1800,2760),(22,24,27));draw=ImageDraw.Draw(ov)
for i,r in enumerate(rows):
 x=i%5*360;y=i//5*690
 ov.paste(fit(Image.open(OUT/r['wall']/r['color']/'card.png'),(350,630)),(x+5,y+50))
 draw.text((x+12,y+16),r['wall']+' / '+r['color'],font=small,fill='white')
ov.save(OUT/'overview.png',optimize=True)
for wall in dict.fromkeys(r['wall'] for r in rows):
 wr=[r for r in rows if r['wall']==wall]
 sheet=Image.new('RGB',(1920,len(wr)*680),(22,24,27));draw=ImageDraw.Draw(sheet)
 for i,r in enumerate(wr):
  sheet.paste(fit(Image.open(OUT/wall/r['color']/'inventory.png'),(1920,648)),(0,i*680+30))
  draw.text((15,i*680+5),wall+' / '+r['color'],font=small,fill='white')
 sheet.save(OUT/wall/'review-sheet.jpg',quality=93)
wall='yellow-real';color='yellow';d=OUT/wall/color
segments=json.loads(gzip.decompress((OUT/wall/'segments.json.gz').read_bytes()))
audit=json.loads((d/'audit.json').read_text());photo=Image.open(ROOT/'colorfirst'/wall/'photo.png').convert('RGB')
volumes=[s for s in segments if s['id'] in audit['selected'] and s['area']/(s['w']*s['h'])>.006 and (s['lab'][1]**2+s['lab'][2]**2)**.5>25]
boxes=[[s['box'][0]*photo.width/s['w'],s['box'][1]*photo.height/s['h'],s['box'][2]*photo.width/s['w'],s['box'][3]*photo.height/s['h']] for s in volumes]
box=(max(0,int(min(b[0] for b in boxes)-30)),max(0,int(min(b[1] for b in boxes)-30)),min(photo.width,int(max(b[2] for b in boxes)+30)),min(photo.height,int(max(b[3] for b in boxes)+30)))
def composite(im):
 canvas=Image.new('RGBA',photo.size,(22,24,27,255));canvas.alpha_composite(im.convert('RGBA'));return canvas
cut=composite(Image.open(d/'rgba.png'));s2=composite(baseline(f'{wall}/{color}/rgba.png'))
old=Image.open(d/'baselinePhoto.png');k=1/1.05;tx=photo.width*(1-k)/2;ty=photo.height*(1-k)/2
oldcrop=old.crop((int(tx+box[0]*k),int(ty+box[1]*k),int(tx+box[2]*k),int(ty+box[3]*k)))
close=Image.new('RGB',(3200,860),(22,24,27));draw=ImageDraw.Draw(close)
for i,(im,label) in enumerate(zip([photo.crop(box),oldcrop,s2.crop(box),cut.crop(box)],['Original','Round 4','Strategy 2','Merged'])):
 close.paste(fit(im,(800,800)),(800*i,60));draw.text((800*i+18,20),label,font=font,fill='white')
close.save(OUT/'yellow-volumes-closeup.png',optimize=True)
(OUT/'yellow-volumes-crop.json').write_text(json.dumps({'method':'union of large selected chromatic yellow segments plus 30px display padding','box':box,'segments':[s['id'] for s in volumes]},indent=2))
print('Wrote 19 four-panel comparisons, inventory panels, overview and yellow close-up.')
