import { COLOR_INFO, onColor } from '../lib/colors'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, patchProblem } from '../lib/db'
import { STATUS_COLOR, STATUS_LABEL, ROLE_COLOR, ROLE_LABEL } from '../lib/types'
import type { Status } from '../lib/types'
import { angleLabel, fmtDate } from '../lib/util'
import { back, go } from '../lib/nav'
import SceneView from '../components/SceneView'
import GeoView from '../components/GeoView'
import ShareSheet from '../components/ShareSheet'
import WallIcon from '../components/WallIcon'
import RenderStylePicker from '../components/RenderStylePicker'
import { roleCounts } from '../lib/render'

export default function Detail({ id }: { id: string }) {
  const p = useLiveQuery(() => db.problems.get(id), [id])
  const [share, setShare] = useState(false)
  const [view, setView] = useState<'geo' | 'structure' | 'photo'>('geo')
  if (p === undefined) return <div className="h-full" />
  if (!p) return <div className="p-8 text-center text-slate-500">线路不存在 <button className="btn-ghost ml-2" onClick={() => go('', true)}>返回</button></div>
  const rc = roleCounts(p.holds)
  const setStatus = (s: Status) => patchProblem(p.id, { status: s, attempts: s === 'sent' && !p.attempts ? 1 : p.attempts })
  return (
    <div className="h-full flex flex-col">
      <header className="safe-t flex items-center gap-2 px-3 pb-2">
        <button className="btn-ghost !px-3 !py-2" onClick={() => back('')} data-testid="back">‹ 返回</button>
        <div className="flex-1" />
        <button className="btn-ghost !py-2" onClick={() => go(`edit/${p.id}`)} data-testid="edit">编辑</button>
      </header>
      <main className="flex-1 overflow-y-auto pb-32">
        <div className="px-4 pb-3">
          <div className="flex items-center gap-2">
            {p.color && <span className="w-4 h-4 rounded-full shrink-0 border border-white/30" style={{ background: COLOR_INFO[p.color].hex }} />}<h1 className="text-2xl font-extrabold truncate" data-testid="detail-name">{p.name}</h1>
            <span className="text-sm font-extrabold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-900" style={p.color ? { background: COLOR_INFO[p.color].hex, color: onColor(COLOR_INFO[p.color].hex), boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.35)' } : {}}>{p.grade}</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">{[fmtDate(p.date), p.gym].filter(Boolean).join(' · ')}</p>
        </div>
        {view !== 'photo' && <div className="mx-4 mb-3"><RenderStylePicker p={p} /></div>}
        <div className="relative mx-4">
          {view !== 'photo' ? <GeoView p={p} structural={view === 'structure'} className="rounded-2xl overflow-hidden" /> : <SceneView p={p} className="rounded-2xl overflow-hidden bg-black" />}
          <div className="absolute top-2.5 right-2.5 flex p-0.5 rounded-full bg-black/45 backdrop-blur border border-white/10 text-[12px] font-semibold">
            {([['geo', (p.renderStyle === 'cutout' || p.renderStyle === 'redraw') ? '正面' : '线路图'], ['structure', (p.renderStyle === 'cutout' || p.renderStyle === 'redraw') ? '原角度' : p.rectified ? '墙体' : '原角度'], ['photo', '原图']] as const).map(([v, t]) => (
              <button key={v} onClick={() => setView(v)} className={`px-2.5 py-1 rounded-full ${view === v ? 'bg-white text-slate-900' : 'text-slate-200'}`} data-view={v}>{t}</button>
            ))}
          </div>
        </div>
        <div className="px-4 mt-3 flex flex-wrap gap-2 text-xs">
          <span className="chip flex items-center gap-1.5"><WallIcon angle={p.angle} size={16} />{angleLabel(p.angle)}</span>
          <span className="chip flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: p.color ? COLOR_INFO[p.color].stroke : '#fff' }} />共 {p.holds.length} 个点</span>
          {(['start', 'top', 'hand', 'foot'] as const).map((r) => rc[r] > 0 && (
            <span key={r} className="chip flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: ROLE_COLOR[r] }} />{ROLE_LABEL[r]} {rc[r]}</span>
          ))}
        </div>
        <div className="px-4 mt-5 grid grid-cols-3 gap-2">
          {(['want', 'project', 'sent'] as Status[]).map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`btn border ${p.status === s ? 'text-slate-950' : 'bg-white/5 border-white/10'}`}
              style={p.status === s ? { background: STATUS_COLOR[s], borderColor: STATUS_COLOR[s] } : {}} data-status={s}>{STATUS_LABEL[s]}</button>
          ))}
        </div>
        <div className="px-4 mt-3 flex items-center justify-between rounded-2xl">
          <span className="text-sm text-slate-400">尝试 <b className="text-slate-100 text-lg ml-1" data-testid="detail-attempts">{p.attempts}</b> 次</span>
          <button className="btn-ghost" onClick={() => patchProblem(p.id, { attempts: p.attempts + 1 })} data-testid="detail-attempt-plus">＋1 次尝试</button>
        </div>
        {p.notes && <div className="mx-4 mt-4 p-3 rounded-2xl bg-white/[.04] border border-white/5 text-sm whitespace-pre-wrap text-slate-300">{p.notes}</div>}
        {p.video && <a href={p.video} target="_blank" rel="noreferrer" className="mx-4 mt-3 block text-sm text-sky-300 underline truncate">▶ 视频：{p.video}</a>}
        <div className="px-4 mt-6">
          <button className="text-xs text-red-300/70" onClick={async () => { if (confirm('删除这条线路？')) { await db.problems.delete(p.id); go('', true) } }}>删除线路</button>
        </div>
      </main>
      <div className="fixed bottom-0 inset-x-0 safe-b px-4 pt-3 bg-gradient-to-t from-[#0b0d10] via-[#0b0d10] to-transparent flex gap-2">
        <button className="btn-ghost flex-1 !py-3.5" onClick={() => go(`tilt/${p.id}`)} data-testid="open-tilt">◇ 倾斜视图</button>
        <button className="btn-primary flex-[1.4] !py-3.5 text-base" onClick={() => setShare(true)} data-testid="open-share">分享图片</button>
      </div>
      {share && <ShareSheet p={p} onClose={() => setShare(false)} />}
    </div>
  )
}
