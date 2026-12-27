import cv2,numpy as np,json
im=cv2.imread('data/warp.jpg');H,W=im.shape[:2]
R=json.load(open('data/route_raw.json'))
lab=cv2.cvtColor(cv2.bilateralFilter(im,9,40,9),cv2.COLOR_BGR2LAB).astype(np.float32)
vis=im.copy()
for o in [r for r in R if r['volume']]:
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(o['pts'],np.int32)],1)
    m=cv2.erode(m,np.ones((5,5),np.uint8))
    X=lab[m>0]
    crit=(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,50,0.5)
    _,L,C=cv2.kmeans(X[:,:1].copy(),3,None,crit,5,cv2.KMEANS_PP_CENTERS)
    print(C.ravel())
    lm=np.zeros((H,W),np.uint8); lm[m>0]=L.ravel()+1
    cols=[(0,0,255),(0,255,0),(255,0,0)]
    for i in range(3): vis[lm==i+1]=(0.5*vis[lm==i+1]+0.5*np.array(cols[i])).astype(np.uint8)
cv2.imwrite('/tmp/fac.png',vis[880:1340,280:930])
