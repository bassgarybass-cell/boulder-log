import type { Status } from '../lib/types'
import { ANGLE_PRESETS, GRADES, STATUS_COLOR, STATUS_LABEL } from '../lib/types'
import { angleLabel } from '../lib/util'
import WallIcon from './WallIcon'
import { COLOR_INFO, COLOR_ORDER, type ColorKey } from '../lib/colors'

export interface Meta {
  name: string
  grade: string
  angle: number
  gym: string
  date: string
  status: Status
  attempts: number
  notes: string
  video: string
}

const GYMS = ['BlocHaus Marrickville', 'BlocHaus Leichhardt', 'Nomad Bouldering', '9 Degrees Alexandria', '9 Degrees Lane Cove', 'Northside Bouldering', 'Climb Fit St Leonards', 'Crux Climbing', 'Ninja Parc']

export default function MetaForm({ m, set, color, setColor }: { m: Meta; set: (p: Partial<Meta>) => void; color?: ColorKey; setColor?: (c: ColorKey | undefined) => void }) {
  const custom = !ANGLE_PRESETS.includes(m.angle)
  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5" data-testid="meta-form">
      <div>
        <label className="label">线路名称</label>
        <input className="input" placeholder={color ? `默认：${COLOR_INFO[color].zh}线` : '例如：绿线 / 蓝色仰角'} value={m.name} onChange={(e) => set({ name: e.target.value })} data-testid="name" />
      </div>
      {setColor && (
        <div>
          <label className="label">线路颜色</label>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" data-testid="meta-colors">
            {COLOR_ORDER.map((c) => (
              <button key={c} onClick={() => setColor(c)} data-meta-color={c}
                className={`shrink-0 flex flex-col items-center gap-1 text-[11px] ${color === c ? 'text-white' : 'text-slate-500'}`}>
                <span className={`w-8 h-8 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-white/15'}`} style={{ background: COLOR_INFO[c].hex }} />
                {COLOR_INFO[c].zh}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <label className="label">难度</label>
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          {GRADES.map((g) => (
            <button key={g} className={`chip ${m.grade === g ? 'chip-on' : ''}`} onClick={() => set({ grade: g })} data-grade={g}>{g}</button>
          ))}
        </div>
      </div>
      <div>
        <label className="label flex items-center gap-2">墙面角度 <span className="text-slate-200 flex items-center gap-1"><WallIcon angle={m.angle} size={20} />{angleLabel(m.angle)}</span></label>
        <div className="flex gap-2 flex-wrap">
          {ANGLE_PRESETS.map((a) => (
            <button key={a} className={`chip ${m.angle === a ? 'chip-on' : ''}`} onClick={() => set({ angle: a })} data-angle={a}>{a === 0 ? '垂直' : `${a}°`}</button>
          ))}
          <label className={`chip flex items-center gap-1 ${custom ? 'chip-on' : ''}`}>
            自定义
            <input type="number" inputMode="numeric" min={-30} max={80} className="w-12 bg-transparent outline-none text-right"
              value={custom ? m.angle : ''} placeholder="°" onChange={(e) => set({ angle: Math.max(-30, Math.min(80, Number(e.target.value) || 0)) })} />
          </label>
        </div>
      </div>
      <div>
        <label className="label">状态</label>
        <div className="grid grid-cols-3 gap-2">
          {(['want', 'project', 'sent'] as Status[]).map((s) => (
            <button key={s} onClick={() => set({ status: s, attempts: s === 'sent' && m.attempts === 0 ? 1 : m.attempts })} data-status={s}
              className={`btn border ${m.status === s ? 'text-slate-950' : 'bg-white/5 border-white/10 text-slate-200'}`}
              style={m.status === s ? { background: STATUS_COLOR[s], borderColor: STATUS_COLOR[s] } : {}}>
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between">
        <label className="label !mb-0">尝试次数</label>
        <div className="flex items-center gap-3">
          <button className="btn-ghost !px-3.5" onClick={() => set({ attempts: Math.max(0, m.attempts - 1) })}>−</button>
          <span className="w-8 text-center text-lg font-bold" data-testid="attempts">{m.attempts}</span>
          <button className="btn-ghost !px-3.5" onClick={() => set({ attempts: m.attempts + 1 })} data-testid="attempts-plus">＋</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">岩馆</label>
          <input className="input" list="gyms" value={m.gym} onChange={(e) => set({ gym: e.target.value })} placeholder="选择或输入" />
          <datalist id="gyms">{GYMS.map((g) => <option key={g} value={g} />)}</datalist>
        </div>
        <div>
          <label className="label">日期</label>
          <input type="date" className="input" value={m.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
      </div>
      <div>
        <label className="label">备注 / Beta</label>
        <textarea className="input min-h-24" placeholder="卡在哪一步？脚怎么放？" value={m.notes} onChange={(e) => set({ notes: e.target.value })} data-testid="notes" />
      </div>
      <div>
        <label className="label">视频链接（可选）</label>
        <input className="input" type="url" placeholder="https://" value={m.video} onChange={(e) => set({ video: e.target.value })} />
      </div>
      <div className="h-4" />
    </div>
  )
}
