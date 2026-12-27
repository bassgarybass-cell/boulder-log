"""Geometry-only fitting and projected 3-D intersections.

RGB is deliberately absent from plane estimation. SAM masks are proposals,
never evidence of a geometric discontinuity by themselves.
"""
from dataclasses import dataclass
import cv2
import numpy as np
from scipy import ndimage
from sklearn.cluster import KMeans
from common import unit


@dataclass
class Plane:
    normal: np.ndarray
    offset: float
    residual: float
    inlier_fraction: float

    def serial(self):
        return dict(normal=self.normal.tolist(), offset=float(self.offset),
                    residual=float(self.residual), inlier_fraction=float(self.inlier_fraction))


def angle(a, b):
    return np.degrees(np.arccos(np.clip(np.sum(a*b, axis=-1), -1, 1)))


def fit_plane(points, normals=None, seed=23, trials=160, relative_threshold=.008):
    """RANSAC 3-D plane + trimmed TLS; metres inherit the model's scale."""
    p = np.asarray(points, np.float64)
    p = p[np.isfinite(p).all(1)]
    if len(p) < 12:
        return None
    rng = np.random.default_rng(seed)
    if len(p) > 3000:
        p = p[rng.choice(len(p), 3000, replace=False)]
    threshold = max(np.median(np.abs(p[:,2]))*relative_threshold, 1e-5)
    triples = p[rng.integers(0,len(p),(trials,3))]
    ns = unit(np.cross(triples[:,1]-triples[:,0],triples[:,2]-triples[:,0]))
    ds = -(ns*triples[:,0]).sum(1)
    distance = np.abs(p @ ns.T + ds)
    score = (distance < threshold).sum(0)
    k = np.argmax(score)
    inliers = distance[:,k] < threshold
    if inliers.sum() < 10:
        return None
    for _ in range(3):
        q = p[inliers]
        c = np.median(q,axis=0)
        _, _, vh = np.linalg.svd(q-c, full_matrices=False)
        n = vh[-1]
        if np.dot(n,c)>0:
            n = -n
        d = -np.median(q@n)
        dist = np.abs(p@n+d)
        inliers = dist < threshold
        if inliers.sum()<10:
            break
    return Plane(n, float(d), float(np.median(dist)), float(inliers.mean()))


def fit_normal_plane(points, normals):
    """Robust offset with the network's direct-normal direction.

    Used when depth's smoothness biases a small face. Kept separately from
    RANSAC so disagreement can be inspected rather than hidden.
    """
    n = unit(np.median(normals,axis=0))
    d = -np.median(points@n)
    residual = np.abs(points@n+d)
    return Plane(n,float(d),float(np.median(residual)),
                 float((residual<np.median(points[:,2])*.01).mean()))


def projected_intersection(a, b, intrinsics, width, height):
    """Image line of two 3-D planes, n.X+d=0, with normalized K.

    A camera ray r intersects both planes iff (d_b*n_a-d_a*n_b).r=0.
    Hence the image line is K^-T times that vector. The homogeneous line
    is then converted from normalized image coordinates to pixels.
    """
    if np.linalg.norm(np.cross(a.normal,b.normal)) < .08:
        return None
    ray_plane = b.offset*a.normal-a.offset*b.normal
    line = np.linalg.solve(intrinsics.T,ray_plane)
    line = line / np.array([width,height,1.])
    den = np.linalg.norm(line[:2])
    return line/den if den > 1e-9 else None


def supported_segment(line, xy, tolerance=12, min_length=18):
    """Clip an infinite intersection to its observed adjacent-mask support."""
    if line is None or len(xy)<6:
        return None
    xy = np.asarray(xy,float)
    distances = xy@line[:2]+line[2]
    if np.median(np.abs(distances))>tolerance:
        return None
    good = np.abs(distances)<tolerance
    if good.mean()<.5:
        return None
    xy = xy[good]
    direction = np.array([-line[1],line[0]])
    t = xy@direction
    low,high = np.percentile(t,[3,97])
    if high-low<min_length:
        return None
    origin = -line[2]*line[:2]
    return np.stack([origin+direction*low,origin+direction*high])


def refine_offsets(regions, planes, intrinsics, width, height):
    """Jointly reconcile plane offsets with normal-region boundary rays.

    Normals remain fixed. Boundary rays constrain both incident planes to
    intersect at the same depth. A depth-derived prior fixes scale and keeps
    underconstrained components near their original point-map fit.
    """
    if len(planes)<2:
        return planes
    d=np.array([p.offset for p in planes])
    rows=[np.eye(len(d))*.1]
    rhs=[d*.1]
    inv=np.linalg.inv(intrinsics)
    for i in range(len(regions)):
        for j in range(i):
            boundary=cv2.dilate(regions[i].astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)&regions[j]
            yy,xx=np.where(boundary)
            if len(xx)<15 or np.hypot(np.ptp(xx),np.ptp(yy))<12:
                continue
            take=np.linspace(0,len(xx)-1,min(80,len(xx))).astype(int)
            rays=np.column_stack([(xx[take]+.5)/width,(yy[take]+.5)/height,np.ones(len(take))])@inv.T
            a=np.zeros((len(rays),len(d)))
            a[:,i]=-(rays@planes[j].normal)
            a[:,j]=rays@planes[i].normal
            a/=np.sqrt(len(rays))
            rows.append(a)
            rhs.append(np.zeros(len(rays)))
    fitted=np.linalg.lstsq(np.concatenate(rows),np.concatenate(rhs),rcond=None)[0]
    # An inconsistent adjacency graph must not arbitrarily shrink the scene.
    if np.max(np.abs(fitted-d))/max(np.median(np.abs(d)),1e-6)>.12:
        return planes
    return [Plane(p.normal,float(v),p.residual,p.inlier_fraction) for p,v in zip(planes,fitted)]


