# Volume facet geometry: outer hexagon = simplified real mask; inner face hexagon traced by hand from the rectified photo.
import cv2,numpy as np,json
im=cv2.imread('data/warp.jpg');H,W=im.shape[:2]
L=cv2.cvtColor(cv2.GaussianBlur(im,(5,5),0),cv2.COLOR_BGR2LAB)[...,0].astype(np.float32)
S=json.load(open('data/scene.json'))
V={'left':([[421,938],[301,1063],[344,1230],[539,1261],[639,1086],[574,957]],
           [[387,1037],[355,1095],[382,1175],[510,1175],[557,1100],[520,1027]]),
   'right':([[820,1021],[700,1032],[617,1162],[681,1314],[871,1286],[912,1119]],
            [[835,1082],[710,1090],[665,1160],[712,1230],[825,1227],[862,1132]])}
vols=sorted([r for r in S['route'] if r['kind']=='volume'],key=lambda r:r['c'][0])
for v,key in zip(vols,['left','right']):
    o,i=[np.array(a,float) for a in V[key]]
    regs=[i]+[np.array([o[k],o[(k+1)%6],i[(k+1)%6],i[k]]) for k in range(6)]
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.array(v['raw'],np.int32)],1)
    for x,y,r in S['screws']: cv2.circle(m,(int(x),int(y)),int(r*1.5),0,-1)
    tones=[]
    for rg in regs:
        mm=np.zeros((H,W),np.uint8); cv2.fillPoly(mm,[rg.astype(np.int32)],1); mm=cv2.erode(mm,np.ones((7,7),np.uint8))&m
        tones.append(round(float(np.median(L[mm>0])),1))
    v['pts']=o.tolist(); v['frustum']={'inner':i.tolist(),'sides':[r.tolist() for r in regs[1:]],'L':tones}
    print(key,tones)
json.dump(S,open('data/scene.json','w'))
