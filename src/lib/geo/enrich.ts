/** Reuse the app's multimask support probes to describe neutral volumes that
 * colour alone cannot distinguish from a dark wall. One pass per embedded image.
 */
import type { Detection } from '../colorClient'
import type { ColorBlob, PaletteEntry } from '../colorDetect'
import { lab2hex, nameColor, rgb2lab } from '../colors'
import { blobToHold } from '../routeSelection'
import { findSupports, pip } from './supports'
import { polyArea, rasterPoly } from './raster'

export async function enrichDetection(det: Detection, w: number, h: number): Promise<Detection> {
  const colored = det.blobs.filter(b => !['black', 'white', 'grey'].includes(b.name))
  // At most 60 probes; large route volumes already explain their own support.
  const inputs = [...colored.filter(b => b.volume), ...colored.filter(b => !b.volume).sort((a, b) => b.area - a.area).slice(0, 60)].map(b => blobToHold(b))
  const supports = await findSupports(inputs, det, w, h, undefined, true)
  const blobs = [...det.blobs]
  const coloredMask = new Uint8Array(det.w * det.h)
  for (const b of colored) rasterPoly(b.pts.map(([x, y]) => [x / det.scale, y / det.scale]), det.w, det.h, coloredMask)
  let id = 50000
  for (const support of supports) {
    const p = support.pts, area = polyArea(p)
    if (colored.some(b => b.area > area * .55 && pip(p, ...b.seed))) continue
    const bbox: ColorBlob['bbox'] = [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]
    const mask = rasterPoly(p.map(([x, y]) => [x / det.scale, y / det.scale]), det.w, det.h)
    const samples: number[][] = []
    for (let y = Math.floor(bbox[1] / det.scale); y < bbox[3] / det.scale; y += 3)
      for (let x = Math.floor(bbox[0] / det.scale); x < bbox[2] / det.scale; x += 3) {
        if (x < 0 || y < 0 || x >= det.w || y >= det.h || !mask[y * det.w + x] || coloredMask[y * det.w + x]) continue
        const i = (y * det.w + x) * 4
        samples.push(rgb2lab(det.rgba[i], det.rgba[i + 1], det.rgba[i + 2]))
      }
    if (samples.length < 15) continue
    const lab = [0, 1, 2].map(k => samples.map(v => v[k]).sort((a, b) => a - b)[samples.length >> 1]) as [number, number, number]
    if (Math.hypot(lab[1], lab[2]) > 10) continue
    const name = nameColor(...lab)
    if (name !== 'black' && name !== 'grey') continue
    // A cast shadow immediately around several same-colour holds is not a volume.
    // Neutral supports need sustained material separation, not just dark pixels.
    if (name === 'black' && lab[0] > 28 && area < w * h * .006) continue
    // Suppress partial shadows/fragments of the recovered neutral object.
    for (let i = blobs.length - 1; i >= 0; i--) if (['black', 'grey', 'white'].includes(blobs[i].name) && pip(p, ...blobs[i].seed)) blobs.splice(i, 1)
    const seed = inputs.find(b => b.seed && pip(p, ...b.seed))?.seed ?? [bbox[0] + (bbox[2] - bbox[0]) / 2, bbox[1] + (bbox[3] - bbox[1]) / 2]
    blobs.push({ id: id++, area, bbox, seed, pts: p, lab, name, hex: lab2hex(...lab), volume: true })
  }
  const groups = new Map<string, ColorBlob[]>()
  for (const b of blobs) groups.set(b.name, [...(groups.get(b.name) ?? []), b])
  const palette: PaletteEntry[] = [...groups.values()].map(bs => ({
    name: bs[0].name, hex: bs[0].hex, count: bs.filter(b => !b.volume).length, volumes: bs.filter(b => b.volume).length,
  })).sort((a, b) => b.count - a.count)
  const labels = det.labels.slice(), ids = new Set(blobs.map(b => b.id))
  for (let i = 0; i < labels.length; i++) if (!ids.has(labels[i])) labels[i] = 0
  for (const b of blobs.filter(b => b.id >= 50000)) {
    const m = rasterPoly(b.pts.map(([x, y]) => [x / det.scale, y / det.scale]), det.w, det.h)
    for (let i = 0; i < labels.length; i++) if (m[i] && !labels[i]) labels[i] = b.id
  }
  return { ...det, blobs, palette, labels }
}
