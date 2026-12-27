"""Geometry-first prototype: masks -> planes/quadrics -> clean projected lines."""
import argparse
import json
import time
from pathlib import Path
import cv2
import numpy as np
from scipy import ndimage
from common import (ROOT,NAMES,read_image,save_image,normal_rgb,depth_rgb,
                    contact_sheet,unit)
from geometry import (angle,fit_plane,fit_normal_plane,projected_intersection,
                      supported_segment,split_normals,fit_quadric,quadric_normals)
from geometry import refine_offsets


def contour(mask, curved=False):
    found,_=cv2.findContours(mask.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if not found:
        return None
    c=max(found,key=cv2.contourArea)
    epsilon=max(1.,cv2.arcLength(c,True)*(.003 if curved else .012))
    return cv2.approxPolyDP(c,epsilon,True)[:,0,:]


def clean(mask):
    m=cv2.morphologyEx(mask.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
    labels,count=ndimage.label(m)
    if not count:
        return m.astype(bool)
    sizes=np.bincount(labels.ravel())
    sizes[0]=0
    return ndimage.binary_fill_holes(labels==sizes.argmax())


def object_candidates(masks,points,normals):
    h,w=normals.shape[:2]
    total=h*w
    candidates=[]
    rejected=[]
    kernel=np.ones((11,11),np.uint8)
    for index,m in enumerate(masks):
        raw_area=m.sum()
        if not .0035*total<raw_area<.30*total:
            continue
        m=clean(m)
        area=m.sum()
        if not .0035*total<area<.30*total:
            continue
        touched=sum([bool(m[0].any()),bool(m[-1].any()),
                     bool(m[:,0].any()),bool(m[:,-1].any())])
        # Broad border-connected masks are scene planes (floor/ceiling/wall).
        if touched>=2 and area>.005*total:
            continue
        inside=cv2.erode(m.astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)
        ring=cv2.dilate(m.astype(np.uint8),kernel).astype(bool)&~m
        if inside.sum()<60 or ring.sum()<60:
            continue
        n=unit(np.median(normals[inside],axis=0))
        nr=unit(np.median(normals[ring],axis=0))
        deviation=float(angle(n,nr))
        spread=float(np.percentile(angle(normals[inside],n),80))
        parent=fit_normal_plane(points[ring],normals[ring])
        relief=float(np.median(points[inside]@parent.normal+parent.offset))
        relative_relief=float(relief/max(np.median(points[inside,2]),1e-6))
        # Text, paint and shadows should not pass solely because SAM found them.
        supported=(deviation>12 and relative_relief>.003 and spread>8) or relative_relief>.012 or (spread>16 and relative_relief>.003)
        c=contour(m)
        if c is None or len(c)<3:
            continue
        yy,xx=np.where(m)
        box=[int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1)]
        bw,bh=box[2]-box[0],box[3]-box[1]
        if max(bw/bh,bh/bw)>6 or area/(bw*bh)<.28:
            continue
        rec=dict(sam_index=index,area=int(area),box=box,normal_contrast_deg=deviation,
                 normal_spread_deg=spread,relative_relief=relative_relief)
        if supported:
            candidates.append((m,rec))
        else:
            rejected.append(rec)
    # Prefer complete object masks over nested face/knob proposals. Disjoint
    # neighboring objects remain separate; all decisions are image-independent.
    selected=[]
    for m,rec in sorted(candidates,key=lambda x:-x[0].sum()):
        if any((m&o).sum()/m.sum()>.72 for o,_ in selected):
            rec["reason"]="nested"
            rejected.append(rec)
            continue
        if any((m&o).sum()/min(m.sum(),o.sum())>.45 for o,_ in selected):
            rec["reason"]="overlapping"
            rejected.append(rec)
            continue
        selected.append((m,rec))
    return selected,rejected


def adjacency(mask_a,mask_b,radius=5):
    kernel=np.ones((radius*2+1,radius*2+1),np.uint8)
    a=cv2.dilate(mask_a.astype(np.uint8),kernel).astype(bool)
    b=cv2.dilate(mask_b.astype(np.uint8),kernel).astype(bool)
    yy,xx=np.where(a&b)
    return np.column_stack([xx,yy])


def build_lines(regions,planes,k,width,height,tolerance=12,min_length=18,adjacency_radius=3):
    lines=[]
    for i in range(len(regions)):
        if planes[i] is None:
            continue
        for j in range(i):
            if planes[j] is None or angle(planes[i].normal,planes[j].normal)<12:
                continue
            xy=adjacency(regions[i],regions[j],radius=adjacency_radius)
            if len(xy)<15:
                continue
            line=projected_intersection(planes[i],planes[j],k,width,height)
            segment=supported_segment(line,xy,tolerance,min_length)
            if segment is not None:
                lines.append(dict(a=i,b=j,xy=segment.tolist(),
                                  source="projected_3d_plane_intersection"))
    return lines


def render_line(im,xy,color,width=2):
    q=np.round(xy).astype(np.int32)
    cv2.line(im,tuple(q[0]),tuple(q[1]),color,width,cv2.LINE_AA)


def material_color(rgb,mask):
    color=np.median(rgb[mask],axis=0)
    hsv=cv2.cvtColor(np.uint8([[color]]),cv2.COLOR_RGB2HSV)[0,0].astype(float)
    if hsv[1]<40:
        return np.array([151,157,168.])
    hsv[2]=220
    hsv[1]=min(235,max(95,hsv[1]))
    return cv2.cvtColor(np.uint8([[hsv]]),cv2.COLOR_HSV2RGB)[0,0].astype(float)


def process(name,model,output,without_sam=False,proposals="sam2",work_size=1024):
    start=time.perf_counter()
    rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
    data=np.load(ROOT/"results/raw"/model/f"{name}.npz")
    source_shape=rgb.shape[:2]
    scale=min(1,work_size/max(source_shape))
    if scale<1:
        w,h=round(rgb.shape[1]*scale),round(rgb.shape[0]*scale)
        rgb=cv2.resize(rgb,(w,h),interpolation=cv2.INTER_AREA)
        data={key:cv2.resize(data[key].astype(np.float32),(w,h),
                           interpolation=cv2.INTER_NEAREST if key=="mask" else cv2.INTER_LINEAR)
              if data[key].shape[:2]==source_shape else data[key] for key in data.files}
    points=np.nan_to_num(data["points"],nan=0,posinf=0)
    normals=unit(np.nan_to_num(data["normal"]))
    if np.median(normals[...,2])>0:
        normals=-normals
    normals=unit(cv2.GaussianBlur(normals,(3,3),.7))
    valid=data["mask"].astype(bool)&np.isfinite(data["points"]).all(-1)&(points[...,2]>0)
    h,w=valid.shape
    k=data["intrinsics"]
    masks=np.load(ROOT/"results/raw"/proposals/f"{name}.npz")["masks"] if not without_sam else np.zeros((0,h,w),bool)
    if scale<1:
        masks=np.array([cv2.resize(m.astype(np.uint8),(w,h),interpolation=cv2.INTER_NEAREST).astype(bool) for m in masks])
    exclusion_path=ROOT/"results/inputs"/f"{name}-exclude.png"
    excluded=np.zeros((h,w),bool)
    if exclusion_path.exists():
        excluded=read_image(exclusion_path)[...,0]>0
        excluded=cv2.resize(excluded.astype(np.uint8),(w,h),interpolation=cv2.INTER_NEAREST).astype(bool)
        valid&=~excluded
        if len(masks):
            masks=masks&~excluded
    objects,rejected=object_candidates(masks,points,normals)
    object_union=np.zeros((h,w),bool)
    for m,_ in objects:
        object_union|=m
    background=valid&~object_union
    # Broad geometry is estimated independently of appearance and object masks.
    wall_regions=split_normals(normals,background,max_modes=16,target_degrees=8,
                               min_area=max(200,int(h*w*.012)))
    wall_planes=[]
    for region in wall_regions:
        plane=fit_plane(points[region])
        if plane and (plane.inlier_fraction<.6 or np.median(angle(normals[region],plane.normal))>22):
            plane=None
        wall_planes.append(plane)
    lines=build_lines(wall_regions,wall_planes,k,w,h,tolerance=max(10,max(w,h)*.018),
                      min_length=max(35,max(w,h)*.05))
    charcoal=np.full_like(rgb,[22,24,27])
    overlay=(rgb.astype(float)*.82).astype(np.uint8)
    faces=charcoal.copy()
    labelvis=np.zeros_like(rgb)
    rng=np.random.default_rng(23)
    for i,(region,plane) in enumerate(zip(wall_regions,wall_planes)):
        labelvis[region]=rng.integers(55,225,3)
        if plane:
            tone=int(29+14*max(0,-plane.normal[2]))
            faces[region]=[tone,tone+2,tone+5]
    for line in lines:
        render_line(charcoal,line["xy"],(158,165,176),2)
        render_line(overlay,line["xy"],(83,225,246),2)
        render_line(faces,line["xy"],(140,148,160),2)
    light=unit(np.array([-.45,-.6,-1.]))
    serial_objects=[]
    for objid,(mask,rec) in enumerate(objects):
        inner=cv2.erode(mask.astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)&valid
        quad=fit_quadric(points[inner],normals[inner])
        curved=quad is not None and quad["accepted"]
        outline=contour(mask,curved)
        if outline is None:
            continue
        # Retain the observed silhouette. Planes do not extend past their mask.
        base=material_color(rgb,inner)
        objlines=[]
        objplanes=[]
        if curved:
            fitted=quadric_normals(points,quad)
            luminance=np.clip((fitted@light)*.55+.45,.24,1)
            levels=np.digitize(luminance,[.42,.64,.82])
            shade=np.array([.4,.58,.77,.97])[levels]
            faces[mask]=(base[None,:]*shade[mask,None]).astype(np.uint8)
            face_count=0
        else:
            regions=split_normals(normals,mask&valid,max_modes=9,target_degrees=7,
                                  min_area=max(45,int(mask.sum()*.035)))
            labels=np.full((h,w),-1,np.int16)
            for i,region in enumerate(regions):
                labels[region]=i
                direct=fit_normal_plane(points[region],normals[region])
                ransac=fit_plane(points[region])
                # Direct-normal planes keep small facets; record both fits.
                plane=ransac if ransac and angle(ransac.normal,direct.normal)<18 else direct
                objplanes.append(plane)
                rec.setdefault("plane_diagnostics",[]).append(dict(
                    direct=direct.serial(),ransac=ransac.serial() if ransac else None))
            if regions:
                missing=(labels<0)&mask
                if missing.any():
                    ids=ndimage.distance_transform_edt(labels<0,return_distances=False,return_indices=True)
                    labels[missing]=labels[tuple(ids[:,missing])]
                regions=[(labels==i)&mask for i in range(len(regions))]
                original_offsets=[p.offset for p in objplanes]
                objplanes=refine_offsets(regions,objplanes,k,w,h)
                rec["offset_refinement"]={"before":original_offsets,"after":[p.offset for p in objplanes]}
                objlines=build_lines(regions,objplanes,k,w,h,
                                     tolerance=max(5,np.sqrt(mask.sum())*.12),
                                     min_length=max(8,np.sqrt(mask.sum())*.12),
                                     adjacency_radius=1)
                for i,plane in enumerate(objplanes):
                    shade=np.clip(float(plane.normal@light)*.55+.45,.25,1.)
                    faces[regions[i]]=(base*shade).astype(np.uint8)
                    labelvis[regions[i]]=rng.integers(50,255,3)
            else:
                faces[mask]=(base*.65).astype(np.uint8)
            face_count=len(regions)
        cv2.polylines(charcoal,[outline],True,(211,218,226),2,cv2.LINE_AA)
        cv2.polylines(overlay,[outline],True,(255,192,83),2,cv2.LINE_AA)
        cv2.polylines(faces,[outline],True,(197,204,215),1,cv2.LINE_AA)
        for line in objlines:
            render_line(charcoal,line["xy"],(211,218,226),1)
            render_line(overlay,line["xy"],(255,192,83),1)
            render_line(faces,line["xy"],(210,217,225),1)
        rec.update(id=objid,kind="curved_quadric" if curved else "piecewise_planar",
                   face_count=face_count,outline=outline.tolist(),
                   planes=[p.serial() for p in objplanes],lines=objlines,quadric=quad)
        serial_objects.append(rec)
    if excluded.any():
        nearest=ndimage.distance_transform_edt(excluded,return_distances=False,return_indices=True)
        faces[excluded]=faces[tuple(nearest[:,excluded])]
    output.mkdir(parents=True,exist_ok=True)
    for suffix,im in [("structure",overlay),("structure-charcoal",charcoal),("faces",faces),("segments",labelvis)]:
        if scale<1:
            im=cv2.resize(im,(source_shape[1],source_shape[0]),
                          interpolation=cv2.INTER_NEAREST if suffix in ("faces","segments") else cv2.INTER_LINEAR)
        save_image(output/f"{name}-{suffix}.png",im)
    record=dict(name=name,model=model,width=w,height=h,seconds=time.perf_counter()-start,
                objects=serial_objects,rejected_candidates=rejected,wall_lines=lines,
                wall_planes=[p.serial() if p else None for p in wall_planes],
                wall_regions=len(wall_regions),without_sam=without_sam,proposals=proposals,
                work_size=work_size,source_size=[source_shape[1],source_shape[0]],
                coordinate_note="JSON lines are in work-image pixels; PNGs use source_size")
    (output/f"{name}-geometry.json").write_text(json.dumps(record,indent=2,default=lambda x:x.item()))
    normal_label=("Normals from relative-depth proxy" if model.startswith("da2")
                  else "Normals from predicted depth" if model.startswith("da3")
                  else "Predicted direct normals")
    contact_sheet([
        ("Input (outer UI cropped)",rgb),(normal_label,normal_rgb(normals)),
        ("Predicted depth",depth_rgb(data["depth"])),("Geometry regions (diagnostic)",labelvis),
        ("Structure over photo",overlay),("Structure on charcoal",charcoal),
        ("Flat faces / curved bands",faces),
        ("Region proposals",ROOT/"results/predictions"/proposals/f"{name}-masks.png") if not without_sam else ("No proposals",rgb),
    ],output/f"{name}-contact-sheet.png",columns=4,cell=(440,480),
    title=f"{name} | {model}{' REFERENCE ONLY' if model=='moge-large' else ''} | {len(objects)} object proposals | {len(lines)} wall intersections")
    print(name,len(objects),"objects",len(lines),"wall lines",f"{record['seconds']:.1f}s",flush=True)
    return record


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--model",default="moge-large")
    p.add_argument("--names",nargs="+",default=NAMES)
    p.add_argument("--output",type=Path,default=ROOT/"results/final")
    p.add_argument("--without-sam",action="store_true")
    p.add_argument("--proposals",default="sam2")
    p.add_argument("--work-size",type=int,default=1024)
    a=p.parse_args()
    for name in a.names:
        process(name,a.model,a.output,a.without_sam,a.proposals,a.work_size)


if __name__=="__main__":
    main()
