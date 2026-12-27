import type { Problem } from '../lib/types'
import { patchProblem } from '../lib/db'

export default function RenderStylePicker({ p }: { p: Problem }) {
  return <div className="flex gap-2 text-xs" aria-label="绘图风格">
    {([['round4', '经典几何'], ['colorfirst', '色彩立体'], ['cutout', '照片抠图']] as const).map(([value, label]) =>
      <button key={value} data-render-style={value} aria-pressed={(p.renderStyle ?? 'round4') === value}
        className={`chip flex-1 ${(p.renderStyle ?? 'round4') === value ? 'chip-on' : ''}`}
        onClick={() => { void patchProblem(p.id, { renderStyle: value }) }}>{label}</button>)}
  </div>
}
