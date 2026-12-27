import type { Problem } from '../types'
import { db } from '../db'
import { ensureGeo, renderGeoThumb } from './client'
import { cardSvg, svgToCanvas, type Bg, type ShareFormat } from './svg'

/** F1/F2 vector share card rasterised to a canvas */
export async function renderShareGeo(p: Problem, fmt: ShareFormat, bg: Bg, structural = false) {
  const g = await ensureGeo(p)
  const svg = cardSvg(p, g, fmt, bg, { frame: !!p.rectified, structural })
  ;(window as any).__lastCardSvg = svg
  return svgToCanvas(svg, 1080, fmt === '9:16' ? 1920 : 1350)
}

/** remember the manual background choice and refresh the list thumbnail */
export async function setProblemBg(p: Problem, bg: Bg) {
  const g = await ensureGeo(p)
  const thumb = await renderGeoThumb({ ...p, bg }, g)
  await db.problems.update(p.id, { bg, thumb })
}
