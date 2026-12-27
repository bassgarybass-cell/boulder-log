import { COLOR_INFO, onColor } from '../lib/colors'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db, patchProblem } from '../lib/db'
import type { Problem } from '../lib/types'
import { STATUS_COLOR, STATUS_LABEL } from '../lib/types'
import { angleLabel, fmtDate } from '../lib/util'
import { back, go } from '../lib/nav'
import SceneView from '../components/SceneView'
import WallIcon from '../components/WallIcon'

/** Evening review: swipe through every unsent problem. */
export default function Review() {
  // snapshot the list once so marking 已完攀 doesn't yank the current slide away
  const [ids, setIds] = useState<string[] | null>(null)
  useEffect(() => {
    db.problems.orderBy('updatedAt').reverse().toArray().then((a) => setIds(a.filter((p) => p.status !== 'sent').map((p) => p.id)))
  }, [])
  const items = useLiveQuery(async () => (ids ? (await db.problems.bulkGet(ids)).filter(Boolean) as Problem[] : []), [ids])
  const [idx, setIdx] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const onScroll = () => {
    const el = scroller.current
    if (el) setIdx(Math.round(el.scrollLeft / el.clientWidth))
  }
  return (
    <div className="h-full flex flex-col bg-[#07090c]">
      <header className="safe-t flex items-center px-3 pb-2">
        <button className="btn-ghost !px-3 !py-2" onClick={() => back('projects')} data-testid="back">✕</button>
        <div className="flex-1 text-center">
          <div className="font-bold text-[15px]">🌙 复盘</div>
          {items && items.length > 0 && <div className="text-[11px] text-slate-500" data-testid="review-index">{idx + 1} / {items.length}</div>}
        </div>
        <span className="w-12" />
      </header>
      {items && items.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-sm gap-3">没有待复盘的线路 🎉<button className="btn-ghost" onClick={() => go('', true)}>回到首页</button></div>
      )}
      <div ref={scroller} onScroll={onScroll} className="flex-1 flex overflow-x-auto snap-x snap-mandatory no-scrollbar" data-testid="review-scroller">
        {items?.map((p) => <Slide key={p.id} p={p} />)}
      </div>
      {items && items.length > 1 && (
        <div className="flex justify-center gap-1.5 pb-2">
          {items.map((p, i) => <span key={p.id} className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-5 bg-slate-200' : 'w-1.5 bg-slate-600'}`} />)}
        </div>
      )}
    </div>
  )
}

function Slide({ p }: { p: Problem }) {
  const [notes, setNotes] = useState(p.notes)
  return (
    <section className="w-full shrink-0 snap-center flex flex-col px-4 gap-3 overflow-y-auto pb-4" data-testid="review-slide">
      <SceneView p={p} fit cropAspect={0.8} className="h-[54vh] shrink-0" max={1200} />
      <div className="flex items-center gap-2">
        <h2 className="text-xl font-extrabold truncate">{p.name}</h2>
        <span className="text-xs font-extrabold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-900" style={p.color ? { background: COLOR_INFO[p.color].hex, color: onColor(COLOR_INFO[p.color].hex) } : {}}>{p.grade}</span>
        <span className="ml-auto text-xs px-2 py-0.5 rounded-full font-semibold text-slate-950" style={{ background: STATUS_COLOR[p.status] }}>{STATUS_LABEL[p.status]}</span>
      </div>
      <div className="flex items-center gap-3 text-xs text-slate-400 -mt-1">
        <span className="flex items-center gap-1"><WallIcon angle={p.angle} size={16} />{angleLabel(p.angle)}</span>
        <span>{fmtDate(p.date)}</span>
        <span>尝试 {p.attempts} 次</span>
      </div>
      <textarea className="input min-h-20 text-sm" placeholder="想想怎么过：哪一步卡住？下次试什么 beta？" value={notes}
        onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== p.notes && patchProblem(p.id, { notes })} />
      <div className="flex gap-2">
        <button className="btn-ghost flex-1" onClick={() => patchProblem(p.id, { attempts: p.attempts + 1 })}>＋1 尝试</button>
        <button className="btn-ghost flex-1" onClick={() => go(`p/${p.id}`)}>详情 / 分享</button>
        <button className="btn-primary flex-1" onClick={() => patchProblem(p.id, { status: 'sent', attempts: p.attempts || 1 })} disabled={p.status === 'sent'}>
          {p.status === 'sent' ? '✓ 已完攀' : '标记完攀'}
        </button>
      </div>
    </section>
  )
}
