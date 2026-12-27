`estimateForegroundML` in `matte.ts` is a serial TypeScript adaptation of
[PyMatting estimate_foreground_ml](https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py).
Copyright (c) 2020 PyMatting. MIT; the full notice is in PYMATTING-LICENSE.txt.
Nearest-neighbour pyramid, default regularization/iteration counts, and the coupled
foreground/background update follow that implementation. No Python dependency is shipped.

`guidedAlpha` independently implements the RGB local-linear equations from
[He, Sun, Tang, Guided Image Filtering](https://people.csail.mit.edu/kaiming/eccv10/index.html).
It is not copied from the authors' MATLAB code or linked to OpenCV.

SlimSAM q8 and the existing optional DA2 Small weights: Apache-2.0. Existing DeepLSD
code/weights: MIT. See cutout/REPORT.md for pinned model sizes and source links.

The ONNX box-export correction restores two original SlimSAM learned embeddings
from `nielsr/slimsam-77-uniform`, revision
`72a5ae6ca4d1da579a001f6f008b6fb949282c10`. Original model authors retain their
copyright; Apache-2.0 is reproduced in SLIMSAM-LICENSE.txt. The export correction
is documented as a modification in `cutout/sam-box-export.json` and REPORT.md.
