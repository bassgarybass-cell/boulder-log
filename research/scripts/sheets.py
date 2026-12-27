from common import OUT, ALL_NAMES
from PIL import Image,ImageDraw,ImageOps,ImageFont
import math
order=["input","dav2-depth","dav2-derived-normal","moge-s-normal","moge-l-normal","metric3d-normal","marigold-normal","lsd","edge-drawing","elsed","deeplsd","sold2","vanishing-points","slic","chroma-lsd","slimsam","efficientsam","mobilesam","sam2","prototype-structure","prototype-faces"]
try: font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",17)
except OSError: font=ImageFont.load_default()
for name in ALL_NAMES:
    available=[(label,OUT/"methods"/label/(name+".png")) for label in order if (OUT/"methods"/label/(name+".png")).exists()]
    for suffix,label in [("large-faces","MoGe L reference faces"),("marigold-faces","Marigold reference faces"),("fan-structure","Classical fan (may abstain)")]:
        path=OUT/"proto"/(name+"-"+suffix+".png")
        if path.exists():available.append((label,path))
    cw,ch=384,350
    cols=min(4,len(available));rows=math.ceil(len(available)/cols)
    sheet=Image.new("RGB",(cw*cols,ch*rows+40),"#20232a");d=ImageDraw.Draw(sheet)
    d.text((12,9),name+" | actual local outputs; labels name the method",font=font,fill="white")
    for i,(label,path) in enumerate(available):
        x,y=(i%cols)*cw,(i//cols)*ch+40
        d.text((x+12,y+6),label,font=font,fill="white")
        im=Image.open(path).convert("RGB");im.thumbnail((cw-16,ch-40))
        sheet.paste(im,(x+(cw-im.width)//2,y+32+(ch-40-im.height)//2))
    sheet.save(OUT/f"sheet-{name}.png")
