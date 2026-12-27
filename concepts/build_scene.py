import cv2,numpy as np,json
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
im=cv2.imread('data/warp.jpg');H,W=im.shape[:2]
def smooth(pts,sig=2.5,eps=0.7):
    p=np.array(pts,float)
    if len(p)>8:
        p=np.stack([gaussian_filter1d(p[:,0],sig,mode='wrap'),gaussian_filter1d(p[:,1],sig,mode='wrap')],1)
    a=cv2.approxPolyDP(p.astype(np.float32).reshape(-1,1,2),eps,True)[:,0,:]
    return a.round(2).tolist()
def mask_of(polys,dil=0):
    m=np.zeros((H,W),np.uint8)
    for p in polys: cv2.fillPoly(m,[np.array(p,np.int32)],1)
    if dil: m=cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*dil+1,2*dil+1)))
    return m
# ---------- geometry (manually traced from the rectified photo, full-res px) ----------
def kinkx(y): return 1163-0.248*(y-107)
def leftx(y): return 99+(163-99)*y/1455
def floory(x): return 1460+(1418-1460)*(x-163)/(833-163)
seams=[
  {'k':'seam','pts':[[leftx(0),0],[leftx(1458),1458]]},
  {'k':'seam','pts':[[0,204],[leftx(204),204]]},
  {'k':'seam','pts':[[leftx(433),433],[kinkx(430),430]]},
  {'k':'seam','pts':[[leftx(850),850],[kinkx(826),826]]},
  {'k':'seam','pts':[[937,0],[915,840]]},
  {'k':'arete','pts':[[kinkx(0),0],[kinkx(1418),1418]]},
  {'k':'floor','pts':[[0,floory(0)],[kinkx(1418),1418],[W,1492]]},
]
greyvols=[
  [[142,837],[338,788],[422,932],[306,1062],[133,978]],
  [[1050,1042],[1120,1115],[1100,1325],[980,1330],[952,1145]],
  [[918,1298],[978,1345],[928,1422],[876,1352]],
]
# ---------- route ----------
R=json.load(open('data/route_raw.json'))
lab=cv2.cvtColor(cv2.bilateralFilter(im,9,40,9),cv2.COLOR_BGR2LAB).astype(np.float32)
route=[]
for o in R:
    if o['volume']:
        outer=cv2.approxPolyDP(np.array(o['pts'],np.float32).reshape(-1,1,2),0.012*cv2.arcLength(np.array(o['pts'],np.float32).reshape(-1,1,2),True),True)[:,0,:]
        m=mask_of([o['pts']]); me=cv2.erode(m,np.ones((5,5),np.uint8))
        X=lab[me>0][:,:1].copy()
        _,L,C=cv2.kmeans(X,3,None,(3,50,0.5),5,cv2.KMEANS_PP_CENTERS)
        order=np.argsort(-C.ravel()) # light->dark
        lm=np.zeros((H,W),np.uint8); lm[me>0]=L.ravel()+1
        facets=[]
        for tone,ci in enumerate(order):
            if tone==0: continue  # base = light tone fill
            fm=(lm==ci+1).astype(np.uint8)
            fm=cv2.morphologyEx(fm,cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
            fm=cv2.morphologyEx(fm,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
            fm&=m
            cs,_=cv2.findContours(fm,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
            for c in cs:
                if cv2.contourArea(c)<500: continue
                a=cv2.approxPolyDP(c.astype(np.float32),2.2,True)[:,0,:]
                facets.append({'tone':tone,'pts':a.round(1).tolist()})
        route.append({'kind':'volume','c':o['c'],'pts':outer.round(1).tolist(),'raw':smooth(o['pts'],2,1.0),'facets':facets})
    else:
        route.append({'kind':'hold','c':o['c'],'pts':smooth(o['pts'],2.2,0.6),'area':o['area']})
# screw-on holds on the yellow volumes (Hough circles on the photo)
screws=[[706,1142,18],[463,1126,18],[781,1173,15],[449,1016,15],[795,1035,13]]
# roles
holds=[r for r in route if r['kind']=='hold']
top=min(holds,key=lambda r:r['c'][1]); top['role']='top'
for r in route:
    if r['kind']=='volume': r['role']='start'
    r.setdefault('role','route')
# ---------- context holds ----------
rm=mask_of([r['pts'] for r in route],10)
ctx=[]
for o in json.load(open('data/context_raw.json')):
    pm=mask_of([o['pts']])
    if (pm&rm).sum()>0.2*pm.sum(): continue
    ctx.append({'pts':smooth(o['pts'],2.5,0.8),'hue':o['hue'],'sat':o['sat']})
# ---------- bolts ----------
B=json.load(open('data/bolts.json')); P=np.array(B['det']+B['interp'])
occ=mask_of([r['pts'] for r in route]+[c['pts'] for c in ctx],9)
for g in greyvols: cv2.polylines(occ,[np.array(g,np.int32)],True,1,14)
def inmain(x,y): return y>10 and y<floory(x)-12 and x>leftx(y)+10 and x<kinkx(y)-10
def free(x,y): xi,yi=int(round(x)),int(round(y)); return 0<=xi<W and 0<=yi<H and not occ[yi,xi]
keep=[p for p in P if free(*p) and (p[1]<floory(p[0])-12)]
Q=[list(p)+[0] for p in keep]
OFF=np.array([[38,35],[-38,35],[38,-35],[-38,-35]],float)
for it in range(30):
    A=np.array([q[:2] for q in Q]); t=cKDTree(A); new=[]
    for p in A:
        for o in OFF:
            c=p+o
            if not inmain(*c) or t.query(c)[0]<18: continue
            sup=[A[j]-o2 for o2 in OFF for d,j in [t.query(c+o2)] if d<7]
            if len(sup)>=2:
                c=np.mean(sup,0)
                if all(np.hypot(*(c-n))>18 for n in new): new.append(c)
    if not new: break
    Q+= [list(c)+[1] for c in new]
print('bolts det',len(keep),'filled',sum(q[2] for q in Q))
# bolts in occupied areas (behind holds) are dropped; filled nodes on grey volumes kept out
Q=[q for q in Q if free(q[0],q[1]) or q[2]==0]
scene={'W':W,'H':H,'route':route,'screws':screws,'context':ctx,'greyvols':greyvols,'seams':seams,'bolts':[[round(q[0],1),round(q[1],1),q[2]] for q in Q]}
json.dump(scene,open('data/scene.json','w'))
print('route',[(r['kind'],r['role'],[round(v) for v in r['c']]) for r in route]); print('ctx',len(ctx))
