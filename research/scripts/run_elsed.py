import sys,time
from common import OUT,ALL_NAMES,image,save_array,save_image,record
sys.path.insert(0,str(OUT/".cache/elsed-build"))
import pyelsed
import cv2,numpy as np
from run_classical import draw_lines
cv2.setNumThreads(6)
for name in ALL_NAMES:
    rgb=np.asarray(image(name));gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    start=time.perf_counter()
    segments,scores=pyelsed.detect(gray)
    elapsed=time.perf_counter()-start
    lines=np.asarray(segments).reshape(-1,2,2)
    save_array("elsed",name,lines=lines,scores=scores)
    save_image("elsed",name,draw_lines(rgb,lines))
    record(dict(event="inference",method="elsed",image=name,device="cpu",seconds=elapsed,count=len(lines)))
