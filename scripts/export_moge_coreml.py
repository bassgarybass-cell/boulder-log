"""Attempt an actual static FP16 mobile export, retaining forward-only semantics."""
import json
import sys
import time
import types
from common import ROOT
import torch
import numpy as np
import coremltools as ct
# coremltools 9.0 / NumPy 2.4 scalar-cast compatibility:
# https://github.com/apple/coremltools/issues/2633
# Narrow in-process fix; upstream source files are not edited.
from coremltools.converters.mil.frontend.torch import ops as torch_ops
_original_cast=torch_ops._cast
def _scalar_cast(context,node,dtype,dtype_name):
    x=torch_ops._get_inputs(context,node,expected=1)[0]
    if x.can_be_folded_to_const() and np.asarray(x.val).size==1:
        context.add(torch_ops.mb.const(val=dtype(np.asarray(x.val).item()),name=node.name),node.name)
    else:
        _original_cast(context,node,dtype,dtype_name)
torch_ops._cast=_scalar_cast
sys.path[:0]=[str(ROOT/"sources/MoGe"),str(ROOT/"sources/utils3d-moge")]
from moge.model.v2 import MoGeModel

torch.set_num_threads(8)
class Forward(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.model=MoGeModel.from_pretrained(ROOT/".cache/models/moge-2-vits-normal.pt").eval()
    def forward(self,image):
        d=self.model(image,num_tokens=1024)
        return d["points"],d["normal"],d["mask"],d["metric_scale"]

start=time.perf_counter()
folder=ROOT/".cache/models/coreml"
folder.mkdir(parents=True,exist_ok=True)
status=ROOT/"research/moge-coreml-export.json"
try:
    model=Forward().eval()
    torch.manual_seed(23)
    sample=torch.rand(1,3,448,448)
    with torch.inference_mode():
        original=model(sample)
        backbone=model.model.encoder.backbone
        baked=backbone.interpolate_pos_encoding(torch.zeros(1,1025,384),448,448).detach()
        backbone.register_buffer("static_pos_embed",baked)
        def fixed_position(self,x,h,w):
            return self.static_pos_embed.to(x.dtype)
        backbone.interpolate_pos_encoding=types.MethodType(fixed_position,backbone)
        # At 448x448 / 1024 tokens this resize is exactly identity.
        model.model.encoder.onnx_compatible_mode=True
        import moge.model.v2 as v2_module
        original_uv=v2_module.normalized_view_plane_uv
        baked_uv={32*2**level:original_uv(width=32*2**level,height=32*2**level,
                    aspect_ratio=1.,dtype=torch.float32,device="cpu") for level in range(5)}
        def fixed_uv(width,height,aspect_ratio,dtype,device):
            return baked_uv[int(width)].to(device=device,dtype=dtype)
        v2_module.normalized_view_plane_uv=fixed_uv
        modified=model(sample)
        rewrite_max_error=max(float((x-y).abs().max()) for x,y in zip(original,modified))
        assert rewrite_max_error<1e-4, rewrite_max_error
    with torch.inference_mode():
        traced=torch.jit.trace(model,sample,check_trace=False)
    converted=ct.convert(traced,inputs=[ct.TensorType(name="image",shape=sample.shape)],
        outputs=[ct.TensorType(name=x) for x in ["points","normal","mask","metric_scale"]],
        minimum_deployment_target=ct.target.iOS17,convert_to="mlprogram",
        compute_precision=ct.precision.FLOAT16)
    package=folder/"MoGeSmallForwardFP16.mlpackage"
    converted.save(str(package))
    rec=dict(success=True,seconds=time.perf_counter()-start,
             bytes=sum(p.stat().st_size for p in package.rglob("*") if p.is_file()),
             input_shape=list(sample.shape),tokens=1024,
             static_rewrite_max_error=rewrite_max_error,
             limitation="Forward only. Focal/shift recovery and reprojection are separate.")
except Exception as e:
    rec=dict(success=False,seconds=time.perf_counter()-start,error=repr(e))
status.write_text(json.dumps(rec,indent=2))
print(json.dumps(rec),flush=True)
if not rec["success"]:
    raise SystemExit(1)
