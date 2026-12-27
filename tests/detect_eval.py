import sys, json, subprocess
from PIL import Image, ImageDraw, ImageFont
def run(path, tag, maxside=768):
    im = Image.open(path).convert('RGB')
    fw = im.size[0]
    s = maxside / max(im.size); small = im.resize((round(im.size[0]*s), round(im.size[1]*s)), Image.BILINEAR)
    raw = f'/tmp/cd/{tag}.rgba'; open(raw,'wb').write(small.convert('RGBA').tobytes())
    out = f'/tmp/cd/{tag}.json'
    subprocess.run(['npx','tsx','tests/detect-node.ts',raw,str(small.size[0]),str(small.size[1]),str(fw),out],check=True)
    r = json.load(open(out))
    # contact sheet: one panel per palette colour (top 6)
    pal = r['palette'][:8]
    tw = 600 if im.size[0] >= im.size[1] else 360; k = tw / im.size[0]; th = int(im.size[1]*k)
    sheet = Image.new('RGB', (tw*2, (th+30)*((len(pal)+2)//2)), (10,12,16))
    font = ImageFont.load_default()
    for n, p in enumerate(pal):
        base = im.resize((tw, th)).convert('RGBA')
        dim = Image.new('RGBA', base.size, (0,0,0,110)); base = Image.alpha_composite(base, dim)
        d = ImageDraw.Draw(base)
        for b in r['blobs']:
            if b['name'] != p['name']: continue
            pts = [(x*k, y*k) for x, y in b['pts']]
            d.line(pts + [pts[0]], fill=(255,255,255) if not b['volume'] else (255,120,120), width=2)
        x, y = (n%2)*tw, (n//2)*(th+30)
        sheet.paste(base.convert('RGB'), (x, y+30))
        ImageDraw.Draw(sheet).rectangle([x+6,y+6,x+24,y+24], fill=p['hex'])
        ImageDraw.Draw(sheet).text((x+32, y+8), f"{p['name']}  holds={p['count']} vol={p['volumes']}", fill=(230,230,230), font=font)
    import time; sheet.save(f'/tmp/cd/{tag}-sheet-{int(time.time())%100000}.jpg', quality=85); print('sheet', f'/tmp/cd/{tag}-sheet-{int(time.time())%100000}.jpg')
for path, tag in [(a, b) for a, b in zip(sys.argv[1::2], sys.argv[2::2])]:
    run(path, tag)
