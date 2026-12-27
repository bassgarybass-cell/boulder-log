# 抱石日志：「精准抠图」方向调研报告

调研时间：2026-10-21（悉尼时间，UTC+11）。星标数、许可证和更新时间都是当天通过 GitHub API / Hugging Face API 实时查到的。模型大小取自 HF 上的实际文件大小。查不到或没核实的地方会标「未核实」。

## 0. 结论先说

1. **没有现成项目能直接满足要求**，也就是「按颜色挑出一条线路 → 每个岩点和 volume 精准抠图 → 干净合成」。攀岩领域的开源项目都停留在检测框或粗糙的 mask（Mask R-CNN / YOLO）。路线分组几乎都是简单的 HSV 颜色分桶，也没有任何项目做 matting 级别的边缘。
2. **可以直接拿来组合的成熟零件已经够了**，而且都允许商用：
   - SlimSAM / MobileSAM / EfficientSAM-Ti / Light HQ-SAM（Apache-2.0）负责出 mask；
   - Guided Filter + PyMatting 的前景色估计（MIT / Apache 里的经典算法）负责把边缘做顺；
   - ViTMatte-S（Apache 权重）作为高质量边缘的备选。
3. **推荐先走方案 A**：不训练新模型，直接复用已有的颜色归属和 SlimSAM，加上经典的 matting 后处理。新增模型 0 MB。
   方案 B（微调一个岩点/volume 实例分割小模型）作为第二阶段，用来解决「漏点 / 假点」。
4. **需要避开的许可证**：
   - RMBG-1.4 / 2.0：非商用；
   - EdgeSAM：S-Lab 非商用；
   - Ultralytics YOLO / YOLOE：AGPL-3.0；
   - compphoto/Intrinsic：仅限学术；
   - xiaoxiae 和 tillwf 的代码：GPL-3.0。

---

## 1. 攀岩专用项目和数据集

| 项目 | 链接 | 做什么 | 成熟度 | 许可证 | 是否标注 volume | 对我们的价值 |
|---|---|---|---|---|---|---|
| ClimbNet | https://github.com/cydivision/climbnet | Detectron2 Mask R-CNN，做岩点和 volume 实例分割，权重放在 Google Drive | 51★，最后推送 2020-05，已停更 | 仓库 LICENSE 是 Apache-2.0（API 显示 NOASSERTION，但 LICENSE 正文是 Apache 2.0） | 有：7307 个 hold、520 个 volume，共 210 张图 | 数据规模小，作者自己说图片多来自网络（**图片版权存疑**）。R50 Mask R-CNN 太大，不适合手机。只能当参考或预训练数据 |
| BoulderNet | https://github.com/Veluchs/BoulderNet | Mask R-CNN 做岩点分割 | 1★，2024-03，未完成 | 无 LICENSE（**默认保留所有权利，不能用**） | 有 volume 类，但训练时没用；17 张图，2966 个 hold，80 个 volume | 只能参考，数据集还没公开 |
| Indoor Climbing Hold and Route Segmentation（海德堡大学课程项目） | https://github.com/xiaoxiae/Indoor-Climbing-Hold-and-Route-Segmentation | 岩点分割 + 按颜色分路线，学习方法和非学习方法都做了对比 | 33★，2023-03 | 代码 GPL-3.0（不能混进闭源 App）。数据集 CC BY-SA 4.0（Kaggle：https://www.kaggle.com/datasets/tomasslama/indoor-climbing-gym-hold-segmentation） | 带路线 ID 标注（15 张 bh 图里 8 张有路线标注），volume 未核实 | 结论值得参考：「学习方法远好于传统方法，但需要标注数据」。数据量很小 |
| climbing-holds-pathway-extractor | https://github.com/tillwf/climbing-holds-pathway-extractor | HSV 颜色过滤 + Canny/HED 去背景，按颜色提取线路 | 3★，GPL-3.0 | GPL-3.0 | 无 | 思路和我们现有的颜色优先一致，而且更粗糙，没有新东西 |
| RCRI（哥大课程项目） | https://github.com/RexZheng-coder/Real-Time-Rock-Climbing-Route-Identification-and-Difficulty-Estimation-on-the-Edge-Devices | 3 个 YOLOv8 检测器（hold / 类型 / volume）+ HSV 颜色分路线，跑在 Jetson Nano 上 | 1★，2026-05 | 仓库没写 LICENSE，用的是 Ultralytics（AGPL） | 只有检测框，有 volume 类 | 证明「检测 + 颜色分组」在边缘设备上可行，但只有框、没有 mask，帮不上抠图 |
| climBright | https://github.com/sawyerdyck/climBright | YOLOv8 检测 + ConvNeXt 分类岩点类型 | 2★，GPL-2.0 | GPL-2.0 | — | 无关 |
| yg-gulbi/climbing-hold-segmentation | 搜索结果里出现过，但 **现在返回 404**（可能已删除或改成私有） | YOLO26n-seg + Expo App | — | — | — | 不能用 |

