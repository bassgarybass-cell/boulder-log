from common import OUT
from huggingface_hub import snapshot_download
snapshot_download("onnx-community/depth-anything-v2-small",
    revision="4472b7362082ad9968fee890ca0f1e5aca36b93d",
    local_dir=OUT/"models/browser/onnx-community/depth-anything-v2-small",
    allow_patterns=["config.json","preprocessor_config.json","onnx/model_quantized.onnx","onnx/model_fp16.onnx"])
