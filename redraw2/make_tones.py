from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'redraw2/tones'
rows=[('yellow-real','yellow'),('wall-red-blue','teal'),('wc-render-2','black'),('wc-render-4','red')]
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',32)
bg=(22,24,27)
def panel(images,labels,width,height):
 out=Image.new('RGB',(width*4,height+80),bg);d=ImageDraw.Draw(out)
 for i,(im,label) in enumerate(zip(images,labels)):
  im=im.convert('RGB');im.thumbnail((width,height),Image.Resampling.LANCZOS);out.paste(im,(i*width+(width-im.width)//2,80+(height-im.height)//2));d.text((i*width+22,25),label,font=font,fill='white')
 return out
labels=['Original photograph','3 tones (default)','4 tones','5 tones']
html='<html><meta charset="utf-8"><title>Tone comparison</title><style>body{background:#eeebe4;color:#222;font:18px system-ui;margin:30px}img{max-width:100%}</style><h1>3 / 4 / 5 tones</h1><p>Default remains 3. Same masks, outlines, scale, palette logic and light evidence.</p>'
for w,c in rows:
 p=OUT/w/c
 images=[Image.open(ROOT/'colorfirst'/w/'photo.png')]+[Image.open(p/str(n)/'raw.png') for n in [3,4,5]]
 panel(images,labels,1200,1500).save(p/'comparison.png',optimize=True)
 panel([images[0]]+[Image.open(p/str(n)/'card.png') for n in [3,4,5]],labels,1080,1920).save(p/'cards.png',optimize=True)
 html+=f'<h2>{w} / {c}</h2><a href="{w}/{c}/comparison.png"><img src="{w}/{c}/comparison.png"></a>'
 if w=='yellow-real':
  box=json.loads((ROOT/'redraw2/yellow-volumes-crop.json').read_text())['box']
  panel([im.crop(box) for im in images],labels,1200,1100).save(OUT/'yellow-volumes-closeup.png',optimize=True)
html+='<h2>Yellow volume close-up</h2><img src="yellow-volumes-closeup.png">'
(OUT/'index.html').write_text(html+'</html>')
