import type { LayerInput, LayerOutput } from './layers'
let worker:Worker|undefined,serial=0
const pending=new Map<number,{resolve:(v:LayerOutput)=>void;reject:(e:Error)=>void}>()
export function layersInWorker(input:LayerInput):Promise<LayerOutput> {
  if(!worker) {
    worker=new Worker(new URL('../../workers/cutout.worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=({data})=>{
      const request=pending.get(data.id);pending.delete(data.id)
      if(data.error)request?.reject(new Error(data.error));else request?.resolve(data.result)
    }
    worker.onerror=e=>{
      for(const p of pending.values())p.reject(new Error(e.message||'Cutout cleanup failed'))
      pending.clear();worker?.terminate();worker=undefined
    }
  }
  return new Promise((resolve,reject)=>{
    const id=++serial;pending.set(id,{resolve,reject})
    // Keep the cached photograph/masks alive for other colours.
    worker!.postMessage({id,input})
  })
}
