import { mark } from './util'
import type { MaskPrompt, MaskResult } from './cutout/types'

export type SamState =
  | { phase: 'idle' }
  | { phase: 'loading'; loaded: number; total: number }
  | { phase: 'ready' }
  | { phase: 'error'; message: string }

type Listener = (s: SamState) => void

class SamClient {
  private worker: Worker | null = null
  state: SamState = { phase: 'idle' }
  private listeners = new Set<Listener>()
  private reqId = 0
  private pending = new Map<number, (r: any) => void>()
  private embedWait = new Map<string, { res: (ms: number) => void; rej: (e: Error) => void }[]>()
  embeddedKey = ''
  private readyWait: { res: () => void; rej: (e: Error) => void }[] = []
  private loadStart = 0

  subscribe(l: Listener) {
    this.listeners.add(l)
    l(this.state)
    return () => void this.listeners.delete(l)
  }
  private set(s: SamState) {
    this.state = s
    this.listeners.forEach((l) => l(s))
  }

  private ensureWorker() {
    if (this.worker) return this.worker
    const w = new Worker(new URL('../workers/sam.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e) => this.onMsg(e.data)
    w.onerror = (e) => {
      this.set({ phase: 'error', message: e.message || '模型加载失败' })
      this.readyWait.forEach((p) => p.rej(new Error(e.message)))
      this.readyWait = []
    }
    this.worker = w
    return w
  }

  private onMsg(m: any) {
    switch (m.type) {
      case 'progress':
        this.set({ phase: 'loading', loaded: m.loaded, total: m.total })
        break
      case 'ready':
        mark('sam.load', performance.now() - this.loadStart)
        console.info('[sam] crossOriginIsolated in worker:', m.crossOriginIsolated)
        this.set({ phase: 'ready' })
        this.readyWait.forEach((p) => p.res())
        this.readyWait = []
        break
      case 'embedded': {
        if (!m.cached) mark('sam.embed', m.ms)
        this.embeddedKey = m.key
        this.embedWait.get(m.key)?.forEach((p) => p.res(m.ms))
        this.embedWait.delete(m.key)
        break
      }
      case 'mask':
      case 'segment':
        mark('sam.decode', m.ms)
        this.pending.get(m.reqId)?.(m)
        this.pending.delete(m.reqId)
        break
      case 'error':
        if (m.reqId != null && this.pending.has(m.reqId)) {
          this.pending.get(m.reqId)!({ pts: null, error: m.message })
          this.pending.delete(m.reqId)
        } else if (m.key && this.embedWait.has(m.key)) {
          this.embedWait.get(m.key)!.forEach((p) => p.rej(new Error(m.message)))
          this.embedWait.delete(m.key)
        } else {
          this.set({ phase: 'error', message: m.message })
          this.readyWait.forEach((p) => p.rej(new Error(m.message)))
          this.readyWait = []
        }
    }
  }

  /** Start downloading the model (no-op if already started). */
  load(): Promise<void> {
    if (this.state.phase === 'ready') return Promise.resolve()
    const p = new Promise<void>((res, rej) => this.readyWait.push({ res, rej }))
    if (this.state.phase === 'idle' || this.state.phase === 'error') {
      this.loadStart = performance.now()
      this.set({ phase: 'loading', loaded: 0, total: 0 })
      this.ensureWorker().postMessage({ type: 'load' })
    }
    return p
  }

  embed(key: string, blob: Blob): Promise<number> {
    if (this.embeddedKey === key) return Promise.resolve(0)
    const p = new Promise<number>((res, rej) => {
      const arr = this.embedWait.get(key) ?? []
      arr.push({ res, rej })
      this.embedWait.set(key, arr)
    })
    this.ensureWorker().postMessage({ type: 'embed', key, blob })
    return p
  }

  /** x,y normalised 0..1 on the embedded image. Returns normalised polygon or null. */
  segment(x: number, y: number): Promise<{ pts: [number, number][] | null; ms?: number; score?: number }> {
    const reqId = ++this.reqId
    return new Promise((res) => {
      this.pending.set(reqId, res)
      this.ensureWorker().postMessage({ type: 'segment', reqId, x, y })
    })
  }

  /** every multimask candidate for a click: [{pts (normalised), areaFrac, score}] */
  segmentAll(x: number, y: number): Promise<{ cands?: { pts: [number, number][]; areaFrac: number; score: number }[]; ms?: number }> {
    const reqId = ++this.reqId
    return new Promise((res) => {
      this.pending.set(reqId, res)
      this.ensureWorker().postMessage({ type: 'segmentAll', reqId, x, y })
    })
  }

  /** Atomic crop embedding + prompting; does not replace the editor's wall embedding. */
  async segmentCrop(blob: Blob, prompt: MaskPrompt): Promise<MaskResult> {
    await this.load()
    const reqId = ++this.reqId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(reqId); reject(new Error('Crop segmentation timed out')) }, 120000)
      this.pending.set(reqId, result => {
        clearTimeout(timer)
        if (result.error) reject(new Error(result.error))
        else resolve(result)
      })
      this.ensureWorker().postMessage({ type: 'cropMask', reqId, blob, prompt })
    })
  }
}

export const sam = new SamClient()
