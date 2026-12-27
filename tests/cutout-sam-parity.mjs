import assert from 'node:assert/strict'
import fs from 'node:fs'
import { InferenceSession, Tensor } from 'onnxruntime-node'
const cache=process.env.BOULDER_MODEL_CACHE??'/tmp/boulder-model-cache'
const original=await InferenceSession.create(cache+'/prompt_encoder_mask_decoder_quantized.onnx')
const patched=await InferenceSession.create('public/models/slimsam-box-decoder.onnx')
const inputs={image_embeddings:new Tensor('float32',Float32Array.from({length:256*64*64},(_,i)=>Math.sin(i*.731)*.1),[1,256,64,64]),
 image_positional_embeddings:new Tensor('float32',Float32Array.from({length:256*64*64},(_,i)=>Math.cos(i*.117)*.1),[1,256,64,64]),
 input_points:new Tensor('float32',new Float32Array([320,400,250,200,540,600]),[1,1,3,2]),
 input_labels:new Tensor('int64',new BigInt64Array([1n,0n,-1n]),[1,1,3])}
try{
 const a=await original.run(inputs),b=await patched.run(inputs)
 for(const key of ['pred_masks','iou_scores'])assert.deepEqual(a[key].data,b[key].data,`${key}: legacy point prompts exactly unchanged`)
 inputs.input_labels=new Tensor('int64',new BigInt64Array([1n,2n,3n]),[1,1,3])
 const oldBox=await original.run(inputs),newBox=await patched.run(inputs)
 let delta=0
 for(let i=0;i<oldBox.pred_masks.data.length;i++)delta+=Math.abs(oldBox.pred_masks.data[i]-newBox.pred_masks.data[i])
 assert(delta>1,'corner labels must activate original pretrained box embeddings')
 fs.writeFileSync('cutout/sam-parity.json',JSON.stringify({pointPromptsBitExact:true,boxLabelsActivateEmbeddings:true,boxMaskMeanAbsoluteChange:delta/oldBox.pred_masks.data.length},null,2))
 console.log('SlimSAM legacy point-prompt parity passed; box embeddings active.')
}finally{await original.release();await patched.release()}