**数据集（Roboflow Universe）**

| 数据集 | 链接 | 规模 | 类别 | 许可证 |
|---|---|---|---|---|
| climbtag Climbing Hold Detection（实例分割） | https://universe.roboflow.com/climbtag/climbing-hold-detection-7uehq | 页面显示 1.9k 张源图；最新版本 v29 增强后 4931 张；更新到 2026-03；模型 mAP50 91.3% | hold、volume（2 类） | **未核实**（页面没抓到许可证字段，Roboflow 的 403 挡住了 curl） |
| Blackcreed Climbing Holds and Volumes（只有检测框） | https://universe.roboflow.com/blackcreed-xpgxh/climbing-holds-and-volumes | 1.7k 张 | hold、volume | 未核实 |
| Pwals Bouldering holds（实例分割） | https://universe.roboflow.com/pwals/bouldering-holds-9wavr | 60 张 | 未核实 | 未核实 |
| Climb AI Hold Detector（实例分割） | https://universe.roboflow.com/climb-ai/hold-detector-rnvkl | 47 张 | hold | 未核实 |
| ClimbingHoldDetection（RCRI 用过） | https://universe.roboflow.com/climbing-wall/climbingholddetection | 据 RCRI 的说法有 436 张 | 未核实 | 未核实（链接对 curl 返回 403） |

**论文**
- Eric Liang，*Deep Learning Approaches for Indoor Climbing Hold and Route Segmentation*（SSRN，2026-07）。这是一篇综述，没有新的训练结果。它的结论是：岩点 mask 在受控条件下能做好，但路线分组受数据限制，而且现有工作没有证明能跨岩馆泛化。链接：https://papers.ssrn.com/sol3/Delivery.cfm/7124038.pdf?abstractid=7124038&mirid=1&type=2 （搜索可读，curl 返回 403）
- Rohit Soni，*AI-Driven Route Mapping for Indoor Climbing*（IEEE MedCom 2025）：深度学习分割 + 一种新的聚类方法，用来识别路线。链接：https://doi.org/10.1109/medcom67532.2025.11404880 。代码未公开（未核实）。
- *The Way Up*（arXiv 2505.12854）：研究岩点使用情况的视频数据集，不是分割数据集，跟我们无关。链接：https://arxiv.org/abs/2505.12854

**小结**：攀岩领域没有能直接商用的、高质量的 mask 模型。最大的公开分割数据来自 climbtag，但许可证要先确认。我们现有的「颜色归属」本身就比这些项目的颜色分组更细。

---

## 2. 手机可用的分割 / 交互式 mask 模型

