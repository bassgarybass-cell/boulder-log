import { memo } from 'react'
import type { Hold } from '../lib/types'
import { ROLE_COLOR, ROLE_TAG } from '../lib/types'
import { holdBBox, holdD, strokeColor, strokeFor, tagPos } from '../lib/render'

interface Props {
  w: number
  h: number
  holds: Hold[]
  activeId?: string | null
  pending?: { x: number; y: number; id: number }[]
  dim?: number
  accent?: string
}

function RouteOverlay({ w, h, holds, activeId, pending = [], dim = 0.42, accent }: Props) {
  const sw = strokeFor(w, h)
  const fs = sw * 5.2
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="absolute inset-0 pointer-events-none" data-testid="route-overlay">
      <defs>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation={sw * 1.3} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <mask id="holes">
          <rect x={0} y={0} width={w} height={h} fill="white" />
          {holds.map((hd) => <path key={hd.id} d={holdD(hd)} fill="black" />)}
        </mask>
      </defs>
      {holds.length > 0 && <rect x={0} y={0} width={w} height={h} fill={`rgba(6,8,12,${dim})`} mask="url(#holes)" />}
      {holds.map((hd) => {
        const c = strokeColor(hd, accent)
        const active = hd.id === activeId
        return (
          <g key={hd.id} data-hold={hd.id} data-role={hd.role}>
            <path d={holdD(hd)} fill="none" stroke={c} strokeWidth={sw * (active ? 1.9 : 1.15)} strokeLinejoin="round"
              filter="url(#glow)" className="hold-path" />
            <path d={holdD(hd)} fill="none" stroke="rgba(255,255,255,.85)" strokeWidth={sw * 0.35} />
            {active && <path d={holdD(hd)} fill="none" stroke="white" strokeWidth={sw * 0.5} strokeDasharray={`${sw * 2} ${sw * 2}`} opacity={0.9} />}
          </g>
        )
      })}
      {holds.map((hd) => {
        const t = ROLE_TAG[hd.role]
        if (!t) return null
        const b = holdBBox(hd)
        const tw = fs * 1.7, th = fs * 1.35
        const { x, y } = tagPos(b, tw, th, sw, h, w)
        return (
          <g key={'t' + hd.id}>
            <rect x={x} y={y} width={tw} height={th} rx={th / 2} fill={ROLE_COLOR[hd.role]} />
            <text x={x + tw / 2} y={y + th / 2} fontSize={fs} fontWeight={700} fill="#0b0d10" textAnchor="middle" dominantBaseline="central">{t}</text>
          </g>
        )
      })}
      {pending.map((p) => (
        <g key={p.id}>
          <circle cx={p.x} cy={p.y} r={sw * 6} fill="none" stroke="white" strokeWidth={sw * 0.8} className="tap-pulse" />
          <circle cx={p.x} cy={p.y} r={sw * 1.4} fill="white" />
        </g>
      ))}
    </svg>
  )
}
export default memo(RouteOverlay)
