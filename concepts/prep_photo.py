import cv2,numpy as np,json
from PIL import Image, ImageFilter, ImageEnhance
im=Image.open('data/warp.jpg').convert('RGB'); W,H=im.size
S=json.load(open('data/scene.json'))
m=np.zeros((H,W),np.uint8)
for r in S['route']: cv2.fillPoly(m,[np.array(r['pts'] if r['kind']=='hold' else r['raw'],np.int32)],255)
mi=Image.fromarray(m).filter(ImageFilter.GaussianBlur(0.8))
g=im.convert('L').convert('RGB').filter(ImageFilter.GaussianBlur(1.6))
g=ImageEnhance.Contrast(g).enhance(0.85); g=ImageEnhance.Brightness(g).enhance(0.42)
g.save('data/photo_bg.jpg',quality=94)
# app editor treatment: desat 100%, dim ~40%, no blur
e=ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(0.15)).enhance(0.6); e.save('data/photo_dim.jpg',quality=94)
cut=ImageEnhance.Color(im).enhance(1.12); cut=ImageEnhance.Contrast(cut).enhance(1.05)
rgba=cut.copy(); rgba.putalpha(mi); rgba.save('data/route_cut.png')
im.save('data/photo.jpg',quality=94)
