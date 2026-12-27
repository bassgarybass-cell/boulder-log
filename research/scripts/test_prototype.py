import unittest
import numpy as np
from prototype import gate_lines,object_faces,robust_plane,unit
from review_graph import partition

class GeometryChecks(unittest.TestCase):
    def test_user_graph_supports_arbitrary_topology_and_preserves_area(self):
        cells=partition([[0,0],[100,0],[100,80],[0,80]],[[[40,0],[40,80]]])
        self.assertEqual(len(cells),2)
        self.assertAlmostEqual(sum(p.area for p in cells),8000)

    def test_photometric_edge_without_normal_change_is_rejected(self):
        n=np.zeros((96,96,3),np.float32);n[:,:,2]=-1
        lines=np.array([[[48,5],[48,90]]],np.float32)
        self.assertEqual(gate_lines(n,lines,np.ones((96,96),bool)),[])
        n[:,48:]=unit(np.array([.5,0,-1]))
        self.assertEqual(len(gate_lines(n,lines,np.ones((96,96),bool))),1)

    def test_smooth_dome_is_not_partitioned_into_planes(self):
        y,x=np.mgrid[:120,:120];x=(x-60)/55;y=(y-60)/55
        mask=x*x+y*y<.85
        z=-np.sqrt(np.maximum(.01,1-x*x-y*y))
        n=unit(np.stack([x,y,z],axis=-1)).astype("float32")
        labels,result=object_faces(n,mask)
        self.assertEqual(result["kind"],"curved")
        self.assertFalse(labels.any())

    def test_ransac_resists_depth_outliers(self):
        y,x=np.mgrid[:80,:80]
        rng=np.random.default_rng(42)
        points=np.stack([x/80,y/80,2+rng.normal(0,.001,x.shape)],axis=-1)
        points[rng.random(x.shape)<.2,2]+=.3
        result=robust_plane(points,np.ones(x.shape,bool))
        self.assertGreater(result["inlier_fraction"],.72)
        self.assertLess(result["median_relative_residual"],.002)

if __name__=="__main__":unittest.main()
