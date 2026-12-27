"""Compose evidence panels only; segmentation is the browser TypeScript pipeline.
Requires Pillow in an isolated analysis venv; never edits source photographs.
"""
from pathlib import Path
import json,gzip
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'cutout'
rows=json.loads((ROOT/'colorfirst/review.json').read_text())['routes']
font_path='/System/Library/Fonts/Supplemental/Arial.ttf'
font=ImageFont.truetype(font_path,27)
small=ImageFont.truetype(font_path,19)
def fit(image,size,bg=(22,25,27)):
 image=image.convert('RGB');image.thumbnail(size,Image.Resampling.LANCZOS)
 out=Image.new('RGB',size,bg);out.paste(image,((size[0]-image.width)//2,(size[1]-image.height)//2));return out
for r in rows:
 wall,color=r['wall'],r['color'];d=OUT/wall/color
 panel=Image.new('RGB',(2700,1680),(22,25,27));draw=ImageDraw.Draw(panel)
 paths=[ROOT/'colorfirst'/wall/'photo.png',ROOT/'colorfirst'/wall/color/'round4-charcoal-9x16.png',d/'card.png']
 for i,(p,label) in enumerate(zip(paths,['Corrected source photo','Round 4','Strategy 2: photographic cutout'])):
  panel.paste(fit(Image.open(p),(900,1600)),(900*i,80));draw.text((900*i+20,30),label,font=font,fill='white')
 panel.save(d/'comparison.png',optimize=True)
 # Matching full-photo framing; useful for inventory / position assessment.
 panel2=Image.new('RGB',(2400,1060),(22,25,27));draw=ImageDraw.Draw(panel2)
 for i,(p,label) in enumerate(zip([paths[0],d/'baseline.png',d/'art.png'],['Source','Round 4: original-angle mode','Cutout: original-angle mode'])):
  panel2.paste(fit(Image.open(p),(800,1000)),(800*i,60));draw.text((800*i+18,20),label,font=small,fill='white')
 panel2.save(d/'inventory.png',optimize=True)
# Overview: all 19 F1 cards, with route names that match the previous manifest.
ov=Image.new('RGB',(5*360,4*690),(22,25,27));draw=ImageDraw.Draw(ov)
for i,r in enumerate(rows):
 x=i%5*360;y=i//5*690
 ov.paste(fit(Image.open(OUT/r['wall']/r['color']/'card.png'),(350,630)),(x+5,y+50))
 draw.text((x+12,y+16),r['wall']+' / '+r['color'],font=small,fill='white')
ov.save(OUT/'overview.png',optimize=True)
# All-route source/old/new contact sheets permit a complete visual audit.
for wall in dict.fromkeys(r['wall'] for r in rows):
 wr=[r for r in rows if r['wall']==wall]
 sheet=Image.new('RGB',(1440,len(wr)*650),(22,25,27));draw=ImageDraw.Draw(sheet)
 for i,r in enumerate(wr):
  sheet.paste(fit(Image.open(OUT/wall/r['color']/'inventory.png'),(1440,620)),(0,i*650+30))
  draw.text((15,i*650+5),wall+' / '+r['color'],font=small,fill='white')
 sheet.save(OUT/wall/'review-sheet.jpg',quality=90)
# Automatic volume crop: union of large selected yellow segments, no coordinates.
wall='yellow-real';color='yellow';d=OUT/wall/color
segments=json.loads(gzip.decompress((OUT/wall/'segments.json.gz').read_bytes()))
audit=json.loads((d/'audit.json').read_text());photo=Image.open(ROOT/'colorfirst'/wall/'photo.png').convert('RGB')
volumes=[s for s in segments if s['id'] in audit['selected'] and s['area']/(s['w']*s['h'])>.006 and (s['lab'][1]**2+s['lab'][2]**2)**.5>25]
boxes=[[s['box'][0]*photo.width/s['w'],s['box'][1]*photo.height/s['h'],s['box'][2]*photo.width/s['w'],s['box'][3]*photo.height/s['h']] for s in volumes]
box=(max(0,int(min(b[0] for b in boxes)-30)),max(0,int(min(b[1] for b in boxes)-30)),min(photo.width,int(max(b[2] for b in boxes)+30)),min(photo.height,int(max(b[3] for b in boxes)+30)))
cut=Image.new('RGBA',photo.size,(22,25,27,255));cut.alpha_composite(Image.open(d/'rgba.png').convert('RGBA'))
old=Image.open(d/'baselinePhoto.png')
# baselinePhoto uses original-angle's 2.5% outer margin. Undo that transform.
k=1/1.05;tx=photo.width*(1-k)/2;ty=photo.height*(1-k)/2
oldcrop=old.crop((int(tx+box[0]*k),int(ty+box[1]*k),int(tx+box[2]*k),int(ty+box[3]*k)))
close=Image.new('RGB',(3000,1060),(22,25,27));draw=ImageDraw.Draw(close)
for i,(im,label) in enumerate(zip([photo.crop(box),oldcrop,cut.crop(box)],['Photo: automatically detected volume region','Round 4','Cutout: real small holds remain in the pixels'])):
 close.paste(fit(im,(1000,1000)),(1000*i,60));draw.text((1000*i+12,20),label,font=small,fill='white')
close.save(OUT/'yellow-volumes-closeup.png',optimize=True)
(OUT/'yellow-volumes-crop.json').write_text(json.dumps({'method':'union of large selected chromatic yellow segments, plus 30px display padding','box':box,'segments':[s['id'] for s in volumes]},indent=2))
print('Wrote 19 comparisons, inventory panels, six review sheets, overview and yellow close-up.')
