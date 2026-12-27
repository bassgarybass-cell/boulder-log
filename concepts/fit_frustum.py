import cv2,numpy as np,json
im=cv2.imread('data/warp.jpg');H,W=im.shape[:2]
L=cv2.cvtColor(cv2.GaussianBlur(im,(5,5),0),cv2.COLOR_BGR2LAB)[...,0].astype(np.float32)
S=json.load(open('data/scene.json'))
screws=S['screws']
def regions(outer,cin,k):
    c=np.array(cin); inner=c+(outer-c)*k
    regs=[inner]
    n=len(outer)
    for i in range(n):
        regs.append(np.array([outer[i],outer[(i+1)%n],inner[(i+1)%n],inner[i]]))
    return regs
for v in [r for r in S['route'] if r['kind']=='volume']:
    outer=np.array(v['pts'],float)
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[outer.astype(np.int32)],1)
    for x,y,r in screws: cv2.circle(m,(int(x),int(y)),int(r*1.6),0,-1)
    m=cv2.erode(m,np.ones((7,7),np.uint8))
    ys,xs=np.nonzero(m); vals=L[ys,xs]
    # sample for speed
    sel=np.random.default_rng(0).choice(len(xs),min(6000,len(xs)),replace=False); xs,ys,vals=xs[sel],ys[sel],vals[sel]
    P=np.stack([xs,ys],1).astype(np.float32)
    c0=outer.mean(0); best=None
    for dx in range(-60,61,6):
      for dy in range(-60,61,6):
        for k in np.arange(0.40,0.80,0.03):
            regs=regions(outer,c0+[dx,dy],k)
            lab=np.full(len(P),-1)
            for ri,rg in enumerate(regs):
                inside=np.array([cv2.pointPolygonTest(rg.astype(np.float32),(float(p[0]),float(p[1])),False)>=0 for p in P[::4]])
                lab[::4][inside & (lab[::4]<0)]=ri
            l=lab[::4]; vv=vals[::4]; ok=l>=0
            cost=sum(((vv[l==ri]-vv[l==ri].mean())**2).sum() for ri in range(len(regs)) if (l==ri).sum()>0)/ok.sum()
            if best is None or cost<best[0]: best=(cost,dx,dy,k)
    print(best)
    cost,dx,dy,k=best
    regs=regions(outer,c0+[dx,dy],k)
    tones=[]
    for rg in regs:
        mm=np.zeros((H,W),np.uint8); cv2.fillPoly(mm,[rg.astype(np.int32)],1); mm&=m
        tones.append(float(L[mm>0].mean()) if mm.sum() else 0)
    v['frustum']={'inner':regs[0].round(1).tolist(),'sides':[r.round(1).tolist() for r in regs[1:]],'L':[round(t,1) for t in tones]}
    print(v['frustum']['L'])
json.dump(S,open('data/scene.json','w'))
