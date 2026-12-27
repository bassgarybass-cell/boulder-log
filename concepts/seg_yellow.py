import cv2, numpy as np, json
im = cv2.imread('data/warp.jpg'); H,W = im.shape[:2]
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
h,s,v = [hsv[...,i].astype(int) for i in range(3)]
m = ((h>=12)&(h<=34)&(s>=120)&(v>=90)).astype(np.uint8)*255
m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3,3),np.uint8))
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5,5),np.uint8))
n, lab, st, cen = cv2.connectedComponentsWithStats(m)
for i in range(1,n):
    if st[i,4] > 80: print(i, st[i].tolist(), cen[i].round().tolist())
cv2.imwrite('/tmp/ymask.png', m)
