"""Numerical invariants, independent of photo-specific face expectations."""
import unittest
import numpy as np
from geometry import Plane, fit_plane, projected_intersection, supported_segment, fit_quadric, refine_offsets
from common import unit


class GeometryTests(unittest.TestCase):
    def test_ransac_rejects_outliers(self):
        rng=np.random.default_rng(4)
        xy=rng.uniform(-1,1,(800,2))
        p=np.column_stack([xy,3+.2*xy[:,0]-.1*xy[:,1]+rng.normal(0,.002,800)])
        p[:100]=rng.uniform(-3,3,(100,3))
        plane=fit_plane(p)
        truth=unit(np.array([.2,-.1,-1.]))
        self.assertGreater(plane.normal@truth,.999)
        self.assertLess(plane.residual,.003)
        self.assertGreater(plane.inlier_fraction,.85)

    def test_projected_intersection(self):
        # z=4 intersects x=1 at normalized pixel u=.7 for fx=.8,cx=.5.
        a=Plane(np.array([0.,0.,-1.]),4,0,1)
        b=Plane(np.array([-1.,0.,0.]),1,0,1)
        k=np.array([[.8,0,.5],[0,.8,.5],[0,0,1]])
        line=projected_intersection(a,b,k,1000,800)
        self.assertAlmostEqual(abs(line@np.array([700,300,1])),0,places=7)
        xy=np.array([[700,y] for y in range(100,600)])
        segment=supported_segment(line,xy,tolerance=2)
        self.assertTrue(np.allclose(segment[:,0],700))
        self.assertIsNone(supported_segment(line,xy+[100,0],tolerance=2))

    def test_quadric_distinguishes_curved_from_flat(self):
        yy,xx=np.mgrid[-.7:.7:30j,-.7:.7:30j]
        zz=3-.4*(xx**2+yy**2)
        p=np.stack([xx,yy,zz],-1).reshape(-1,3)
        n=unit(np.stack([-.8*xx,-.8*yy,-np.ones_like(xx)],-1)).reshape(-1,3)
        fit=fit_quadric(p,n)
        self.assertTrue(fit["accepted"])
        self.assertLess(fit["normal_error_deg"],1)
        p[:,2]=3
        n[:]=[0,0,-1]
        self.assertFalse(fit_quadric(p,n)["accepted"])

    def test_boundary_rays_reconcile_depth_bias(self):
        a=Plane(np.array([0.,0.,-1.]),4.04,0,1)
        b=Plane(np.array([-1.,0.,0.]),1.03,0,1)
        k=np.array([[.8,0,.5],[0,.8,.5],[0,0,1.]])
        yy,xx=np.mgrid[:800,:1000]
        masks=[xx<700,xx>=700]
        before=projected_intersection(a,b,k,1000,800)
        fitted=refine_offsets(masks,[a,b],k,1000,800)
        after=projected_intersection(*fitted,k,1000,800)
        probe=np.array([700,300,1])
        self.assertLess(abs(after@probe),abs(before@probe))
        self.assertLess(abs(after@probe),1)


if __name__=="__main__":
    unittest.main()
