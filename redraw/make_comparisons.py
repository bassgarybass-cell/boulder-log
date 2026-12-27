"""Compose reproducible evidence; source photos and baseline renders remain unmodified."""
from pathlib import Path
import json,gzip
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'redraw';OLD=ROOT/'cutout'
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
labels=['Original corrected photograph','Round 4','Strategy 2','New vector redraw']
for r in rows:
 wall,color=r['wall'],r['color'];d=OUT/wall/color
 paths=[ROOT/'colorfirst'/wall/'photo.png',ROOT/'colorfirst'/wall/color/'round4-charcoal-9x16.png',OLD/wall/color/'card.png',d/'card.png']
 panel([Image.open(p) for p in paths],labels,1080,1920).save(d/'comparison.png',optimize=True)
 panel([Image.open(p) for p in [paths[0],d/'baseline.png',OLD/wall/color/'art.png',d/'art.png']],labels,1000,1250).save(d/'inventory.png',optimize=True)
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
boxes=[[s['box'][0]*photo.width/s['w'],s['box'][1]*photo.height/s['h'],s['box'][2]*photo.width/s['w'],s['box'][3]*photo.height/s['h']] for s in volumes]
box=(max(0,int(min(b[0] for b in boxes)-30)),max(0,int(min(b[1] for b in boxes)-30)),min(photo.width,int(max(b[2] for b in boxes)+30)),min(photo.height,int(max(b[3] for b in boxes)+30)))
cut=Image.new('RGBA',photo.size,(*bg,255));cut.alpha_composite(Image.open(OLD/wall/color/'rgba.png').convert('RGBA'))
old=Image.open(OLD/wall/color/'baselinePhoto.png');k=1/1.05;tx=photo.width*(1-k)/2;ty=photo.height*(1-k)/2
oldcrop=old.crop((int(tx+box[0]*k),int(ty+box[1]*k),int(tx+box[2]*k),int(ty+box[3]*k)))
images=[photo.crop(box),oldcrop,cut.crop(box),Image.open(d/'raw.png').crop(box)]
panel(images,labels,1200,1100).save(OUT/'yellow-volumes-closeup.png',optimize=True)
(OUT/'yellow-volumes-crop.json').write_text(json.dumps({'method':'union of selected volume masks plus 30 px presentation margin','box':box,'segments':[s['id'] for s in volumes]},indent=2))
print('Composed all 19 four-column comparisons, overview, six review sheets and yellow close-up.')
