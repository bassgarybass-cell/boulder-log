import { useEffect, useEffectEvent, useState } from 'react'
import type { Problem } from '../lib/types'
import { bgFor, ensureGeo, geoKey } from '../lib/geo/client'
import { artOnlySvg } from '../lib/geo/svg'

/** vector route render (F1/F2 art block) for the detail page */
export default function GeoView({ p, className, w = 1000, h = 1250, structural = false }: { p: Problem; className?: string; w?: number; h?: number; structural?: boolean }) {
  const [render, setRender] = useState({ sig: '', svg: '' })
  const [error, setError] = useState({ sig: '', message: '' })
  const bg = bgFor(p)
  const roles = p.holds.map((x) => x.role).join()
  const sig = JSON.stringify([p.id, p.updatedAt, geoKey(p), p.rectified, bg, p.color, roles, w, h, structural])
  const svg = render.sig === sig ? render.svg : ''
  const err = error.sig === sig ? error.message : ''
  const generate = useEffectEvent(async () => {
    const g = await ensureGeo(p)
    const s = artOnlySvg(p, g, w, h, p.bg ?? g.redraw?.background ?? bg, { markers: true, frame: !!p.rectified, fade: !structural, margin: 0.12, structural })
    return s.replace(`width="${w}" height="${h}"`, `width="100%" style="display:block;height:auto"`)
  })
  useEffect(() => {
    let alive = true
    generate()
      .then((svg) => {
        if (!alive) return
        setRender({ sig, svg })
      })
      .catch((e) => alive && setError({ sig, message: String(e?.message ?? e) }))
    return () => { alive = false }
  }, [sig])
  if (err) return <div className={`${className ?? ''} p-6 text-xs text-red-300`}>线路图生成失败，可切回经典几何。{err}</div>
  if (!svg) return <div className={`${className ?? ''} flex items-center justify-center text-xs text-slate-500`} style={{ aspectRatio: `${w} / ${h}` }}>生成线路图…</div>
  return <div className={className} data-testid="geo-view" data-render-style-shown={p.renderStyle ?? 'round4'} dangerouslySetInnerHTML={{ __html: svg }} />
}
