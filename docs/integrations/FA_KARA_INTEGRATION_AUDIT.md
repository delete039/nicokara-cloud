# FA-Kara 接入完整性审计

本文档核对上游 FA-Kara 的核心流程、Nicokara Cloud 的云端适配范围、有意未移植的功能边界，以及对应的验证记录。

## 审计基准

- **上游仓库**：[moriwx/FA-Kara](https://github.com/moriwx/FA-Kara)
- **核对提交**：`029a3e8d03645b2dd56931eff7092175cebf8379`（2026-08-09）
- **审计对应版本**：`v4.2`（后续对齐运行约束见 [双模型对齐运行约束](../development/ALIGNMENT_RUNTIME.md)）

本次审计逐行核对了上游的 `main.py`、`align.py`、`align_yohane.py`、`haruraw2norm.py`、`utils_audio.py`、`utils_basic.py`、`norm2lrc.py`、`norm2ass.py`、`ass2lrc.py`、`lrcfmt.py`、`requirements.txt`、`LICENSE` 及示例歌词。二进制示例音频仅用于端到端流程验证，不纳入源码审读范围。

## 上游能力与本项目对应位置

| FA-Kara 能力 | 本项目适配位置 | 状态 |
| --- | --- | --- |
| `{漢字|かな}` Ruby 标注 | `backend/app/lyrics/processor.py` | 已接入，标注语法不会泄漏至显示文本 |
| `[表记|romaji]` 隐式发音 | `backend/app/lyrics/processor.py`、`alignment/mms.py` | 已接入，显示文本与对齐发音分离存储 |
| Janome 修正助词 `は` / `へ` | `backend/app/lyrics/processor.py` | 已接入 |
| pykakasi 假名转罗马音 | `backend/app/alignment/mms.py` | 已接入 |
| 促音 `っ` 与长音 `ー` 修正 | `backend/app/alignment/mms.py` | 已接入 |
| librosa RMS 非静音检测 | `backend/app/alignment/mms_worker.py` | 已接入，默认参数与上游一致 |
| 可选推理倍速 | `mms_worker.py`、`core/config.py` | 已接入，由服务端环境变量控制 |
| 拼接非静音片段后执行 `MMS_FA` | `backend/app/alignment/mms_worker.py` | 已接入 |
| 压缩时间映射回原始音频 | `backend/app/alignment/mms_worker.py` | 已接入 |
| 句首落点修正 | `backend/app/alignment/mms_worker.py` | 已按歌词行边界适配 |
| `20 ms` 窗口尾音修正 | `backend/app/alignment/mms_worker.py` | 已按歌词行边界适配 |
| TorchAudio `MMS_FA` 默认模型 | `backend/app/alignment/mms_worker.py` | 已接入，保留默认 star token 行为 |
| GPU / CPU 自动选择 | `mms.py`、`mms_worker.py` | 已接入 |
| Ruby LRC、RLF、ASS 输出 | 本项目时间轴与 Kirakara 模块 | 由本项目原生输出链替代 |

## 面向云端架构的适配改动

1. **共享单次人声分离结果**：不再由 FA-Kara CLI 自行查找音频文件。任务队列统一调用 UVR 生成人声轨，供歌声分析与对齐共享，避免重复推理。
2. **结构化歌词数据模型**：将上游扁平的 `result_list` 拆分为 `LyricDocument -> LyricLine -> LyricToken -> Mora`，并新增 `alignment_pronunciation` 字段，防止 `[表记|romaji]` 辅助读音污染界面显示与 Ruby 注音。
3. **统一时间轴与渲染契约**：仅将 `MMS_FA` span 转换为统一 `timeline.json`；KRL 导出、浏览器实时预览、本地 Canvas 导出与云端 FFmpeg 渲染全部由 Kirakara 适配层负责。
4. **隔离且可终止的子进程**：`MMS_FA` 在独立子进程中按任务执行。遇到超时、依赖缺失、无有效人声、span 数量不完整或时间范围无效时，抛出受控异常并自动切换至内置 Whisper 对齐器。
5. **结构化行边界传递**：通过 `line_token_counts` 将行边界传给子进程，使上游基于换行符判断句首与尾音的逻辑在结构化歌词中等价执行。
6. **保留 LRC 行级时间窗口**：导入 LRC 时，行时间戳继续作为最终行窗口；`MMS_FA` 仅负责行内 Mora 的相对节奏，随后由现有 LRC 重定时逻辑应用行起点。
7. **英文与数字读音处理**：DeepSeek 审阅按实际唱法为英文与数字生成平假名读音（首次未转换时自动复核一次）；本地处理器对常见英文使用外来语词典，未收录的专名或缩写以字母假名作为可编辑占位。所有英文与数字都会在注音确认页高亮提示，用户也可使用 `[表记|romaji]` 指定特殊唱法。
8. **幂等任务恢复**：遇到 Cloudflare 524、其他 5xx 响应或上传连接中断时，音频任务会使用同一 `client_submission_id` 查询已创建任务，仅在恢复失败时向用户报告错误。
9. **损坏模型缓存自愈**：当 UVR 缓存因下载中断导致 MD5 校验失败时，系统仅移除损坏文件并重试一次，不会在静默状态下将原曲混音送入对齐流程。
10. **最低置信度保护**：当 `MMS_FA` 完整返回但平均置信度低于 `NICOKARA_FA_KARA_MIN_CONFIDENCE` 时同样判定失败并触发降级，防止数量匹配但时间明显失真的结果进入预览。

## 有意未移植的上游模块

以下模块经过评估后明确排除在默认路径之外，并非遗漏移植：

- **上游默认未启用的 `align_yohane.py` 自动下载路径**：[NextFire/mms-300m-ForcedAligner-karaoke-ja-Latn](https://huggingface.co/NextFire/mms-300m-ForcedAligner-karaoke-ja-Latn) 采用 CC BY-NC-SA 4.0 许可且未附带相对 `MMS_FA` 的固定集基准数据，因此本仓库不随源码打包该权重；仅在服务器显式挂载对应资源时通过受控配置启用。
- **英语 CMUdict/Pyphen 分音节、英文数字读法与中文拼音**：会显著增加多语言规则和外部依赖。当前日语云端服务通过显式 `[表记|romaji]` 与 Whisper 回退机制处理，避免静默产出错误时间轴。
- **Moe / Uta 输入格式及 FA-Kara 原生 LRC / RLF / ASS CLI**：本项目已具备完整的 TXT / LRC 输入、KRL 工程与 Kirakara 渲染契约，重复接入会导致两套不一致的输出。
- **导唱灯、BPM、Offset 与自动切字参数**：属于文件输出层功能，不属于云端声学对齐职责。

后续如需引入多语言自动发音或新增主对齐模型，应作为独立版本开发并补充固定歌曲集基准数据。

## 环境变量与资源说明

| 环境变量 | 默认值 | 说明 |
| --- | ---: | --- |
| `NICOKARA_FA_KARA_ENABLED` | `true` | 是否启用 `MMS_FA` 主对齐器 |
| `NICOKARA_FA_KARA_DEVICE` | `auto` | 自动选择或固定 `cpu` / `cuda` |
| `NICOKARA_FA_KARA_TIMEOUT_SECONDS` | `600` | 单次 `MMS_FA` 子进程超时时间（秒） |
| `NICOKARA_FA_KARA_MIN_CONFIDENCE` | `0.15` | 低于该平均置信度时切换备用对齐器 |
| `NICOKARA_FA_KARA_AUDIO_SPEED` | `1` | 推理倍速（默认不变速） |
| `NICOKARA_FA_KARA_SILENCE_WINDOW_SECONDS` | `0.8` | 全曲非静音检测窗口（秒） |
| `NICOKARA_FA_KARA_SILENCE_TOP_PERCENT` | `10` | 能量参考百分位 |
| `NICOKARA_FA_KARA_SILENCE_THRESHOLD_RATIO` | `0.1` | 静音判定阈值比例 |
| `NICOKARA_FA_KARA_TAIL_WINDOW_SECONDS` | `0.02` | 尾音边界修正窗口（秒） |

TorchAudio `MMS_FA` 权重体积为 `1,262,047,414` 字节（约 `1.18 GiB`），首次任务下载后由 `mms-model-cache` 卷复用。CPU 环境可正常运行，但耗时会显著高于 GPU；超时后将自动降级至 Whisper，不会导致任务因未知服务端错误中断。

## 审计验证记录

- **后端测试**：185 项通过。
- **前端测试**：158 项通过（当时另有 3 项既有管理员日志测试因对应功能尚未合并至工作区而未通过，与本次对齐适配无关）。
- **代码检查与构建**：前端 ESLint 与生产构建均通过。
- **真实示例任务**：使用 FA-Kara 官方示例音频合成 22 秒 MP4 并提交 3 行带 Ruby 的官方歌词，依次完成 UVR、Whisper、歌词处理、`MMS_FA` 对齐与 Kirakara 字幕生成。结果记录为 `alignment_engine=fa_kara_mms`、`alignment_model=torchaudio.pipelines.MMS_FA`，共 3 行 43 个 Mora，无回退警告或错误，时间轴范围 `4.380` 至 `18.395` 秒。
- **2026-08-11 损坏缓存复现与修复验证**：此前 2 个任务在 UVR 模型仅下载 `18 MB`（MD5 校验失败）后继续以原曲进入 `MMS_FA`，平均置信度仅 `0.058` 与 `0.113`，最长单 Mora 达 `22.645` 秒与 `13.9` 秒。修复后，损坏缓存自动替换，同一首 252 秒歌曲的对齐置信度提升至 `0.471`，最长单 Mora 降至 `5.305` 秒，超过 1 秒的 Mora 数量从 20 个降至 4 个。
- **幂等恢复验证**：使用同一 `client_submission_id` 重复提交后正确返回原任务，数据库任务总数保持为 1。
- **页面响应验证**：任务页返回 HTTP `200`，服务端渲染 HTML 未出现错误提示；交互组件逻辑由前端单元测试、生产构建与真实 API 调用共同覆盖。

更新上游 FA-Kara 基线时，请先更新本文档中的上游提交哈希，重新逐文件核对差异，再执行完整测试与端到端页面验证。
