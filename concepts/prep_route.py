import cv2, numpy as np, json
from scipy import ndimage as ndi
im = cv2.imread('data/warp.jpg'); H,W = im.shape[:2]
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); h,s,v=[hsv[...,i].astype(int) for i in range(3)]
ym = ((h>=12)&(h<=34)&(s>=120)&(v>=90)).astype(np.uint8)
ym = cv2.morphologyEx(ym, cv2.MORPH_OPEN, np.ones((3,3),np.uint8))
ym = cv2.morphologyEx(ym, cv2.MORPH_CLOSE, np.ones((5,5),np.uint8))
D = json.load(open('data/holds.json'))
sam = np.zeros((H,W),np.uint8)
for hd in D['holds']:
    cv2.fillPoly(sam,[np.array(hd['pts'],np.int32)],1)
U = ((ym|sam)>0).astype(np.uint8)
U = ndi.binary_fill_holes(U).astype(np.uint8)
U = cv2.morphologyEx(U, cv2.MORPH_OPEN, np.ones((3,3),np.uint8))
# markers: HSV components (eroded) ; split volume & tiny pair via distance peaks
n, lab = cv2.connectedComponents(ym)
markers = np.zeros((H,W),np.int32); k=0
for i in range(1,n):
    comp=(lab==i).astype(np.uint8)
    a=comp.sum()
    if a<300: continue
    dt=cv2.distanceTransform(comp,cv2.DIST_L2,5)
    if a>50000 or (1000<a<2500):
        # two peaks
        thr = 0.55*dt.max()
        pk=(dt>thr).astype(np.uint8); m2,l2=cv2.connectedComponents(pk)
        if m2-1<2:
            pk=(dt>0.35*dt.max()).astype(np.uint8); m2,l2=cv2.connectedComponents(pk)
        for j in range(1,m2): k+=1; markers[l2==j]=k
    else:
        k+=1; markers[dt>0.3*dt.max()]=k
markers[U==0]=-1
mm=markers.copy(); mm[mm<0]=0
_,(iy,ix)=ndi.distance_transform_edt(mm==0,return_indices=True)
mk=mm[iy,ix]; mk[U==0]=0
out=[]
for i in range(1,k+1):
    m=((mk==i)).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    a=int(m.sum())
    if a<200: continue
    cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    c=max(cs,key=cv2.contourArea)
    M=cv2.moments(c); cx,cy=M['m10']/M['m00'],M['m01']/M['m00']
    out.append({'area':a,'c':[cx,cy],'pts':c[:,0,:].tolist(),'volume':a>30000})
    print(i,a,round(cx),round(cy))
json.dump(out,open('data/route_raw.json','w'))
vis=im.copy()
for o in out: cv2.polylines(vis,[np.array(o['pts'])],True,(255,0,255),2)
cv2.imwrite('/tmp/route.png',vis)
