import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}

// test/benchmark hook: recompute the vector geometry of a saved problem on the main thread (for CPU-throttled timing)
;(window as any).__geoBench = async (id: string) => {
  const [{ db }, { computeGeo }, client, { blobToImg }] = await Promise.all([import('./lib/db'), import('./lib/geo/compute'), import('./lib/geo/client'), import('./lib/image')])
  const p = await db.problems.get(id)
  if (!p) return null
  const t0 = performance.now()
  const img = await blobToImg(p.photo)
  const t1 = performance.now()
  const rgba = client.pixelsOf(img, p.imgW, p.imgH)
  const t2 = performance.now()
  const g = computeGeo({ rgba, w: p.imgW, h: p.imgH, holds: client.holdPolys(p.holds), supports: p.supports ?? [], key: 'bench' })
  const t3 = performance.now()
  const g2 = await client.geoFor(p)
  const t4 = performance.now()
  return { decodeMs: Math.round(t1 - t0), pixelsMs: Math.round(t2 - t1), computeMainMs: Math.round(t3 - t2), workerPathMs: Math.round(t4 - t3), workerComputeMs: g2.ms, shapes: g.shapes.length, holds: p.holds.length, supports: (p.supports ?? []).length, dots: g.dots.length / 2, lattice: g.lattice, img: [p.imgW, p.imgH] }
}
