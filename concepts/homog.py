import cv2, numpy as np, json
o = cv2.imread('data/orig.png'); w = cv2.imread('data/warp.jpg')
g1 = cv2.cvtColor(w, cv2.COLOR_BGR2GRAY); g2 = cv2.cvtColor(o, cv2.COLOR_BGR2GRAY)
sift = cv2.SIFT_create(8000)
k1, d1 = sift.detectAndCompute(g1, None); k2, d2 = sift.detectAndCompute(g2, None)
m = cv2.BFMatcher().knnMatch(d1, d2, k=2)
good = [a for a, b in m if a.distance < 0.72 * b.distance]
p1 = np.float32([k1[a.queryIdx].pt for a in good]); p2 = np.float32([k2[a.trainIdx].pt for a in good])
Hm, inl = cv2.findHomography(p1, p2, cv2.RANSAC, 3.0)
print(len(good), inl.sum()); print(Hm)
err = np.hypot(*(cv2.perspectiveTransform(p1[inl.ravel() > 0][None], Hm)[0] - p2[inl.ravel() > 0]).T)
print('reproj median/95', np.median(err), np.percentile(err, 95))
json.dump({'warp_to_orig': Hm.tolist()}, open('data/homog.json', 'w'))