| 模型 | 链接 | 星标 / 维护 | 许可证 | 大小（实测文件） | 端侧格式 | 适合度 |
|---|---|---|---|---|---|---|
| **SlimSAM**（已在代码库里） | https://github.com/czg1225/SlimSAM ；ONNX：https://huggingface.co/Xenova/slimsam-77-uniform | 361★，2025-09 | Apache-2.0 | slimsam-77：编码器 23.3 MB（fp32）、12.2 MB（fp16）、8.9 MB（int8）；解码器 16.6 MB 或 4.9 MB（int8） | ONNX / transformers.js（WebGPU），可以转 Core ML | 最小。小岩点边缘一般，需要配合 matting 后处理 |
| **MobileSAM** | https://github.com/ChaoningZhang/MobileSAM ；权重：https://huggingface.co/dhkim2810/MobileSAM | 5893★，2026-05 | Apache-2.0（仓库）；HF 镜像标的是 MIT | mobile_sam.pt 40.7 MB | ONNX 有官方导出；Core ML 需要自己转 | 成熟，社区大 |
| **Light HQ-SAM**（vit_tiny） | https://github.com/SysCV/sam-hq ；https://huggingface.co/lkeab/hq-sam | 4264★，2025-09 | Apache-2.0 | sam_hq_vit_tiny.pth 42.5 MB | PyTorch，需自己导出 ONNX / Core ML | **专门优化细边缘和小目标的 mask 质量**。编码器沿用 MobileSAM 的 TinyViT，可以直接替换 MobileSAM。推荐评估 |
| **EfficientSAM**（Ti / S） | https://github.com/yformer/EfficientSAM ；https://huggingface.co/yunyangx/EfficientSAM | 2498★，2024-12 | Apache-2.0 | Ti 41.4 MB（整体 ONNX）/ S 106 MB | 有官方 ONNX | 跟 MobileSAM 是同一档 |
| **SAM 2.1 Tiny（Apple Core ML 官方版）** | https://huggingface.co/apple/coreml-sam2.1-tiny ；https://github.com/facebookresearch/sam2 | sam2 有 20027★，2026-05 | Apache-2.0 | FP16：编码器 67.1 + 解码器 10.2 + prompt 2.1 MB，约 79 MB | **Apple 官方 Core ML** | 质量最好，iOS 集成最省事，但体积最大 |
| EfficientViT-SAM（L0） | https://github.com/mit-han-lab/efficientvit ；https://huggingface.co/mit-han-lab/efficientvit-sam | 3372★，2025-09 | Apache-2.0 | L0：编码器 ONNX 123 MB + 解码器 16.5 MB | ONNX、TensorRT | 精度高，但对手机来说偏大 |
| EdgeSAM | https://github.com/chongzhou96/EdgeSAM | 1179★ | **S-Lab License 1.0：非商用** | — | — | **排除** |
| RTMDet-Ins（mmdetection） | https://github.com/open-mmlab/mmdetection | 33000★，最后推送 **2024-08，基本停更** | Apache-2.0 | tiny 版大小未核实 | ONNX（经 mmdeploy） | 如果要训练自己的「岩点/volume 实例分割」，这是**允许商用**的首选架构之一 |
| Ultralytics YOLO-seg（v8/11/26） | https://github.com/ultralytics/ultralytics ；许可证：https://www.ultralytics.com/license | 62676★，非常活跃 | **AGPL-3.0**：闭源商用 App 要买 Enterprise 授权。用它训练出的权重同样受 AGPL 约束 | n-seg 很小（未核实） | Core ML / TFLite 一键导出 | 技术上最省事，**许可证不合适**，除非付费 |
| YOLOE | https://github.com/THU-MIG/yoloe | 2311★ | AGPL-3.0 | — | — | 排除（同上） |
| YOLOX（只做检测） | https://github.com/Megvii-BaseDetection/YOLOX | 10667★ | Apache-2.0 | — | ONNX / TFLite | 如果只需要检测框，再交给 SAM 出 mask，这是允许商用的替代方案 |
| RT-DETR（只做检测） | https://github.com/lyuwenyu/RT-DETR | 5609★，活跃 | Apache-2.0 | — | ONNX | 同上 |

**系统原生（零模型体积，未实测）**
- iOS 17+ Vision `VNGenerateForegroundInstanceMaskRequest`（系统「抠主体」功能）：https://developer.apple.com/documentation/vision/vngenerateforegroundinstancemaskrequest 。它是为「显著主体」设计的，墙上几十个岩点能不能逐个抠出来**还没核实**。可以在原生 App 阶段试一下，作为边缘精修。
- Android ML Kit Subject Segmentation（Beta）：https://developers.google.com/ml-kit/vision/subject-segmentation 。同上，未实测。

---

## 3. Matting / 边缘精修（把锯齿变成平滑的 alpha）

