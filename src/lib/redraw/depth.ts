import type { ImageEvidence } from '../colorfirst/types'
let worker:Worker|undefined,id=0
const pending=new Map<number,{resolve:(v:ImageEvidence)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>()
/** Existing DA2 Small q8, depth only; no line model or alternate precision load. */
export function redrawDepth(blob:Blob):Promise<ImageEvidence> {
  if(!worker) {
    worker=new Worker(new URL('../../workers/form.worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=e=>{const p=pending.get(e.data.reqId);if(!p)return;clearTimeout(p.timer);pending.delete(e.data.reqId);if(e.data.error)p.reject(new Error(e.data.error));else p.resolve(e.data.result)}
    worker.onerror=e=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error(e.message))}pending.clear();worker?.terminate();worker=undefined}
  }
  return new Promise((resolve,reject)=>{
    const reqId=++id,timer=setTimeout(()=>{pending.delete(reqId);reject(new Error('Optional depth vote timed out'))},90000)
    pending.set(reqId,{resolve,reject,timer});worker!.postMessage({reqId,blob,id:'redraw-depth',depthOnly:true})
  })
}
