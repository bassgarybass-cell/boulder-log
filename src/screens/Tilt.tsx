import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db } from '../lib/db'
import { angleLabel } from '../lib/util'
import { back } from '../lib/nav'
import SceneView from '../components/SceneView'
import WallIcon from '../components/WallIcon'

/** Pseudo-3D: the flat corrected photo shown as a plane leaning by the wall angle. Pure CSS 3D. */
export default function Tilt({ id }: { id: string }) {
  const p = useLiveQuery(() => db.problems.get(id), [id])
  const [rot, setRot] = useState({ y: -28, x: 0 })
  const [gyro, setGyro] = useState(false)
  const drag = useRef<{ x: number; y: number; r: { y: number; x: number } } | null>(null)
  const base = useRef<{ b: number; g: number } | null>(null)

  useEffect(() => {
    if (!gyro) return
    const f = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return
      base.current ??= { b: e.beta, g: e.gamma }
      setRot({ y: Math.max(-60, Math.min(60, -28 + (e.gamma - base.current.g) * 1.2)), x: Math.max(-20, Math.min(20, (e.beta - base.current.b) * 0.5)) })
    }
    window.addEventListener('deviceorientation', f)
    return () => window.removeEventListener('deviceorientation', f)
  }, [gyro])

  const enableGyro = async () => {
    const D = DeviceOrientationEvent as any
    if (typeof D?.requestPermission === 'function') {
      try { if ((await D.requestPermission()) !== 'granted') return } catch { return }
    }
    base.current = null
    setGyro((g) => !g)
  }

  if (!p) return <div className="h-full" />
  const lean = Math.max(-30, Math.min(70, p.angle))
  const aspect = p.imgW / p.imgH
  const W = `min(86vw, ${46 * aspect}vh, 560px)`
  return (
    <div className="h-full flex flex-col bg-[radial-gradient(ellipse_at_50%_30%,#1b222c,#07090c_70%)]">
      <header className="safe-t flex items-center gap-2 px-3 pb-2">
        <button className="btn-ghost !px-3 !py-2" onClick={() => back(`p/${id}`)} data-testid="back">‹ 返回</button>
        <div className="flex-1 text-center font-bold text-[15px] truncate">{p.name} · {p.grade}</div>
        <button className={`btn-ghost !py-2 ${gyro ? '!border-emerald-400 !text-emerald-300' : ''}`} onClick={enableGyro}>陀螺仪</button>
      </header>
      <div className="flex-1 relative overflow-hidden touch-none select-none" style={{ perspective: '1000px', perspectiveOrigin: '50% 45%' }}
        onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, r: rot } }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; setRot({ y: Math.max(-65, Math.min(65, d.r.y + (e.clientX - d.x) * 0.3)), x: Math.max(-25, Math.min(25, d.r.x - (e.clientY - d.y) * 0.15)) }) }}
        onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} data-testid="tilt-stage">
        <div className="absolute left-1/2 top-1/2" style={{ width: W, transformStyle: 'preserve-3d', transform: `translate(-50%,-55%) rotateX(${-8 + rot.x}deg) rotateY(${rot.y}deg)` }}>
          <div style={{ transformOrigin: '50% 100%', transform: `rotateX(${-lean}deg)`, transformStyle: 'preserve-3d' }}>
            <SceneView p={p} max={1400} className="rounded-md overflow-hidden outline outline-1 outline-white/15" />
          </div>
          {/* floor / mats */}
          <div className="absolute left-1/2 top-full rounded-2xl"
            style={{ width: '120%', height: 220, background: 'radial-gradient(ellipse at 50% 30%, #2b3542, #10141a 75%)', transform: 'translate(-50%,-50%) rotateX(90deg)', opacity: 0.9 }} />
        </div>
      </div>
      <div className="safe-b px-4 pt-2 flex items-center justify-center gap-3 text-sm text-slate-300">
        <WallIcon angle={p.angle} size={26} />
        <span className="font-bold">{angleLabel(p.angle)}</span>
        <span className="text-slate-500 text-xs">拖动旋转 · 平面示意，非真实3D</span>
      </div>
    </div>
  )
}
