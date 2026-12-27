import { useEffect, useRef, useState } from 'react'
import type { Problem } from '../lib/types'
import { renderShare, shareOrDownload, type ShareFormat } from '../lib/share'
import { canvasToBlob } from '../lib/image'
import { mark } from '../lib/util'
import { bgFor } from '../lib/geo/client'
import { renderShareGeo, setProblemBg } from '../lib/geo/share'
import type { Bg } from '../lib/geo/svg'

type Style = 'geo' | 'photo'

export default function ShareSheet({ p, onClose }: { p: Problem; onClose: () => void }) {
  const [fmt, setFmt] = useState<ShareFormat>('4:5')
  const [style, setStyle] = useState<Style>('geo')
  const [bg, setBg] = useState<Bg>(bgFor(p))
  const [url, setUrl] = useState('')
  const [msg, setMsg] = useState('')
  const blobRef = useRef<Blob | null>(null)
  // re-render only when the inputs that affect the card change (not on cache writes like geo/thumb)
  const sig = JSON.stringify([p.id, p.updatedAt, fmt, style, bg])
  useEffect(() => {
    let alive = true, u = ''
    const t0 = performance.now()
    setUrl('')
    blobRef.current = null
    ;(style === 'geo' ? renderShareGeo(p, fmt, bg) : renderShare(p, fmt))
      .then((c) => canvasToBlob(c, 'image/png'))
      .then((b) => {
        mark(style === 'geo' ? 'share.render.geo' : 'share.render', performance.now() - t0)
        if (!alive) return
        blobRef.current = b
        u = URL.createObjectURL(b)
        setUrl(u)
      })
      .catch((e) => { console.error(e); if (alive) setMsg('生成失败：' + String(e?.message ?? e)) })
    return () => { alive = false; if (u) URL.revokeObjectURL(u) }
  }, [sig])
  const go = async () => {
    const r = await shareOrDownload(p, fmt, blobRef.current ?? undefined)
    setMsg(r === 'shared' ? '已分享' : r === 'downloaded' ? '图片已保存' : '')
  }
  const pickBg = (b: Bg) => { setBg(b); setProblemBg(p, b).catch(() => {}) }
  const seg = (on: boolean) => `flex-1 py-2 rounded-lg text-[13px] font-semibold ${on ? 'bg-slate-100 text-slate-900' : 'text-slate-300'}`
  return (
    <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex flex-col" onClick={onClose} data-testid="share-sheet">
      <div className="flex-1 min-h-0 flex items-center justify-center p-5">
        {url ? <img src={url} className="max-h-full max-w-full rounded-2xl shadow-2xl" alt="share preview" data-testid="share-preview" data-style={style} data-bg={bg} data-fmt-shown={fmt} /> : <div className="text-slate-400 text-sm">生成中…</div>}
      </div>
      <div className="bg-[#11151b] rounded-t-3xl p-4 safe-b space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex gap-2">
          <div className="flex flex-1 p-1 rounded-xl bg-white/5 border border-white/10">
            {([['geo', '线路图'], ['photo', '照片']] as [Style, string][]).map(([s, t]) => (
              <button key={s} className={seg(style === s)} onClick={() => setStyle(s)} data-style-btn={s}>{t}</button>
            ))}
          </div>
          {style === 'geo' && (
            <div className="flex flex-1 p-1 rounded-xl bg-white/5 border border-white/10">
              {([['charcoal', '深色'], ['paper', '浅色']] as [Bg, string][]).map(([b, t]) => (
                <button key={b} className={seg(bg === b)} onClick={() => pickBg(b)} data-bg-btn={b}>
                  <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-[-1px] border border-white/30" style={{ background: b === 'charcoal' ? '#16181B' : '#EEEBE4' }} />{t}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-2">
          {(['4:5', '9:16'] as ShareFormat[]).map((f) => (
            <button key={f} className={`chip flex-1 !py-2 ${fmt === f ? 'chip-on' : ''}`} onClick={() => setFmt(f)} data-fmt={f}>
              {f === '4:5' ? '4:5 朋友圈 / 小红书' : '9:16 Story'}
            </button>
          ))}
        </div>
        <button className="btn-primary w-full !py-3.5 text-base" onClick={go} disabled={!url} data-testid="share-go">分享 / 保存图片</button>
        {msg && <p className="text-center text-xs text-emerald-300">{msg}</p>}
      </div>
    </div>
  )
}