def components(mask, minimum):
    labels,count = ndimage.label(mask)
    sizes = np.bincount(labels.ravel())
    for j in np.where(sizes >= minimum)[0]:
        if j:
            yield labels==j


def split_normals(normals, mask, max_modes=10, target_degrees=9, min_area=80):
    """Adaptive normal clustering followed by spatial connected components.

    No fixed face count. A curved field can require many clusters, which is
    why curved model selection precedes this procedure.
    """
    inner = cv2.erode(mask.astype(np.uint8), np.ones((3,3),np.uint8)).astype(bool)
    if inner.sum()<min_area:
        inner=mask
    values=normals[inner]
    if len(values)<min_area:
        return []
    rng=np.random.default_rng(23)
    train=values[rng.choice(len(values),min(4000,len(values)),replace=False)]
    modes=None
    for k in range(1,min(max_modes,len(train)//40)+1):
        km=KMeans(k,random_state=23,n_init=3).fit(train)
        modes=unit(km.cluster_centers_)
        err=np.min(angle(train[:,None,:],modes[None,:,:]),axis=1)
        if np.percentile(err,80)<target_degrees:
            break
    assignment=np.argmax(normals @ modes.T,axis=-1)
    output=[]
    for i in range(len(modes)):
        region=(assignment==i)&mask
        region=cv2.morphologyEx(region.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8)).astype(bool)
        for c in components(region,min_area):
            # Fill only tiny holes; avoid convex hulls covering other objects.
            filled=ndimage.binary_fill_holes(c)
            if filled.sum()<c.sum()*1.12:
                c=filled
            output.append(c)
    return output


def fit_quadric(points, normals):
    """Fit z=f(x,y) in a robust local tangent frame; compare with a plane.

    Returns coefficients and analytical normals, not an assertion that the
    manufactured object is a true sphere.
    """
    p=np.asarray(points,np.float64)
    n=np.asarray(normals,np.float64)
    if len(p)<80:
        return None
    if len(p)>5000:
        ids=np.random.default_rng(23).choice(len(p),5000,replace=False)
        p,n=p[ids],n[ids]
    origin=np.median(p,axis=0)
    z=unit(np.median(n,axis=0))
    x=unit(np.cross([0,1,0],z))
    y=np.cross(z,x)
    basis=np.stack([x,y,z],axis=1)
    q=(p-origin)@basis
    scale=max(np.percentile(np.linalg.norm(q[:,:2],axis=1),90),1e-6)
    q/=scale
    xx,yy,zz=q.T
    design=np.stack([xx*xx,xx*yy,yy*yy,xx,yy,np.ones(len(q))],1)
    coeff=np.linalg.lstsq(design,zz,rcond=None)[0]
    for _ in range(4):
        res=design@coeff-zz
        weights=1/np.maximum(1,np.abs(res)/max(.025,np.median(np.abs(res))*2))
        coeff=np.linalg.lstsq(design*weights[:,None],zz*weights,rcond=None)[0]
    residual=np.median(np.abs(design@coeff-zz))*scale
    linear=np.linalg.lstsq(design[:,3:],zz,rcond=None)[0]
    plane_residual=np.median(np.abs(design[:,3:]@linear-zz))*scale
    dx=2*coeff[0]*xx+coeff[1]*yy+coeff[3]
    dy=coeff[1]*xx+2*coeff[2]*yy+coeff[4]
    fit_n=unit(np.stack([-dx,-dy,np.ones(len(dx))],1)@basis.T)
    agreement=np.median(angle(fit_n,n))
    spread=np.percentile(angle(n,z),80)
    curvature=np.linalg.eigvalsh([[2*coeff[0],coeff[1]],[coeff[1],2*coeff[2]]])
    return dict(origin=origin.tolist(),basis=basis.tolist(),scale=scale,
                coefficients=coeff.tolist(),residual=float(residual),
                plane_residual=float(plane_residual),
                improvement=float(1-residual/max(plane_residual,1e-8)),
                normal_error_deg=float(agreement),normal_spread_deg=float(spread),
                curvature=curvature.tolist(),
                accepted=bool(residual<plane_residual*.40 and agreement<9 and spread>16))


def quadric_normals(points, fit):
    q=(points-np.asarray(fit["origin"]))@np.asarray(fit["basis"])/fit["scale"]
    x,y=q[...,0],q[...,1]
    a,b,c,d,e,_=fit["coefficients"]
    return unit(np.stack([-(2*a*x+b*y+d),-(b*x+2*c*y+e),np.ones_like(x)],-1)
                @np.asarray(fit["basis"]).T)
