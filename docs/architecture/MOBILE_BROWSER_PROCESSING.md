# 浏览器本地处理设计

本文档记录浏览器本地处理架构的能力边界、自动选路规则、模型预算、缓存接口、本地任务状态机以及仅上传音频契约。桌面与移动浏览器使用同一套能力检测与回退逻辑。

## 当前边界

当前架构已涵盖以下能力：

- 自动检测桌面与移动浏览器能力，并选择对应的处理路径。
- 本地素材大小上限为 `300 MB`。
- 定义 UVR 与 CTC 浏览器模型清单，以及基于 Cache Storage 的缓存接口。
- 提供完全本地任务状态机与可替换的阶段适配器接口。
- 提供仅上传音频、不上传原视频的服务端任务契约。
- 在浏览器中提取受支持视频容器的主音轨，支持进度展示、用户取消与失败自动回退。
- 支持云端时间轴转换、本地原视频播放与 Kirakara Canvas 逐字字幕同步预览。
- 检测 WebCodecs H.264 导出能力，并约束移动端 `720p/30` 与桌面端 `1080p/30` 的导出规格。
- 使用 Mediabunny 逐帧合成 Canvas 画面并顺序封装为 fragmented MP4，支持导出进度与取消。
- 支持 `ON VOCAL` 复用原音轨与 `OFF VOCAL` 替换为云端 UVR 伴奏。
- 在开发服务器、standalone 生产构建及 Nginx 配置中统一下发 COOP/COEP 跨源隔离响应头。

当前版本尚未内置真实浏览器端 UVR/CTC 模型权重与 ONNX 推理实现。当模型适配器未就绪时，系统必须自动回退至仅上传音频或完整视频上传，不得返回模拟结果。

## 自动选路规则

| 路径 | 触发条件 | 当前状态 |
| --- | --- | --- |
| `LOCAL` | 素材不超过 `300 MB`，支持 WebAssembly、WebGPU、跨源隔离与缓存，UVR/CTC 模型已缓存，设备至少具备 6 核 CPU / `6 GB` 内存，且剩余存储空间满足预算 | 接口已就绪，待接入真实模型适配器 |
| `AUDIO_ONLY` | 素材不超过 `300 MB`，浏览器文件 API 可用，但不满足完全本地推理条件 | 已启用；桌面与移动浏览器均可提取 M4A，仅上传音频与歌词 |
| `REMOTE_VIDEO` | 素材超过 `300 MB`、设备能力不足、音轨不兼容或音频提取失败 | 正式回退路径；后续可将传输实现扩展为对象存储直传 |

本地路径的存储空间预算公式如下：

```text
可用空间 >= 2 × 视频大小 + UVR/CTC 模型估算大小
```

按 `300 MB` 素材与约 `150.3 MB` 模型估算，最低可用空间约为 `750.3 MB`。该数值为初始保护阈值，后续需结合桌面与移动浏览器的实机基准测试继续校准。

## 模型体量与运行位置评估

| 模型 | 原始规模 | 浏览器端目标 | 架构决策 |
| --- | ---: | ---: | --- |
| UVR-MDX-NET Karaoke 2 | ONNX 约 `50.3 MB` | `50.3 MB` | 首选浏览器人声分离模型 |
| ReazonSpeech Japanese wav2vec2-base-rs35kh | 96.7M 参数；FP32 约 `387 MB` | INT8 目标约 `100 MB` | 首选日语 CTC 实验模型 |
| TorchAudio `MMS_FA` | 下载体积约 `1.18 GiB` | 不部署至浏览器 | 留在云端运行，复用 FA-Kara 非静音处理、CTC 强制对齐与时间回映射 |

ReazonSpeech 的 `100 MB` 为基于 96.7M 参数 INT8 量化推导的工程估算值，仓库内不保存转换后的 ONNX 文件。完成模型转换后，仍须验证算子兼容性、对齐精度与实际体积。

FA-Kara 的核心流程包括：通过 UVR/MSST 分离人声、规范化歌词读音与静音区间、使用 `MMS_FA` 生成 CTC emission，以及将 token 时间跨度映射回原始音频时间轴。当前由服务器执行这条 FA-Kara/MMS 数据流；浏览器端仅负责音频提取、上传、在线微调与本地视频导出，避免在移动设备中加载 `1.18 GiB` 的声学模型。

