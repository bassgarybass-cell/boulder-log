import json,numpy as np,cv2
from scipy.spatial import cKDTree
P=np.array(json.load(open('data/bolts_raw.json')))[:,:2]
OFF=np.array([[38,35],[-38,35],[38,-35],[-38,-35]],float)
def support(P, tol=6):
    t=cKDTree(P); c=np.zeros(len(P),int)
    for o in OFF:
        d,_=t.query(P+o); c+=(d<tol)
    return c
Q=P.copy()
for it in range(4):
    c=support(Q); Q=Q[c>=2 if it<3 else c>=1]
print('kept',len(Q))
# refine: local lattice nodes missing between two confirmed neighbours along a diagonal
t=cKDTree(Q); add=[]
for p in Q:
    for o in OFF:
        q=p+2*o
        d,j=t.query(q)
        if d<7:
            mid=(p+Q[j])/2
            if t.query(mid)[0]>12: add.append(mid)
add=np.array(add) if add else np.zeros((0,2))
if len(add):
    # dedupe
    a=[];
    for m in add:
        if all(np.hypot(*(m-x))>10 for x in a): a.append(m)
    add=np.array(a)
print('interp',len(add))
json.dump({'det':Q.tolist(),'interp':add.tolist()},open('data/bolts.json','w'))
im=cv2.imread('data/warp.jpg')
for x,y in Q: cv2.circle(im,(int(x),int(y)),5,(255,0,255),2)
for x,y in add: cv2.circle(im,(int(x),int(y)),5,(0,160,0),2)
cv2.imwrite('/tmp/bolts2.png',im)
