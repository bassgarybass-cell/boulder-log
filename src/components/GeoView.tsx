import { useEffect, useState } from 'react'
import type { Problem } from '../lib/types'
import { bgFor, ensureGeo, geoKey } from '../lib/geo/client'
import { artOnlySvg } from '../lib/geo/svg'

/** vector route render (F1/F2 art block) for the detail page */
export default function GeoView({ p, className, w = 1000, h = 1250, structural = false }: { p: Problem; className?: string; w?: number; h?: number; structural?: boolean }) {
  const [svg, setSvg] = useState('')
  const [err, setErr] = useState('')
  const bg = bgFor(p)
  const roles = p.holds.map((x) => x.role).join()
  useEffect(() => {
    let alive = true
    ensureGeo(p)
      .then((g) => {
        if (!alive) return
        const s = artOnlySvg(p, g, w, h, bg, { markers: true, frame: !!p.rectified, fade: !structural, margin: 0.12, structural })
        setSvg(s.replace(`width="${w}" height="${h}"`, `width="100%" style="display:block;height:auto"`))
      })
      .catch((e) => alive && setErr(String(e?.message ?? e)))
    return () => { alive = false }
  }, [geoKey(p), bg, p.color, roles, w, h, structural])
  if (err) return <div className={`${className ?? ''} p-6 text-xs text-red-300`}>线路图生成失败：{err}</div>
  if (!svg) return <div className={`${className ?? ''} flex items-center justify-center text-xs text-slate-500`} style={{ aspectRatio: `${w} / ${h}` }}>生成线路图…</div>
  return <div className={className} data-testid="geo-view" dangerouslySetInnerHTML={{ __html: svg }} />
}
