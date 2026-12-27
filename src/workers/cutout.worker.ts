import { buildLayers, type LayerInput } from '../lib/cutout/layers'
self.onmessage=(e:MessageEvent<{id:number;input:LayerInput}>)=>{
  try {
    const result=buildLayers(e.data.input)
    self.postMessage({id:e.data.id,result},{transfer:[result.holds.buffer,result.volumes.buffer,result.alpha.buffer]})
  } catch(error) {self.postMessage({id:e.data.id,error:String(error)})}
}
