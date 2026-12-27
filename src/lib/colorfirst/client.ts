import { db } from '../db'
import { COLORFIRST_V, type ImageEvidence } from './types'

let worker: Worker | undefined
let req = 0
const pending = new Map<number, { resolve: (value: ImageEvidence) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>()
const inflight = new Map<string, Promise<ImageEvidence>>()
function failAll(reason: string) {
  worker?.terminate(); worker = undefined
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(reason)) }
  pending.clear()
}
async function infer(blob: Blob, id: string): Promise<ImageEvidence> {
  if (!worker) {
    worker = new Worker(new URL('../../workers/form.worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = e => failAll(e.message || 'Form worker failed')
    worker.onmessage = e => {
      const p = pending.get(e.data.reqId)
      if (!p) return
      clearTimeout(p.timer); pending.delete(e.data.reqId)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.result)
    }
  }
  return new Promise((resolve, reject) => {
    const reqId = ++req
    pending.set(reqId, { resolve, reject, timer: setTimeout(() => failAll('Form analysis timed out; original style remains available'), 120000) })
    worker!.postMessage({ reqId, blob, id })
  })
}
/** Image bytes + model revision, independent of route colour and mutable titles. */
export async function evidenceFor(blob: Blob): Promise<ImageEvidence> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  const id = `cf${COLORFIRST_V}:` + [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('')
  const old = await db.formEvidence.get(id)
  if (old?.v === COLORFIRST_V) return old
  const active = inflight.get(id)
  if (active) return active
  const promise = infer(blob, id).then(async e => {
    // An incomplete result remains usable in-memory but is retried next time.
    if (!e.warnings.length) await db.formEvidence.put(e)
    return e
  })
  inflight.set(id, promise)
  try { return await promise } finally { inflight.delete(id) }
}
