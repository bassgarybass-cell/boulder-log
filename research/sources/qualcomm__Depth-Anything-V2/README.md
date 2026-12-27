---
library_name: pytorch
license: mit
tags:
- android
pipeline_tag: depth-estimation

---

![](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/web-assets/model_demo.png)

# Depth-Anything-V2: Optimized for Qualcomm Devices

Depth Anything is designed for estimating depth at each point in an image.

This is based on the implementation of Depth-Anything-V2 found [here](https://github.com/huggingface/transformers/tree/main/src/transformers/models/depth_anything).
This repository contains pre-exported model files optimized for Qualcomm® devices. You can use the [Qualcomm® AI Hub Models](https://github.com/qualcomm/ai-hub-models/blob/v0.64.0/src/qai_hub_models/models/depth_anything_v2) library to export with custom configurations. More details on model performance across various devices, can be found [here](#performance-summary).

Qualcomm AI Hub Models uses [Qualcomm AI Hub Workbench](https://workbench.aihub.qualcomm.com) to compile, profile, and evaluate this model. [Sign up](https://myaccount.qualcomm.com/signup) to run these models on a hosted Qualcomm® device.

## Getting Started
There are two ways to deploy this model on your device:

### Option 1: Download Pre-Exported Models

Below are pre-exported model assets ready for deployment.

| Runtime | Precision | Chipset | SDK Versions | Download |
|---|---|---|---|---|
| ONNX | float | Universal | QAIRT 2.50, ONNX Runtime 1.30.0 | [Download](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/releases/v0.64.0/depth_anything_v2-onnx-float.zip)
| ONNX | w8a16 | Universal | QAIRT 2.50, ONNX Runtime 1.30.0 | [Download](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/releases/v0.64.0/depth_anything_v2-onnx-w8a16.zip)
| QNN_DLC | float | Universal | QAIRT 2.50 | [Download](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/releases/v0.64.0/depth_anything_v2-qnn_dlc-float.zip)
| QNN_DLC | w8a16 | Universal | QAIRT 2.50 | [Download](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/releases/v0.64.0/depth_anything_v2-qnn_dlc-w8a16.zip)
| TFLITE | float | Universal | QAIRT 2.50 | [Download](https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/depth_anything_v2/releases/v0.64.0/depth_anything_v2-tflite-float.zip)

For more device-specific assets and performance metrics, visit **[Depth-Anything-V2 on Qualcomm® AI Hub](https://aihub.qualcomm.com/models/depth_anything_v2)**.


### Option 2: Export with Custom Configurations

Use the [Qualcomm® AI Hub Models](https://github.com/qualcomm/ai-hub-models/blob/v0.64.0/src/qai_hub_models/models/depth_anything_v2) Python library to compile and export the model with your own:
- Custom weights (e.g., fine-tuned checkpoints)
- Custom input shapes
- Target device and runtime configurations

This option is ideal if you need to customize the model beyond the default configuration provided here.

See our repository for [Depth-Anything-V2 on GitHub](https://github.com/qualcomm/ai-hub-models/blob/v0.64.0/src/qai_hub_models/models/depth_anything_v2) for usage instructions.

## Model Details

**Model Type:** Model_use_case.depth_estimation

**Model Stats:**
- Input resolution: 518x518
- Model checkpoint: DepthAnything_V2_Small
- Model size (float): 94.3 MB
- Number of parameters: 24.7M

## Performance Summary
| Model | Runtime | Precision | Chipset | Inference Time (ms) | Peak Memory Range (MB) | Primary Compute Unit
|---|---|---|---|---|---|---
| Depth-Anything-V2 | ONNX | float | Snapdragon® 8 Elite Gen 5 For Galaxy Mobile | 23.061 ms | 2 - 385 MB | NPU
| Depth-Anything-V2 | ONNX | float | Snapdragon® 8 Elite For Galaxy Mobile | 25.799 ms | 2 - 375 MB | NPU
| Depth-Anything-V2 | ONNX | float | Snapdragon® X2 Elite | 20.348 ms | 5 - 5 MB | NPU
| Depth-Anything-V2 | ONNX | float | Snapdragon® X Elite | 47.567 ms | 48 - 48 MB | NPU
| Depth-Anything-V2 | ONNX | float | Snapdragon® 8 Gen 3 Mobile | 34.164 ms | 0 - 490 MB | NPU
| Depth-Anything-V2 | ONNX | float | Snapdragon® 8 Gen 1 Mobile | 71.72 ms | 0 - 502 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® Dragonwing™ IQ-8275 | 52.848 ms | 3 - 10 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® Dragonwing™ QCS8550 (Proxy) | 46.692 ms | 4 - 7 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® QCS8450 | 71.72 ms | 0 - 502 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® Dragonwing™ IQ-9075 | 52.242 ms | 3 - 9 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® Dragonwing™ IQ-X7181 | 47.567 ms | 48 - 48 MB | NPU
| Depth-Anything-V2 | ONNX | float | Qualcomm® Dragonwing™ Q-8750 | 25.799 ms | 2 - 375 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® 8 Elite Gen 5 For Galaxy Mobile | 11.919 ms | 1 - 421 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® 8 Elite For Galaxy Mobile | 14.42 ms | 2 - 412 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® X2 Elite | 11.381 ms | 4 - 4 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® X Elite | 26.798 ms | 27 - 27 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® 8 Gen 3 Mobile | 19.293 ms | 3 - 512 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® 8 Gen 1 Mobile | 33.528 ms | 3 - 515 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ QCS6490 | 85.561 ms | 2 - 5 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ IQ-8275 | 25.144 ms | 2 - 6 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ QCS8550 (Proxy) | 26.726 ms | 0 - 34 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® QCS8450 | 33.528 ms | 3 - 515 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ IQ-9075 | 27.322 ms | 2 - 5 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ IQ-X7181 | 26.798 ms | 27 - 27 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ Q-6690 | 211.465 ms | 0 - 532 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ Q-7790 | 34.111 ms | 3 - 462 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Qualcomm® Dragonwing™ Q-8750 | 14.42 ms | 2 - 412 MB | NPU
| Depth-Anything-V2 | ONNX | w8a16 | Snapdragon® 7 Gen 4 Mobile | 34.111 ms | 3 - 462 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® 8 Elite Gen 5 For Galaxy Mobile | 16.732 ms | 3 - 371 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® 8 Elite For Galaxy Mobile | 21.464 ms | 0 - 355 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® X2 Elite | 20.743 ms | 3 - 3 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® X Elite | 45.041 ms | 3 - 3 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® 8 Gen 3 Mobile | 30.772 ms | 3 - 467 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Snapdragon® 8 Gen 1 Mobile | 66.405 ms | 3 - 467 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® Dragonwing™ IQ-8275 | 48.071 ms | 3 - 10 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® Dragonwing™ QCS8550 (Proxy) | 43.488 ms | 3 - 159 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® QCS8450 | 66.405 ms | 3 - 467 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® Dragonwing™ IQ-9075 | 48.545 ms | 3 - 9 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® Dragonwing™ IQ-X7181 | 45.041 ms | 3 - 3 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® Dragonwing™ Q-8750 | 21.464 ms | 0 - 355 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® SA7255P | 124.242 ms | 0 - 352 MB | NPU
| Depth-Anything-V2 | QNN_DLC | float | Qualcomm® SA8295P | 69.92 ms | 0 - 352 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® 8 Elite Gen 5 For Galaxy Mobile | 13.391 ms | 2 - 402 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® 8 Elite For Galaxy Mobile | 15.138 ms | 2 - 392 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® X2 Elite | 13.807 ms | 2 - 2 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® X Elite | 31.196 ms | 2 - 2 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® 8 Gen 3 Mobile | 22.348 ms | 0 - 479 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ IQ-8275 | 29.981 ms | 2 - 7 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ QCS8550 (Proxy) | 29.886 ms | 2 - 4 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® SA8650P | 140.741 ms | 2 - 2002 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® SA8255P | 140.741 ms | 2 - 2002 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ IQ-9075 | 31.271 ms | 1 - 5 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ IQ-X7181 | 31.196 ms | 2 - 2 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ Q-6690 | 300.713 ms | 2 - 504 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ Q-7790 | 46.609 ms | 2 - 440 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® Dragonwing™ Q-8750 | 15.138 ms | 2 - 392 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Qualcomm® SA7255P | 62.347 ms | 2 - 389 MB | NPU
| Depth-Anything-V2 | QNN_DLC | w8a16 | Snapdragon® 7 Gen 4 Mobile | 46.609 ms | 2 - 440 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Snapdragon® 8 Elite Gen 5 For Galaxy Mobile | 16.799 ms | 0 - 378 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Snapdragon® 8 Elite For Galaxy Mobile | 21.505 ms | 0 - 365 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Snapdragon® 8 Gen 3 Mobile | 30.652 ms | 0 - 469 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Snapdragon® 8 Gen 1 Mobile | 67.65 ms | 1 - 468 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® Dragonwing™ IQ-8275 | 48.1 ms | 1 - 58 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® Dragonwing™ QCS8550 (Proxy) | 42.815 ms | 1 - 9 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® SA8775P | 48.359 ms | 1 - 361 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® SA8650P | 48.359 ms | 1 - 361 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® SA8255P | 48.359 ms | 1 - 361 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® QCS8450 | 67.65 ms | 1 - 468 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® Dragonwing™ IQ-9075 | 48.713 ms | 1 - 58 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® Dragonwing™ Q-8750 | 21.505 ms | 0 - 365 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® SA7255P | 124.349 ms | 1 - 361 MB | NPU
| Depth-Anything-V2 | TFLITE | float | Qualcomm® SA8295P | 69.934 ms | 1 - 358 MB | NPU

## License
* The license for the original implementation of Depth-Anything-V2 can be found
  [here](https://github.com/huggingface/transformers/blob/main/LICENSE).

## References
* [Depth Anything V2](https://arxiv.org/abs/2406.09414)
* [Source Model Implementation](https://github.com/huggingface/transformers/tree/main/src/transformers/models/depth_anything)

## Community
* Join [our AI Hub Slack community](https://aihub.qualcomm.com/community/slack) to collaborate, post questions and learn more about on-device AI.
* For questions or feedback please [reach out to us](mailto:ai-hub-support@qti.qualcomm.com).
