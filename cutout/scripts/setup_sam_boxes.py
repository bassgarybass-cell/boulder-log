"""Restore box-corner embeddings omitted by the point-only Xenova SlimSAM export.
No training, pruning, or changes to original quantized weights. Point-only output
is exactly preserved. Requires numpy, onnx, safetensors in a local tooling venv.
"""
import argparse, hashlib, json, urllib.request, shutil
from pathlib import Path
import numpy as np
import onnx
from onnx import helper, numpy_helper
from safetensors.numpy import load_file

ROOT=Path(__file__).resolve().parents[2]
CACHE=ROOT/'.cutout-cache'
DECODER_SHA='cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2'
REV='72a5ae6ca4d1da579a001f6f008b6fb949282c10'
XREV='5850ab45f587c112167512ffef949107115e26a0'
parser=argparse.ArgumentParser();parser.add_argument('--sam-cache',type=Path,default=CACHE/'sam');args=parser.parse_args()
CACHE.mkdir(exist_ok=True);args.sam_cache.mkdir(parents=True,exist_ok=True)
def fetch(url,path):
 if not path.exists(): urllib.request.urlretrieve(url,path)
 return path
original=fetch(f'https://huggingface.co/Xenova/slimsam-77-uniform/resolve/{XREV}/onnx/prompt_encoder_mask_decoder_quantized.onnx',args.sam_cache/'prompt_encoder_mask_decoder_quantized.onnx')
assert hashlib.sha256(original.read_bytes()).hexdigest()==DECODER_SHA
weights=fetch(f'https://huggingface.co/nielsr/slimsam-77-uniform/resolve/{REV}/model.safetensors',CACHE/'slimsam.safetensors')
assert hashlib.sha256(weights.read_bytes()).hexdigest()=='b0ee221e3d33935807a820c157fec81a537b3b9979edc88b148a8dae8bbdd5d2'
state=load_file(str(weights));model=onnx.load(str(original))
initializers={v.name:numpy_helper.to_array(v) for v in model.graph.initializer}
for label,key in [(0,'onnx::Add_1927'),(1,'onnx::Add_1929')]:
 assert np.array_equal(initializers[key].reshape(-1),state[f'prompt_encoder.point_embed.{label}.weight'].reshape(-1)), 'pretrained prompt encoder identity'
# The original export adds label 0/1 embeddings, but treats 2/3 as bare position
# embeddings. Insert the original learned corner embeddings after that logic.
old='/prompt_encoder/Where_3_output_0';current=old;extra=[]
for label in [2,3]:
 prefix=f'cutout_box{label}'
 model.graph.initializer.extend([
  numpy_helper.from_array(state[f'prompt_encoder.point_embed.{label}.weight'].reshape(1,1,1,256),prefix+'_weight'),
  numpy_helper.from_array(np.array(label,dtype=np.float32),prefix+'_label')])
 extra.extend([
  helper.make_node('Equal',['/prompt_encoder/Unsqueeze_5_output_0',prefix+'_label'],[prefix+'_equal'],name=prefix+'_equal'),
  helper.make_node('Add',[current,prefix+'_weight'],[prefix+'_added'],name=prefix+'_add'),
  helper.make_node('Where',[prefix+'_equal',prefix+'_added',current],[prefix+'_out'],name=prefix+'_where')])
 current=prefix+'_out'
nodes=[]
for node in model.graph.node:
 for i,name in enumerate(node.input):
  if name==old: node.input[i]=current
 nodes.append(node)
 if old in node.output: nodes.extend(extra)
del model.graph.node[:];model.graph.node.extend(nodes)
onnx.checker.check_model(model)
out=ROOT/'public/models/slimsam-box-decoder.onnx';out.parent.mkdir(exist_ok=True,parents=True);onnx.save(model,str(out))
shutil.copyfile(ROOT/'src/lib/cutout/SLIMSAM-LICENSE.txt',out.parent/'slimsam-box-LICENSE.txt')
manifest={'sourceDecoderSha256':DECODER_SHA,'sourceRevision':XREV,'cornerWeightsRevision':REV,
 'cornerWeightsFileSha256':hashlib.sha256(weights.read_bytes()).hexdigest(),
 'outputSha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size,
 'license':'Apache-2.0','trained':False,'change':'two original corner embeddings and six ONNX nodes; point-only graph numerically unchanged; original no-point padding retained'}
(ROOT/'cutout/sam-box-export.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps(manifest,indent=2))
