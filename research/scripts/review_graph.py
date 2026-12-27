"""Render an explicitly user-edited planar graph. No geometry inference.

This is the small, deterministic fallback for an uncertain automatic proposal.
The shipped example transcribes the user's red five-face annotation. It is
assisted evidence, never an automatic prediction or an accuracy measurement.
"""
import argparse,json,time
from pathlib import Path
from common import OUT,image,record
import cv2,numpy as np
from PIL import Image
from shapely.geometry import LineString,Polygon
from shapely.ops import unary_union,polygonize

def partition(outline,creases):
    boundary=LineString([*outline,outline[0]])
    domain=Polygon(outline)
    network=unary_union([boundary,*[LineString(c) for c in creases]])
    return [p for p in polygonize(network) if domain.covers(p.representative_point()) and p.area>1]

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--edits",type=Path,default=OUT/"reviewed-grey.json")
    args=ap.parse_args()
    data=json.loads(args.edits.read_text())
    for entry in data["images"]:
        start=time.perf_counter()
        name=entry["image"];rgb=np.asarray(image(name)).copy()
        overlay=rgb.copy();flat=(rgb*.12+215*.88).astype("uint8")
        faces_meta=[]
        for obj in entry["objects"]:
            polygons=partition(obj["outline"],obj["creases"])
            for polygon in polygons:
                pts=np.round(np.array(polygon.exterior.coords)).astype("int32")
                mask=np.zeros(rgb.shape[:2],np.uint8);cv2.fillPoly(mask,[pts],1)
                # A robust observed face colour is enough for a route card.
                color=np.median(rgb[mask.astype(bool)],axis=0)
                cv2.fillPoly(flat,[pts],tuple(float(v) for v in color))
                cv2.polylines(flat,[pts],True,(35,40,50),2,cv2.LINE_AA)
                faces_meta.append({"polygon":pts.tolist(),"source":"explicit user correction"})
            cv2.polylines(overlay,[np.array(obj["outline"],np.int32)],True,(240,215,70),2,cv2.LINE_AA)
            for line in obj["creases"]:
                cv2.polylines(overlay,[np.array(line,np.int32)],False,(0,235,220),2,cv2.LINE_AA)
        for edge in entry.get("wall_lines",[]):
            pts=np.array(edge,np.int32)
            cv2.polylines(overlay,[pts],False,(0,235,220),2,cv2.LINE_AA)
            cv2.polylines(flat,[pts],False,(35,40,50),2,cv2.LINE_AA)
        result={"image":name,"assisted":True,"source":data["source"],"face_count":len(faces_meta),"faces":faces_meta,
                "warning":"Annotation-assisted rendering, not inferred geometry or an accuracy score."}
        (OUT/"proto"/(name+"-assisted.json")).write_text(json.dumps(result,indent=2))
        Image.fromarray(overlay).save(OUT/"proto"/(name+"-assisted-structure.png"))
        Image.fromarray(flat).save(OUT/"proto"/(name+"-assisted-faces.png"))
        record(dict(event="assisted-render",method="planar-graph",image=name,seconds=time.perf_counter()-start,face_count=len(faces_meta)))

if __name__=="__main__":main()
