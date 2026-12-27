import type { GeoInput, GeoRoute } from '../geo/types'
import { matteShape } from './matte'
import { CUTOUT_V } from './types'

/** Worker-only PNG encoding. Crops are processed serially to bound peak memory. */
export async function attachCutouts(input: GeoInput, g: GeoRoute) {
  const geometryMs = g.ms
  let matteMs = 0, encodeMs = 0
  g.cutout = { v: CUTOUT_V, layers: [], timings: { geometryMs, matteMs, encodeMs }, warnings: [] }
  for (const shape of g.shapes) {
    let start = performance.now()
    const raw = matteShape(input, shape)
    matteMs += performance.now() - start
    if (!raw) { g.cutout.warnings.push(`No material contour: ${shape.id}`); continue }
    start = performance.now()
    const canvas = new OffscreenCanvas(raw.w, raw.h)
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(raw.rgba), raw.w, raw.h), 0, 0)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    const { rgba: _pixels, ...layer } = raw
    g.cutout.layers.push({ ...layer, png: 'data:image/png;base64,' + btoa(binary) })
    encodeMs += performance.now() - start
  }
  g.style = 'cutout'
  g.cutout.timings = { geometryMs, matteMs: Math.round(matteMs), encodeMs: Math.round(encodeMs) }
  g.ms = Math.round(geometryMs + matteMs + encodeMs)
  return g
}
