import type { Problem } from '../lib/types'
import { patchProblem } from '../lib/db'

export default function RenderStylePicker({ p }: { p: Problem }) {
  return <><div className="flex gap-2 text-xs" aria-label="绘图风格">
    {([['redraw', '立体重绘'], ['cutout', '照片抠图'], ['round4', '经典几何'], ['colorfirst', '色彩立体']] as const).map(([value, label]) =>
      <button key={value} data-render-style={value} aria-pressed={(p.renderStyle ?? 'round4') === value}
        className={`chip flex-1 ${(p.renderStyle ?? 'round4') === value ? 'chip-on' : ''}`}
        onClick={() => { void patchProblem(p.id, { renderStyle: value }) }}>{label}</button>)}
  </div>
    {p.renderStyle === 'redraw' && <div className="flex items-center gap-2 text-xs mt-2" aria-label="明暗层次">
      <span className="text-slate-400">明暗层次</span>
      {([3, 4, 5] as const).map(n => <button key={n} className={`chip ${(p.redrawTones ?? 3) === n ? 'chip-on' : ''}`}
        data-tone-count={n} aria-pressed={(p.redrawTones ?? 3) === n} onClick={() => { void patchProblem(p.id, { redrawTones: n }) }}>{n} 色阶</button>)}
    </div>}
  </>
}
