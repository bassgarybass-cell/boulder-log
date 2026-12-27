/** Recognise a photograph bounded by uniform dark phone-app chrome.
 * Uses full-width row statistics, not device/UI coordinates. Ordinary photos are unchanged.
 */
export function screenshotCrop(rgba: Uint8ClampedArray, w: number, h: number) {
  const dark = new Uint8Array(h)
  for (let y = 0; y < h; y++) {
    let n = 0
    for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4
      if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 65) n++
    }
    dark[y] = n / Math.ceil(w / 3) > .91 ? 1 : 0
  }
  let best = [0, 0], start = 0
  for (let y = 0; y <= h; y++) {
    if (y < h && !dark[y]) continue
    if (y - start > best[1] - best[0]) best = [start, y]
    start = y + 1
  }
  const [a, b] = best
  const band = Math.max(8, Math.round(h * .02))
  const darkCount = (lo: number, hi: number) => dark.slice(lo, hi).reduce((a, b) => a + b, 0)
  if (h / w > 1.65 && a > band && b < h - band && b - a > w * .6 &&
      darkCount(0, a) > a * .55 && darkCount(b, h) > (h - b) * .4) {
    return { x: 0, y: a, w, h: b - a, method: 'dark-ui-bands' as const }
  }
  return { x: 0, y: 0, w, h, method: 'none' as const }
}