| 方案 | 链接 | 星标 | 许可证 | 大小 | 端侧 | 适合度 |
|---|---|---|---|---|---|---|
| **Guided Filter**（He et al.） | OpenCV ximgproc：https://docs.opencv.org/4.x/da/d17/group__ximgproc__filters.html （opencv_contrib 10219★） | — | Apache-2.0 | 0 MB，纯算法 | 任何平台，几十行代码就能在 JS / Swift 里重写 | **首选**。以原图为引导把二值 mask 变成贴合真实边缘的软 alpha，又快又稳 |
| **PyMatting**（closed-form / KNN / 大核 matting，以及 **fast multi-level foreground estimation**） | https://github.com/pymatting/pymatting ，https://pymatting.github.io/ | 1922★，2026-09 | MIT | 0 MB | 算法可以移植 | 前景色估计能**去掉边缘的墙面色晕**（color decontamination），对合成到新背景很关键 |
| OpenCV alphamat（information-flow matting） | https://docs.opencv.org/4.x/dd/d0e/tutorial_alphamat.html | — | Apache-2.0 | 0 MB | C++ | 质量高，但比 Guided Filter 慢 |
| **ViTMatte-S** | https://github.com/hustvl/ViTMatte ；https://huggingface.co/hustvl/vitmatte-small-composition-1k | 561★，2025-08 | 代码 MIT，HF 权重 Apache-2.0 | 103.3 MB（fp32） | 需要 trimap。没找到官方 ONNX / Core ML，要自己转 | 学术 SOTA 级 trimap matting，用作「高质量模式」或离线基准 |
| Matte-Anything | https://github.com/hustvl/Matte-Anything | 594★，2024-06 | MIT | 依赖 SAM ViT-H + GroundingDINO + ViTMatte，很大 | 不适合 | 思路可以借鉴：SAM mask 自动生成 trimap，再交给 ViTMatte。我们可以用小模型复现这个思路 |
| Matting Anything（MAM） | https://github.com/SHI-Labs/Matting-Anything | 721★，2023-11 停更 | MIT | 依赖 SAM ViT-H | 不适合 | 同上 |
| CascadePSP | https://github.com/hkchengrex/CascadePSP | 885★ | MIT | 未核实 | PyTorch | 无类别限制的分割边界精修，可以当 mask 精修的候选 |
| SegRefiner | https://github.com/MengyuWang826/SegRefiner | 226★ | Apache-2.0 | 未核实 | 基于扩散模型，慢 | 不适合手机 |
| BiRefNet / BiRefNet_lite | https://github.com/ZhengPeng7/BiRefNet ；https://huggingface.co/ZhengPeng7/BiRefNet_lite | 4311★，2026-10 很活跃 | MIT | lite 177.6 MB（ONNX fp16 114.5 MB：https://huggingface.co/onnx-community/BiRefNet_lite-ONNX） | ONNX | 做的是「整图前景/背景」二分，不能按颜色只抠某条线路。只适合单个岩点裁切后的精修，偏大 |
| BEN2 | https://github.com/PramaLLC/BEN2 | 289★ | MIT | 380.6 MB | ONNX | 太大，同上 |
| MODNet | https://github.com/ZHKKKe/MODNet ；ONNX：https://huggingface.co/Xenova/modnet | 4382★ | Apache-2.0（README 写明代码和模型都是） | ONNX 25.9 MB / int8 6.6 MB | ONNX / WebGPU | **只针对人像训练**，不适合岩点 |
| RMBG-1.4 / 2.0 | https://huggingface.co/briaai/RMBG-1.4 ；https://github.com/Bria-AI/RMBG-2.0 | — | **CC BY-NC 4.0 等，非商用**，商用要和 BRIA 签协议 | 1.4：176 MB（int8 44 MB） | ONNX | **排除** |
| rembg（工具包） | https://github.com/danielgatis/rembg | 25136★ | 代码 MIT（各模型许可证要分开看） | — | Python | 只是个壳，底下是 U²-Net、BiRefNet 等通用去背景模型，不按颜色区分 |
| DIS / IS-Net | https://github.com/xuebinqin/DIS | 2583★ | Apache-2.0 | 未核实 | — | 高精度二分分割，通用前景，同 BiRefNet |
| InSPyReNet | https://github.com/plemeri/InSPyReNet | 790★ | MIT | 未核实 | — | 同上 |

---

## 4. 抠图清理（阴影 / 高光 / 镁粉 / 贴纸描边）

**没有成熟又能商用的端侧「岩点清理」模型。** 建议全部用经典算法，代码简单，也不会「改掉」真实细节：
- **光照统一**：在 Lab 的 L 通道上，以周围墙面为参照做灰世界白平衡和局部增益，再加限幅的 CLAHE，色相保持不变。上一轮已经验证过，ML 去阴影（ShadowFormer）反而更差，所以不推荐 ML 去阴影。可以参考的本征分解项目 compphoto/Intrinsic（https://github.com/compphoto/Intrinsic ，388★）**仅限学术使用，排除**。
- **镁粉 / 磨损**：在岩点 mask 内部，找「低饱和度、高亮度、色相偏离线路色」的像素，把它们往线路色相上推（只改色度，保留亮度纹理）。如果是灰色 volume，就关掉这一步。另一种做法是 inpainting，但它会编造纹理，不推荐用在岩点上：
  - MI-GAN：https://github.com/Picsart-AI-Research/MI-GAN ，701★，MIT，主打移动端；
  - LaMa：https://github.com/advimman/lama ，10329★，Apache-2.0。
