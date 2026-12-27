import cv2,numpy as np,json
im=cv2.imread('data/warp.jpg');H,W=im.shape[:2]
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV);h,s,v=[hsv[...,i].astype(int) for i in range(3)]
yel=((h>=12)&(h<=34)&(s>=120)&(v>=90))
m=((s>=85)&(v>=35)&~yel).astype(np.uint8)
# grey/dark holds: dark and low-sat in right strip
dark=((v<110)&(s<60)).astype(np.uint8); dark[:, :1080]=0
m=m|dark
m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
n,lab,st,cen=cv2.connectedComponentsWithStats(m)
out=[]
vis=im.copy()
for i in range(1,n):
    x,y,w,hh,a=st[i]
    if a<150: continue
    if y>1380: continue  # floor/mat
    comp=(lab==i).astype(np.uint8)
    cs,_=cv2.findContours(comp,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); c=max(cs,key=cv2.contourArea)
    hue=int(np.median(h[lab==i])); sat=int(np.median(s[lab==i]))
    out.append({'pts':c[:,0,:].tolist(),'area':int(a),'bbox':[int(x),int(y),int(w),int(hh)],'hue':hue,'sat':sat})
    cv2.polylines(vis,[c],True,(255,0,255),2); cv2.putText(vis,f'{len(out)-1}',(int(cen[i][0]),int(cen[i][1])),0,0.6,(0,0,255),2)
json.dump(out,open('data/context_raw.json','w'))
cv2.imwrite('/tmp/ctx.png',vis)
for k,o in enumerate(out): print(k,o['area'],o['bbox'],o['hue'],o['sat'])