### 参考资料

- [FA-Kara](https://github.com/moriwx/FA-Kara)
- [TorchAudio 多语言强制对齐教程](https://docs.pytorch.org/audio/master/tutorials/forced_alignment_for_multilingual_data_tutorial.html)
- [TorchAudio CTC 强制对齐 API 示例](https://docs.pytorch.org/audio/main/tutorials/ctc_forced_alignment_api_tutorial.html)
- [ReazonSpeech Japanese wav2vec2-base CTC](https://huggingface.co/reazon-research/japanese-wav2vec2-base-rs35kh)
- [ONNX Runtime Web 浏览器支持矩阵](https://onnxruntime.ai/docs/get-started/with-javascript/web.html)
- [ONNX Runtime Web 环境与线程配置](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html)
- [sherpa-onnx UVR 模型规格](https://k2-fsa.github.io/sherpa/onnx/source-separation/models.html)

## 模型清单与缓存接口

前端模型清单定义在 `frontend/lib/browser-models.ts`：

- `uvr-mdxnet-karaoke-2`
- `reazon-wav2vec2-base-rs35kh-int8`

两个条目当前状态均为 `ADAPTER_PENDING`，`downloadUrl` 为空。仓库不托管模型权重，也不会在页面初始化时静默下载模型。

缓存抽象提供以下方法：

- `get(modelId)`
- `put(modelId, blob)`
- `remove(modelId)`
- `areRequiredModelsCached(cache)`

浏览器端基于 Cache Storage 的 `nicokara-browser-models-v1` 命名空间实现；自动化测试复用同一接口的内存实现。模型正式发布后，只需补充下载器、哈希校验与进度适配器，无需改动自动选路或任务状态机。

## 浏览器音频提取与本地预览

前端使用 Mediabunny 1.52.3 读取受支持的视频容器，丢弃视频轨并将主音轨封装为 M4A。若原视频包含兼容的 AAC 音轨，则优先直接拷贝音频流，无需解码视频帧，也无需加载 FFmpeg WASM。提取模块按需动态导入，生产构建的独立代码块未压缩前约 `505 KB`，不会增加首页首屏加载负担。

提取流程支持 `0` 至 `100` 的进度汇报和 `AbortSignal` 取消控制：

- 当未找到可用音轨、容器损坏或浏览器无法处理编码时，页面自动回退至 `REMOTE_VIDEO`。
- 当用户主动取消提取时，不触发回退。
- 音频进入上传阶段后，若服务端返回错误，页面直接向用户呈现错误原因，不再发起完整视频上传，避免重复创建任务。

在 `AUDIO_ONLY` 模式下，服务器仅产出 ASS 字幕与 Mora 时间轴，原视频始终保留在用户设备中。任务创建后，页面会在当前浏览器内存会话中保留原始 `File` 对象，以便直接进行 Canvas 同步预览与本地 MP4 导出。若刷新或重新打开任务页，浏览器内存引用会被释放，用户重新选取同一个原视频文件即可恢复。

浏览器预览按原文词元渲染字幕并在内部维护 Mora 时间，避免将“君”等汉字误替换为假名读音。实时预览与本地逐帧导出共用 `kirakara-timeline` 与 `kirakara-canvas` 的数据结构和绘制逻辑。当 WebCodecs 不可用时，用户仍可正常播放与预览，仅停用本地视频导出。

## 完全本地任务状态机

```text
INSPECTING
-> PREPARING_MODELS
-> EXTRACTING_AUDIO
-> SEPARATING_VOCALS
-> ALIGNING
-> GENERATING_SUBTITLE
-> RENDERING_VIDEO
-> COMPLETED
```

任一阶段发生异常时进入 `FAILED`，收到 `AbortSignal` 时进入 `CANCELED`。`runLocalMobileJob` 仅负责阶段编排，实际的 FFmpeg、UVR、CTC、ASS 生成与视频渲染实现均通过适配器注入。

## 仅上传音频接口契约

浏览器主路径采用可断点续传的分片上传会话：

```text
POST /api/v1/browser/audio-uploads
POST /api/v1/browser/audio-uploads/{ticket_id}/chunks/part/{chunk_index}
POST /api/v1/browser/audio-uploads/{ticket_id}/complete
```

新会话默认使用 `512 KiB` 分片（历史 `8 MiB` 会话保持原分片边界），单片失败最多自动重试 3 次。创建会话时须提交稳定的 `client_submission_id`，同一素材重试或续传时复用该标识。服务端在响应中返回 `received_chunk_indices` 与 `missing_chunk_indices`，浏览器仅补传缺失分片。服务端先写入临时文件再执行原子替换，确保同一分片可安全重传。

### 创建或恢复会话（JSON）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `audio_name` | 字符串 | WAV、MP3、M4A、AAC、FLAC 或 OGG 文件名 |
| `audio_size_bytes` | 整数 | 提取后音频的总字节数 |
| `original_video_name` | 字符串 | 保留在本地的原视频文件名 |
| `original_video_size_bytes` | 整数 | 原视频字节大小，不得超过 `300 MB` |
| `chunk_size_bytes` | 整数 | 分片字节大小（新会话为 `512 KiB`，兼容既有 `8 MiB` 会话） |
| `total_chunks` | 整数 | 总分片数，须与音频总大小和分片大小匹配 |
| `client_submission_id` | UUID | 会话恢复与任务幂等标识 |

### 上传分片与完成提交

上传分片接口使用 `multipart/form-data`，文件字段名为 `chunk`。完成提交接口同样使用 `multipart/form-data`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `lyrics_text` | 字符串 | 粘贴歌词文本，与 `lyrics_file` 二选一 |
| `lyrics_file` | UTF-8 文件 | `TXT` 或 `LRC` 歌词文件，与 `lyrics_text` 二选一 |
| `vocal_mode` | `on` / `off` | 人声模式，沿用现有任务定义 |

完成接口复用 `JobResponse` 结构，并包含以下扩展字段：

```json
{
  "input_mode": "AUDIO_ONLY",
  "source_upload_size_bytes": 123456,
  "source_upload_sha256": "..."
}
```

创建会话、上传分片与完成提交均支持幂等重试。若完成请求因 Cloudflare 524 或网络中断而未收到响应，浏览器可通过 `/api/v1/jobs/by-submission/{client_submission_id}` 找回已创建的任务。未完成的音频会话按 `NICOKARA_UPLOAD_TICKET_UPLOAD_TIMEOUT_SECONDS` 清理；每次恢复会话或成功写入分片均会刷新活跃时间。

早期整文件接口 `POST /api/v1/browser/audio-jobs` 与 `POST /api/v1/mobile/audio-jobs` 暂保留向后兼容，不再作为浏览器默认路径。

音频任务进入既有后台处理队列，依次完成歌声分析、读音整理、时间轴对齐与 Kirakara 字幕生成，并在 `SUBTITLE_GENERATED` 状态停止，服务端不会自动触发视频编码。用户可在浏览器中检查与微调时间轴、整体偏移和读音，随后选择本地导出。

若浏览器不支持 WebCodecs 或 H.264 编码，用户可将原视频与调整后的数据提交至 `/api/v1/browser/jobs/{job_id}/cloud-render`。原任务随即进入 `CLOUD_RENDER_QUEUED`，服务端跳过音频提取、UVR、识别与对齐，直接按统一的 Kirakara 渲染规则完成嵌字与编码。完整视频任务同样采用一致的视觉与时间语义。

## 后续验证计划

1. 在桌面 Chrome/Edge、Android Chrome 与 iPhone Safari 上实测常见视频容器及 AAC 音轨的兼容率、提取耗时、峰值内存与后台切屏行为。
2. 持续完善云端 FA-Kara / `MMS_FA` 可插拔对齐器，复用 UVR 人声并保持统一 Mora 时间轴契约。
3. 将 UVR 浏览器模型托管至独立分发源，补齐 SHA-256 校验、断点缓存与真机峰值内存测试。
4. 将 ReazonSpeech CTC 量化转换为 ONNX INT8，在固定日语歌曲集上实测 Mora 中位误差、P95 误差、失败率与实时倍率。
5. 在 Android Chromium 优先验证 WebGPU 性能；在 iOS Safari 上仅向通过 WASM 内存与耗时门槛的设备开放本地推理。
6. 仅当 UVR、CTC 与本地渲染全部完成真机验收后，再启用自动选路至 `LOCAL`。
