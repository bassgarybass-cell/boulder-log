import json
import unittest
import numpy as np
import cv2
from shapely.geometry import Polygon
from common import ROOT, read_rgb, screenshot_crop
from geometry import segment_match, snap_network, face_graph, estimate_vps


class GeometryTests(unittest.TestCase):
    def test_line_agreement_respects_parallel_displacement(self):
        a = np.array([[10., 20.], [100., 20.]])
        self.assertTrue(segment_match(a, np.array([[90., 21.], [20., 21.]])))
        self.assertFalse(segment_match(a, a + [0, 8]))
        self.assertFalse(segment_match(a, a + [120, 0]))

    def test_closed_fan_and_abstention_without_evidence(self):
        ring = np.array([[20, 20], [80, 15], [110, 65], [70, 110], [15, 85]], float)
        center = np.array([60., 65.])
        polygon = Polygon(ring)
        mask = np.zeros((128, 128), np.uint8)
        cv2.fillPoly(mask, [ring.astype(np.int32)], 1)
        obj = {"polygon": polygon, "mask": mask.astype(bool),
               "bbox": [15, 15, 95, 95], "curved": False}
        evidence = [{"line": np.array([p, center]), "length": np.linalg.norm(p-center)} for p in ring]
        faces, _, _ = face_graph(obj, evidence, {}, np.zeros((128, 128, 3), np.uint8), mask * 0)
        self.assertEqual(len(faces), 5)
        self.assertAlmostEqual(sum(f.area for f in faces), polygon.area, delta=polygon.area * .02)
        unsplit, _, _ = face_graph(obj, [], {}, np.zeros((128, 128, 3), np.uint8), mask * 0)
        self.assertEqual(len(unsplit), 1)

    def test_parallel_lines_have_vp_at_infinity(self):
        lines = [[[0, y], [300, y]] for y in [20, 60, 100, 140]]
        vps = estimate_vps(lines, (200, 400))
        self.assertTrue(vps)
        self.assertLess(abs(vps[0]["homogeneous_xyw"][2]), 1e-8)
        self.assertEqual(len(vps[0]["inliers"]), 4)

    def test_screenshot_crop_keeps_photo_and_removes_chrome(self):
        for i in range(1, 5):
            image = read_rgb(ROOT / f"tests/fixtures/wc-render-{i}.png")
            self.assertEqual(screenshot_crop(image), (0, 354, 1206, 1560))


if __name__ == "__main__":
    unittest.main()
