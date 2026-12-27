/** TypeScript adaptation of PyMatting's multilevel foreground/background solver.
 * Copyright (c) 2020 PyMatting, MIT; notice: cutout/PyMatting-LICENSE.txt.
 * https://github.com/pymatting/pymatting/blob/master/pymatting/foreground/estimate_foreground_ml.py
 * Serial Gauss-Seidel, nearest-neighbour pyramid, reference default parameters.
 */
export function estimateForeground(rgba: Uint8ClampedArray, alpha: Float32Array, width: number, height: number) {
  let fw = 1, fh = 1, foreground = new Float32Array(3), background = new Float32Array(3)
  let nf = 1e-5, nb = 1e-5
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] > .9) { nf++; for (let c = 0; c < 3; c++) foreground[c] += rgba[i * 4 + c] / 255 }
    if (alpha[i] < .1) { nb++; for (let c = 0; c < 3; c++) background[c] += rgba[i * 4 + c] / 255 }
  }
  foreground = foreground.map(v => v / nf); background = background.map(v => v / nb)
  const levels = Math.max(1, Math.ceil(Math.log2(Math.max(width, height))))
  for (let level = 0; level <= levels; level++) {
    const w = Math.round(width ** (level / levels)), h = Math.round(height ** (level / levels))
    const f = new Float32Array(w * h * 3), b = new Float32Array(f.length)
    const a = new Float32Array(w * h), rgb = new Float32Array(f.length)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, old = Math.floor(y * fh / h) * fw + Math.floor(x * fw / w)
      const source = Math.floor(y * height / h) * width + Math.floor(x * width / w)
      a[i] = alpha[source]
      for (let c = 0; c < 3; c++) { f[i * 3 + c] = foreground[old * 3 + c]; b[i * 3 + c] = background[old * 3 + c]; rgb[i * 3 + c] = rgba[source * 4 + c] / 255 }
    }
    const iterations = w <= 32 && h <= 32 ? 10 : 2
    const neighbors = new Int32Array(4), weights = new Float32Array(4)
    for (let iter = 0; iter < iterations; iter++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, af = a[i], ab = 1 - af, cross = af * ab
      let ff = af * af, bb = ab * ab
      neighbors[0] = y * w + Math.max(0, x - 1); neighbors[1] = y * w + Math.min(w - 1, x + 1)
      neighbors[2] = Math.max(0, y - 1) * w + x; neighbors[3] = Math.min(h - 1, y + 1) * w + x
      for (let d = 0; d < 4; d++) { weights[d] = 1e-5 + Math.abs(af - a[neighbors[d]]); ff += weights[d]; bb += weights[d] }
      const determinant = ff * bb - cross * cross
      for (let c = 0; c < 3; c++) {
        let rf = af * rgb[i * 3 + c], rb = ab * rgb[i * 3 + c]
        for (let d = 0; d < 4; d++) { rf += weights[d] * f[neighbors[d] * 3 + c]; rb += weights[d] * b[neighbors[d] * 3 + c] }
        f[i * 3 + c] = Math.max(0, Math.min(1, (bb * rf - cross * rb) / determinant))
        b[i * 3 + c] = Math.max(0, Math.min(1, (ff * rb - cross * rf) / determinant))
      }
    }
    foreground = f; background = b; fw = w; fh = h
  }
  return foreground
}
