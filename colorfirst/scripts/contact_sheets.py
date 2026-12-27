"""Build inspectable comparisons, never change the source photographs."""
from pathlib import Path
import json
import math
import gzip
from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
BG="#202328"
FONT="/System/Library/Fonts/Supplemental/Arial.ttf"
def font(n):
    try:return ImageFont.truetype(FONT,n)
    except OSError:return ImageFont.load_default()
def fit(im,size):
    return ImageOps.contain(im.convert("RGB"),size,Image.Resampling.LANCZOS)
def paste(canvas,im,box):
    x,y,w,h=box;im=fit(im,(w,h))
    canvas.paste(im,(x+(w-im.width)//2,y+(h-im.height)//2))
def pair(row,width=600):
    directory=ROOT/row["wall"]/row["color"]
    height=round(width/2*1920/1080)
    canvas=Image.new("RGB",(width,height+56),BG);d=ImageDraw.Draw(canvas)
    d.text((10,6),f'{row["wall"]} / {row["color"]}',font=font(18),fill="white")
    d.text((10,31),"Round 4",font=font(15),fill="#acb5c5")
    d.text((width//2+10,31),"Colour first",font=font(15),fill="#9be5c3")
    for i,n in enumerate(["round4-charcoal-9x16.png","share-charcoal-9x16.png"]):
        paste(canvas,Image.open(directory/n),(i*width//2,56,width//2,height))
    return canvas
rows=json.loads((ROOT/"timings.json").read_text())["report"]
for row in rows:
    directory=ROOT/row["wall"]/row["color"]
    sheet=Image.new("RGB",(1620,1010),BG);d=ImageDraw.Draw(sheet)
    for i,(name,label) in enumerate([("qa-overlay.png","Photo + selected geometry"),("round4-charcoal-9x16.png","Round 4 / identical inputs"),("share-charcoal-9x16.png","Colour first")]):
        d.text((i*540+16,14),label,font=font(22),fill="white")
        paste(sheet,Image.open(directory/name),(i*540,50,540,960))
    sheet.save(directory/"audit.jpg",quality=93)
    pair(row,1080).save(directory/"comparison.png")
for wall in dict.fromkeys(r["wall"] for r in rows):
    subset=[r for r in rows if r["wall"]==wall]
    sheet=Image.new("RGB",(1200,math.ceil(len(subset)/2)*590),BG)
    for i,row in enumerate(subset):sheet.paste(pair(row),(i%2*600,i//2*590))
    sheet.save(ROOT/wall/"overview.png")
    structure=Image.new("RGB",(1440,len(subset)*520),BG)
    sd=ImageDraw.Draw(structure)
    for j,row in enumerate(subset):
        directory=ROOT/wall/row["color"]
        sd.text((12,j*520+8),f'{wall} / {row["color"]}: line/context overlay | original-angle vector',font=font(19),fill="white")
        for i,name in enumerate(["qa-structure.png","structure-original.png"]):
            paste(structure,Image.open(directory/name),(i*720,j*520+40,720,480))
    structure.save(ROOT/wall/"structure-audit.jpg",quality=92)
    compressed=ROOT/wall/"evidence.json.gz"
    e=json.loads(gzip.decompress(compressed.read_bytes()) if compressed.exists() else (ROOT/wall/"evidence.json").read_bytes())
    depth=np.array(e["depth"]["data"]).reshape(e["depth"]["h"],e["depth"]["w"])
    lo,hi=np.percentile(depth,[2,98]);gray=np.uint8(np.clip((depth-lo)/(hi-lo),0,1)*255)
    df=np.array(e["lines"]["distance"]).reshape(e["lines"]["h"],e["lines"]["w"])
    lines=np.uint8(np.clip(df/5,0,1)*255)
    diagnostic=Image.new("RGB",(1500,700),BG);d=ImageDraw.Draw(diagnostic)
    for i,(image,label) in enumerate([(Image.open(ROOT/wall/"photo.png"),"Analysis photo"),(Image.fromarray(gray),"DA2 inverse depth (bright = closer)"),(Image.fromarray(lines),"DeepLSD distance field")]):
        d.text((500*i+12,12),label,font=font(18),fill="white")
        paste(diagnostic,image,(i*500,45,500,650))
    diagnostic.save(ROOT/wall/"model-evidence.jpg",quality=92)
overview=Image.new("RGB",(1500,math.ceil(len(rows)/5)*325+50),BG);d=ImageDraw.Draw(overview)
d.text((16,10),"FRONTAL ROUTES  |  each pair: Round 4 / Colour first",font=font(24),fill="white")
for i,row in enumerate(rows):overview.paste(pair(row,300),(i%5*300,i//5*325+50))
overview.save(ROOT/"overview.png")
inputs=Image.new("RGB",(1500,1050),BG);draw=ImageDraw.Draw(inputs)
for i,wall in enumerate(dict.fromkeys(r["wall"] for r in rows)):
    x=i%3*500;y=i//3*525
    draw.text((x+12,y+10),wall+" / analysis crop",font=font(20),fill="white")
    paste(inputs,Image.open(ROOT/wall/"photo.png"),(x,y+40,500,475))
inputs.save(ROOT/"inputs-overview.jpg",quality=92)
print(f"{len(rows)} comparisons; {len(set(r['wall'] for r in rows))} wall sheets")