- **贴纸风描边**：把 alpha 膨胀 N px，再高斯羽化，得到白色或线路色描边；再把 alpha 平移并模糊，得到投影。纯图像运算，0 模型。
- **路线带子 / 胶带、人、绳子**：最终合成在干净背景上，背景里的东西自然就丢掉了。只需要防止它们被当成岩点抠进来（见方案中的「颜色一致性门」）。

---

## 5. 推荐方案

### 方案 A（最简单，马上能做，新增模型 0 MB）
**照片 → 透视校正 → 已有的颜色归属（选定线路色）→ 每个色块生成提示 → SlimSAM 精细 mask → 颜色一致性门 → 自动 trimap → Guided Filter 软 alpha → 前景色估计去色晕 → 轻度光照统一 → 带描边和投影合成到干净背景**

1. 用现有的颜色流程给出该线路色的连通块。对每个块取「框 + 正点（块中心）+ 负点（周围墙面）」作为 SAM 的提示。
2. **按块裁切后放大再跑 SAM**：每个岩点外扩 30% 裁成小图，缩放到 SAM 输入尺寸 1024。小岩点的有效分辨率会提高 5–10 倍，这是解决「小点边缘糊」最便宜的办法。
3. **颜色一致性门**（双向确认）：SAM mask 内属于线路色的像素比例要超过阈值，SAM mask 与颜色块的 IoU 也要达标，否则就丢掉或回退到颜色 mask。这样可以避免「假点」把墙面或别的颜色带进来。
4. **支撑 volume**：对灰色或木色支撑 volume，用块的框提示让 SAM 出整块 mask，同色岩点叠在它上面一起保留。这样「大黄 volume 上的小岩点」就是**照片本身的像素**，真实感问题自然消失。
5. 边缘处理：
   - 把 mask 先腐蚀再膨胀，生成宽度为 3–8 px 的未知带（按尺寸自适应），得到 trimap；
   - 用 Guided Filter（r≈4–8，eps≈1e-3，以原图为引导）把它变成软 alpha；
   - 再用 fast multi-level foreground estimation 估出干净的前景色，去掉墙面色晕。
6. 清理与合成：L 通道轻度统一，镁粉回推线路色，加贴纸描边和柔和投影。
- **优点**：全部是已有零件或经典算法，许可证全部可以商用，代码量小；Web（WASM / WebGPU）和原生都能做。
- **风险**：如果颜色归属漏了某个岩点，SAM 也补不回来。和线路同色的墙面或胶带可能误入。

### 方案 B（第二阶段：用学习型检测解决「漏点 / 假点」）
**训练一个允许商用的「hold / volume」实例分割或检测小模型 → 每个实例按颜色归属到线路 → Light HQ-SAM（42.5 MB，Apache）或 SAM 2.1 Tiny Core ML（约 79 MB）精修 mask → 同方案 A 的 matting、清理和合成**

- 检测和分割用 RTMDet-Ins-tiny（mmdetection，Apache-2.0），或者 YOLOX / RT-DETR 检测框（Apache-2.0）加 SAM。**不用 Ultralytics**，除非买它的企业授权。
- 训练数据：
  - climbtag 数据集（有 hold 和 volume，约 1.9k 张源图，**许可证需要先确认**）；
  - Kaggle 海德堡数据集（CC BY-SA 4.0）；
  - 用户自己岩馆的照片。
  - ClimbNet 的图片多来自网络，版权存疑，只建议用来做评估。
- 实例和颜色互相确认：一个实例的颜色直方图必须匹配线路色才算入线路；一个颜色块如果没有对应实例，就降低它的置信度。
- 可选的「高质量模式」：把 Guided Filter 换成 ViTMatte-S（103 MB，Apache 权重），离线或服务器端跑。

### 不推荐
- RMBG、EdgeSAM、Intrinsic：非商用或仅限学术。
- Ultralytics 系列：AGPL。
- MODNet：只适合人像。
- BiRefNet / BEN2：太大，而且不按颜色区分。
- 扩散类精修（SegRefiner）：太慢。
- ML 去阴影：之前已经验证效果更差。

## 6. 未核实 / 待确认
- 所有 Roboflow 数据集的许可证都没抓到。用来训练前要逐个登录确认。
- 以下模型的大小未核实：RTMDet-Ins-tiny、CascadePSP、DIS、InSPyReNet、YOLO-seg n。
- iOS Vision 和 ML Kit 的系统抠图在岩壁照片上的效果没有实测。
- 各模型在手机上的实际耗时没有实测。
