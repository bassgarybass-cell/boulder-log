import { COLOR_INFO, onColor } from '../lib/colors'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { ensureGeo, geoValid } from '../lib/geo/client'
import { db } from '../lib/db'
import type { Problem } from '../lib/types'
import { STATUS_COLOR, STATUS_LABEL } from '../lib/types'
import { angleLabel, fmtDate, todayStr } from '../lib/util'
import { go, pendingPhoto } from '../lib/nav'
import BlobImg from '../components/BlobImg'
import WallIcon from '../components/WallIcon'

type Tab = 'today' | 'projects' | 'sent'

export default function ListScreen({ tab }: { tab: Tab }) {
  const all = useLiveQuery(() => db.problems.orderBy('updatedAt').reverse().toArray(), [], undefined)
  const today = todayStr()
  const list = (all ?? []).filter((p) => (tab === 'today' ? p.date === today : tab === 'projects' ? p.status !== 'sent' : p.status === 'sent'))
  const fileRef = useRef<HTMLInputElement>(null)
  const todays = (all ?? []).filter((p) => p.date === today)
  // older records (saved before the vector render existed) get their geometry + thumbnail in the background
  useEffect(() => {
    if (!all) return
    const stale = all.filter((p) => !geoValid(p))
    if (!stale.length) return
    let alive = true
    ;(async () => { for (const p of stale) { if (!alive) return; await ensureGeo(p).catch(() => {}) } })()
    return () => { alive = false }
  }, [all?.map((p) => p.id + p.updatedAt + (p.geo ? 'g' : '')).join()])

  return (
    <div className="h-full flex flex-col">
      <header className="safe-t px-4 pb-3">
        <div className="flex items-end justify-between pt-2">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">{tab === 'today' ? '今天' : tab === 'projects' ? '项目' : '已完攀'}</h1>
            <p className="text-xs text-slate-500 mt-0.5">抱石日志 · {fmtDate(today)}</p>
          </div>
          {tab === 'projects' && list.length > 0 && (
            <button className="btn-ghost !py-2" onClick={() => go('review')} data-testid="start-review">🌙 复盘模式</button>
          )}
        </div>
        {tab === 'today' && todays.length > 0 && (
          <div className="grid grid-cols-3 gap-2 mt-4">
            {[
              ['线路', todays.length],
              ['完攀', todays.filter((p) => p.status === 'sent').length],
              ['尝试', todays.reduce((a, p) => a + p.attempts, 0)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/5 border border-white/5 px-3 py-2.5">
                <div className="text-xl font-extrabold">{v}</div>
                <div className="text-[11px] text-slate-500">{k}</div>
              </div>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1 overflow-y-auto px-4 pb-28 space-y-2.5" data-testid="problem-list">
        {all && list.length === 0 && (
          <div className="text-center text-slate-500 text-sm pt-20 leading-relaxed">
            {tab === 'today' ? <>今天还没有记录<br />点下方 ＋ 拍一条线</> : tab === 'projects' ? '没有待完成的项目 🎉' : '还没有完攀记录，加油！'}
          </div>
        )}
        {list.map((p) => <Card key={p.id} p={p} />)}
      </main>

      <nav className="fixed bottom-0 inset-x-0 safe-b bg-[#0b0d10]/90 backdrop-blur border-t border-white/5">
        <div className="flex items-center justify-around pt-2 max-w-md mx-auto">
          <NavBtn on={tab === 'today'} label="今天" icon="◷" onClick={() => go('', true)} />
          <NavBtn on={tab === 'projects'} label="项目" icon="◎" onClick={() => go('projects', true)} />
          <button className="-mt-7 w-16 h-16 rounded-full bg-emerald-400 text-slate-950 text-3xl font-light shadow-[0_8px_30px_rgba(52,211,153,.35)] active:scale-95 transition"
            onClick={() => fileRef.current?.click()} data-testid="add" aria-label="新线路">＋</button>
          <NavBtn on={tab === 'sent'} label="已完攀" icon="✓" onClick={() => go('sent', true)} />
          <NavBtn on={false} label="复盘" icon="☾" onClick={() => go('review')} />
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="nav-file-input"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) { pendingPhoto.file = f; go('new') } e.target.value = '' }} />
      </nav>
    </div>
  )
}

function NavBtn({ on, label, icon, onClick }: { on: boolean; label: string; icon: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-0.5 w-14 text-[11px] font-semibold ${on ? 'text-slate-50' : 'text-slate-500'}`} data-tab={label}>
      <span className="text-lg leading-none">{icon}</span>
      {label}
    </button>
  )
}

function Card({ p }: { p: Problem }) {
  return (
    <button onClick={() => go(`p/${p.id}`)} className="w-full flex gap-3 p-2 pr-3 rounded-2xl bg-white/[.04] border border-white/5 text-left active:bg-white/8" data-testid="problem-card">
      <BlobImg blob={p.thumb ?? p.photo} className="w-20 h-20 rounded-xl object-cover bg-white/5 shrink-0" />
      <div className="flex-1 min-w-0 py-1">
        <div className="flex items-center gap-2">
          {p.color && <span className="w-3 h-3 rounded-full shrink-0 border border-white/30" style={{ background: COLOR_INFO[p.color].hex }} data-testid="card-color" />}<span className="font-bold truncate">{p.name}</span>
          <span className="text-xs font-extrabold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-900 shrink-0" style={p.color ? { background: COLOR_INFO[p.color].hex, color: onColor(COLOR_INFO[p.color].hex), boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.35)' } : {}}>{p.grade}</span>
        </div>
        <div className="text-xs text-slate-500 mt-1 truncate">{[fmtDate(p.date), p.gym].filter(Boolean).join(' · ')}</div>
        <div className="flex items-center gap-2 mt-2 text-xs">
          <span className="px-2 py-0.5 rounded-full font-semibold text-slate-950" style={{ background: STATUS_COLOR[p.status] }}>{STATUS_LABEL[p.status]}</span>
          <span className="flex items-center gap-1 text-slate-400"><WallIcon angle={p.angle} size={16} />{angleLabel(p.angle)}</span>
          {p.attempts > 0 && <span className="text-slate-500">· {p.attempts} 次</span>}
        </div>
      </div>
    </button>
  )
}
