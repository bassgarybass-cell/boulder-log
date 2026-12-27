"""Fixed-shape official forward pass; focal/shift recovery stays outside ONNX."""
import sys,time,json
from common import OUT,revision,image
import torch,onnx,cv2,numpy as np
sys.path.insert(0,str(OUT/"vendor/MoGe"))
from moge.model.v2 import MoGeModel
torch.set_num_threads(6)
model=MoGeModel.from_pretrained("Ruicheng/moge-2-vits-normal",revision=revision("Ruicheng/moge-2-vits-normal")).cpu().eval()
model.onnx_compatible_mode=True
class Fixed(torch.nn.Module):
    def __init__(self,model):
        super().__init__();self.model=model
    def forward(self,x):
        out=self.model(x,1200)
        return out["points"],out["normal"],out["mask"],out["metric_scale"]
path=OUT/"models/browser/moge-small.onnx"
start=time.perf_counter()
with torch.inference_mode():
    torch.onnx.export(Fixed(model),torch.rand(1,3,384,512),str(path),
                      input_names=["image"],output_names=["points","normal","mask","metric_scale"],
                      opset_version=17,dynamo=False)
onnx.checker.check_model(str(path))
im=cv2.resize(np.asarray(image("wall-banana")),(512,384),interpolation=cv2.INTER_LINEAR)
x=torch.from_numpy(im.astype("float32")/255).permute(2,0,1)[None]
x.numpy().tofile(OUT/"models/browser/moge-input.f32")
with torch.inference_mode(): reference=Fixed(model)(x)[1].numpy()
reference.tofile(OUT/"models/browser/moge-reference.f32")
(OUT/"moge-export.json").write_text(json.dumps({"shape":[1,3,384,512],"tokens":1200,"bytes":path.stat().st_size,
    "seconds":time.perf_counter()-start,"outputs":["affine points","normal","mask","metric_scale"],
    "note":"Official forward only, fixed shape; input aspect ratio 4:3. Full inference used 1800 tokens."},indent=2))
print(path,path.stat().st_size,flush=True)
