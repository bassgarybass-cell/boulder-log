import assert from 'node:assert/strict'
import fs from 'node:fs'
export const greyRidges = JSON.parse(fs.readFileSync(new URL('../fixtures/grey-support-ridges.json', import.meta.url)))
export const pathPoints = d => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => [+m[1], +m[2]])
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const area = p => Math.abs(p.reduce((s, a, i) => {
  const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]
}, 0)) / 2

export function checkGreyRidges(s, gt = greyRidges) {
  assert(s, 'grey supporting volume exists')
  assert.equal(s.regions.length, gt.faces, 'five annotated physical faces')
  const faces = s.regions.map(r => pathPoints(r.d)), outer = pathPoints(s.d)
  const edges = faces.flatMap(p => p.map((a, i) => [a, p[(i + 1) % p.length]]))
  const errors = gt.outline.map(v => Math.min(...edges.map(([a, b]) =>
    Math.min(Math.max(distance(a, v), distance(b, gt.apex)), Math.max(distance(b, v), distance(a, gt.apex))))))
  assert(errors.every(e => e <= gt.ridgeEndpointTolerancePx), `annotated ridge endpoint errors: ${errors}`)
  assert(faces.every(p => p.length === 3), 'five triangular planes, not arbitrary shadow cuts')
  assert(Math.abs(faces.reduce((s, p) => s + area(p), 0) - area(outer)) < area(outer) * .002, 'faces tile the silhouette')
  // All five faces really share one vertex in their rendered paths.
  const junction = faces[0].find(v => faces.every(p => p.some(q => distance(v, q) < .15)))
  assert(junction && distance(junction, gt.apex) < gt.ridgeEndpointTolerancePx, 'common junction near user annotation')
  return { faces: faces.length, apex: junction, maxEndpointErrorPx: Math.max(...errors), errors }
}
