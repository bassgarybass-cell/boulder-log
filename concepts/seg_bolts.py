import cv2, numpy as np, json
im = cv2.imread('data/warp.jpg'); H,W = im.shape[:2]
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
bh = cv2.morphologyEx(g, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11)))
m = (bh > 28).astype(np.uint8)
n, lab, st, cen = cv2.connectedComponentsWithStats(m)
pts=[]
for i in range(1,n):
    x,y,w,h,a = st[i]
    if 3<=a<=45 and w<=9 and h<=9 and max(w,h)<=2.2*min(w,h):
        pts.append([float(cen[i][0]),float(cen[i][1]),int(a)])
print(len(pts))
json.dump(pts, open('data/bolts_raw.json','w'))
o = im.copy()
for x,y,a in pts: cv2.circle(o,(int(x),int(y)),4,(255,0,255),1)
cv2.imwrite('/tmp/bolts.png', o)
