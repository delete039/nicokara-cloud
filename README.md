# ニコカラ自动生成器 Cloud

上传原版 MV 和日语歌词，在浏览器中完成读音确认、时间轴精修与字幕样式调整，并导出支持 `ON VOCAL` 与 `OFF VOCAL` 的 Kirakara 逐字高亮视频。

> 当前版本：`v4.13`。版本映射与开发规范见 [版本历史](./docs/releases/VERSION_HISTORY.md) 和 [项目开发与版本标准](./docs/development/PROJECT_STANDARDS.md)。

## 主要功能

- **多格式视频与歌词导入**：支持常见视频格式（MP4、MOV、M4V、MKV、WebM、AVI、WMV、FLV、MPEG、TS、3GP、OGV），支持直接粘贴歌词或导入 UTF-8 编码的 `TXT` 和 `LRC` 文件。
- **读音确认**：服务器先整理歌词分词与读音，在 `READING_REVIEW_REQUIRED` 阶段暂停，供你确认或修正每个词的假名。
- **高精度时间轴与逐字字幕**：自动生成 Mora 级时间轴、汉字假名注音（Ruby）、可选双注音（假名与罗马音）及 Kirakara 双行逐字高亮字幕。
- **浏览器音频优先路径**：当浏览器支持本地提取音频时，原视频保留在当前设备，仅上传音频与歌词；否则自动切换为可断点续传的完整视频分片上传。
- **在线预览与微调**：在任务页实时预览逐字字幕，按行、词元和 Mora 调整时间轴，自定义字幕样式，并自动将草稿存储到浏览器和云端。
- **双模式本地与云端导出**：每个任务均提供 `ON VOCAL` 和 `OFF VOCAL` 两个版本的本地导出与云端导出。
- **可靠的任务管理**：支持失败重试、退出排队、取消处理、断点续传、幂等恢复以及管理员队列监控与结构化日志。

## 使用边界

- **文件大小与音轨要求**：视频默认上限为 `1 GiB`，需包含可正常读取的音轨；歌词默认上限为 `1 MiB`。最终导出的视频统一封装为 MP4。
- **浏览器音频优先阈值**：本地音频提取路径的素材上限为 `300 MiB`。超过该大小的文件仍可提交，但会上传完整视频。
- **分片与音频上限**：服务端音频入口默认上限为 `256 MiB`。新创建的上传会话使用 `512 KiB` 分片；已有的 `8 MiB` 历史会话仍按原分片边界续传。
- **完全本地推理状态**：`LOCAL` 路径尚未接入真实 UVR 与 CTC 浏览器模型，请勿将其视为可用的离线推理方案。
- **仅上传音频行为**：`AUDIO_ONLY` 路径只省去原视频上传，歌声分析、读音整理与时间轴对齐仍由服务器完成；服务器生成字幕产物后即停止，不会自动合成视频。
- **本地视频导出要求**：本地导出依赖 WebCodecs、H.264 与 AAC。建议使用最新版桌面 Chrome 或 Edge；当 Safari 或 iOS 浏览器不支持所需编码能力时，请改用云端导出。
- **首次运行与模型依赖**：首次执行任务可能会下载 Whisper、UVR 或 `MMS_FA` 模型，在纯 CPU 环境下耗时较长。仓库不随源码分发 Yohane 源码与权重，缺少相关文件时会自动切换备用对齐引擎。

## 快速开始

### 使用 Docker Compose 启动

安装 Docker Desktop 和 Docker Compose 后，在项目根目录运行：

~~~bash
git clone https://github.com/delete039/nicokara-cloud.git
cd nicokara-cloud
docker compose up --build
~~~

服务启动后，在浏览器中打开以下地址：

| 服务 | 地址 |
| --- | --- |
| 网页前端 | <http://localhost:3000> |
| FastAPI OpenAPI 文档 | <http://localhost:8000/docs> |
| ReDoc 接口文档 | <http://localhost:8000/redoc> |
| 健康检查 | <http://localhost:8000/health> |

首次构建与首次处理会下载依赖和模型，请保留模型缓存卷。停止服务请运行：

~~~bash
docker compose down
~~~

请勿将 `docker compose down -v` 用作常规停止命令，该参数会删除 SQLite 数据库卷与模型缓存卷。

### 启用 GPU 加速对齐

若宿主机已配置 NVIDIA 容器运行时，可使用 CUDA 版本的 PyTorch 与 FA-Kara：

~~~bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
~~~

该配置会将 `NICOKARA_FA_KARA_DEVICE` 设为 `cuda`。如果没有可用的 NVIDIA GPU，直接使用默认 CPU 配置即可。

### 开发模式热更新

开发配置会将本地源码挂载到容器，并启用前后端热更新：

~~~bash
docker compose -f docker-compose.dev.yml up --build
~~~

常规源码修改无需重新构建镜像；仅在变更依赖声明、锁文件或 `Dockerfile` 后添加 `--build`。

## 工作流程

### 1. 提交素材

1. 选取包含可用音轨的视频文件。
2. 粘贴歌词，或选取 UTF-8 编码的 `TXT` 或 `LRC` 文件（建议每句歌词单独成行）。
3. 如需基于已有成果继续修改，可额外导入本站导出的调整后注音 JSON、Mora 时间轴 JSON 或 ASS 字幕（最多 3 个文件，单个不超过 `4 MiB`）。
4. 点按“提交生成任务”，保持页面打开直至自动跳转至任务状态页。上传排队期间会显示队列位置与前方任务进度，你可随时暂停、继续或取消上传。

导入 ASS 字幕时会强制上传完整视频并进入云端渲染；仅导入注音或时间轴数据时，仍可走浏览器音频优先路径。

首页默认以 `ON VOCAL` 与 `auto` 对齐模式创建任务。生成时间轴后，你可以在任务页分别导出 `ON VOCAL` 与 `OFF VOCAL` 版本，无需重复识别和对齐。

### 2. 确认假名注音与等待处理

服务器整理歌词读音后会暂停在 `READING_REVIEW_REQUIRED` 阶段。逐项核对或修改假名，然后点按“存储注音并开始对齐”。

对齐引擎会按优先级尝试可用的 Yohane 资源与 FA-Kara / TorchAudio `MMS_FA`；若主引擎不可用或未通过质量检查，则自动切换至内置 Whisper 对齐器，并在任务产物与管理员日志中记录实际使用的引擎。

排队或处理中的任务可以随时取消，失败的任务支持重新加入队列。已完成任务仍可返回修改假名注音，提交后会按新读音重新生成时间轴、字幕和视频。

### 3. 预览与调整

生成时间轴后，你可以在任务页完成以下操作：

- 实时播放逐字高亮字幕，支持按句定位、单句循环试听和调整播放倍速。
- 通过拖动、键盘方向键或数值输入微调歌词行、词元和 Mora 的起止时间，支持撤销与重做。
- 自定义字幕预设、字体、字号、注音位置、颜色、描边、阴影和画面安全边距。
- 自动将时间轴与注音修改存储到浏览器草稿和云端草稿。

采用 `AUDIO_ONLY` 路径时，原视频仅保留在当前浏览器内存中。刷新或重新打开任务页后，重新选取同一个原视频文件即可恢复预览与本地导出。

### 4. 导出结果

任务页为 `ON VOCAL` 与 `OFF VOCAL` 分别提供本地导出和云端导出：

| 导出方式 | ON VOCAL | OFF VOCAL |
| --- | --- | --- |
| 本地导出 | 直接使用当前设备上的原视频与原音轨，无需重新上传 | 先由服务器准备并下载 UVR 伴奏，再在浏览器中替换音轨并导出 |
| 云端导出 | 上传原视频，由服务器按当前时间轴与样式嵌字编码 | 上传原视频，并使用服务器生成的伴奏完成嵌字编码 |

本地导出基于 Mediabunny、Canvas 与 WebCodecs 实现，桌面端目标规格为 `1080p/30`，移动端为 `720p/30`。同一批视频、时间轴与样式下，两个版本采用串联导出：首个版本完整生成字幕画面，另一个版本直接复用该画面并仅替换音轨。

若浏览器不支持 H.264 或 AAC 编码，你仍可在线预览并使用云端导出。云端导出仅依据已确认的时间轴与字幕样式执行嵌字编码，不会重新识别或对齐歌词。

完整视频任务可下载原始歌声识别数据、歌词处理数据、时间轴、ASS 字幕和 Kirakara 工程（`.krl`）；所有已生成时间轴的任务均可导出调整后的注音、时间轴、ASS 字幕及 `.krl` 工程。

## 浏览器自动选路

~~~text
常见视频格式 + 歌词
   |
   v
浏览器能力检测
   |
   +-- AUDIO_ONLY：Mediabunny 提取 M4A，分片上传音频与歌词
   |
   +-- REMOTE_VIDEO：分片上传完整视频与歌词
          |
          v
     服务端队列与处理流水线
          |
          v
   确认假名注音 -> 时间轴对齐 -> Mora / ASS / KRL
          |
          +-- 浏览器本地预览与导出
          +-- 云端 Kirakara 嵌字与 FFmpeg 编码
~~~

音频与视频分片均支持断点续传，单片传输失败最多自动重试 3 次。上传通过 `client_submission_id` 保证幂等性；若任务创建后连接中断，页面会自动找回原任务而非重复创建。

仅在浏览器本地提取音频失败时，系统才会自动回退至完整视频上传；音频上传开始后若遭服务端拒绝，页面会直接显示错误原因，不会再次上传完整视频。

## 服务端处理流程

服务端会根据输入模式与对齐引擎状态动态选择执行分支。高精度直对齐可跳过 Whisper 转录；仅在需要人声分离或准备 `OFF VOCAL` 伴奏时运行 UVR：

~~~text
FFmpeg 音频预处理
   |
   +-- 按需：MDX / UVR 分离人声与伴奏
   +-- 按需：faster-whisper 歌声分析
   |
   v
Janome / pykakasi / alkana 日语读音整理
   -> Yohane / FA-Kara MMS_FA / Whisper 对齐
   -> Mora 时间轴与 Kirakara ASS
   -> 浏览器本地导出或 FFmpeg 云端渲染
~~~

默认后端集成 `faster-whisper`、`audio-separator`（`UVR_MDXNET_KARA_2.onnx`）、TorchAudio `MMS_FA`、FFmpeg、Janome、pykakasi 与 alkana。配置 `DEEPSEEK_API_KEY`（Docker Compose）或 `NICOKARA_DEEPSEEK_API_KEY`（直接运行后端）后可启用 DeepSeek 读音复核；未配置时自动使用本地读音处理器。

## 配置

后端环境变量统一以 `NICOKARA_` 为前缀，完整列表与默认值见 [.env.example](./.env.example)。使用 Docker Compose 时，根目录 `.env` 中的常用变量会自动映射至容器。

常用配置项如下：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `NICOKARA_ADMIN_TOKEN` | 空 | 管理员页面与管理 API 的 Bearer 令牌；留空时禁用管理接口 |
| `NICOKARA_FA_KARA_ENABLED` | `true` | 是否启用 FA-Kara / `MMS_FA` 主对齐器 |
| `NICOKARA_FA_KARA_DEVICE` | `cpu`（Compose） / `auto`（直接运行） | 对齐运行设备：`auto`、`cpu` 或 `cuda` |
| `NICOKARA_FA_KARA_TIMEOUT_SECONDS` | `600` | `MMS_FA` 单次对齐超时时间（秒） |
| `NICOKARA_YOHANE_ENABLED` | `true` | 当 Yohane 资源就绪时是否优先使用 |
| `NICOKARA_JOB_RETENTION_HOURS` | `24` | 任务文件与导出产物的默认保留时长（小时） |
| `NICOKARA_LOG_LEVEL` | `INFO` | 控制台日志级别 |
| `NICOKARA_EVENT_LOG_LEVEL` | `INFO` | 管理事件日志级别 |

Yohane 源码与模型权重不随仓库提供。Docker Compose 默认以只读方式挂载以下路径：

~~~text
./models/yohane/FA-Kara  -> /app/models/yohane/FA-Kara
./models/yohane/model    -> /app/models/yohane/model
~~~

你可以通过 `NICOKARA_YOHANE_SOURCE_HOST_DIR` 与 `NICOKARA_YOHANE_MODEL_HOST_DIR` 自定义宿主机路径。若缺少必要文件、模型加载失败或对齐超时，系统会自动切换至备用引擎。

处理工作进程数量在 [backend/config/workers.toml](./backend/config/workers.toml) 中配置：

~~~toml
[processing]
worker_count = 3
reload_interval_seconds = 1.0
~~~

默认资源保护上限：每个客户端最多 2 个活动任务、内存队列最多 4 个待处理任务、全站最多 32 个活动任务、最多 32 个上传会话、默认 1 个并行上传名额，且至少保留 `2 GiB` 可用磁盘空间。

## API 与管理监控

服务端 API 默认前缀为 `/api/v1`。服务运行后，前往 [OpenAPI 文档](http://localhost:8000/docs) 可查看完整的请求与响应结构。

| 功能模块 | 接口路径 |
| --- | --- |
| 上传排队与可恢复视频分片 | `/upload-tickets` |
| 任务创建、状态查询、取消与重试 | `/jobs`、`/jobs/{job_id}` |
| 注音、时间轴、ASS、KRL 与视频产物 | `/jobs/{job_id}/readings`、`timeline`、`subtitle`、`exports/*`、`download` |
| 浏览器音频优先上传 | `/browser/audio-uploads`、`/browser/audio-jobs` |
| 已有任务的云端导出 | `/browser/jobs/{job_id}/cloud-render` |
| 页面访问统计 | `/analytics/pageview` |
| 管理监控、结构化日志与任务时间线 | `/admin/overview`、`/admin/queue-health`、`/admin/logs`、`/admin/jobs/{job_id}/timeline` |

调用管理员 API 示例：

~~~bash
curl -H "Authorization: Bearer $NICOKARA_ADMIN_TOKEN" http://localhost:8000/api/v1/admin/overview
~~~

管理员监控页面位于 <http://localhost:3000/admin>，结构化日志页面位于 <http://localhost:3000/admin/logs>。日志会记录队列状态、工作进程、处理阶段、模型降级与错误原因，并自动对歌词内容、凭据、令牌、Cookie、签名 URL 与本地绝对路径执行脱敏处理。

## 本地开发

推荐使用 Docker Compose 作为默认开发环境。如需在宿主机直接运行，请先安装 Python `>=3.11`、Node.js `>=22.13.0` 以及可从 `PATH` 调用的 FFmpeg。

### 启动后端

~~~bash
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[ai,dev]"
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
~~~

在 Windows PowerShell 中激活虚拟环境：

~~~powershell
./.venv/Scripts/Activate.ps1
~~~

### 启动前端

在新的终端窗口中运行：

~~~bash
cd frontend
npm ci
NEXT_PUBLIC_API_URL=/api/v1 npm run dev -- --hostname 0.0.0.0 --port 3000
~~~

开发服务器默认将 `/api` 请求代理至 `http://127.0.0.1:8000`。如需连接其他后端地址，请设置 `NICOKARA_DEV_API_ORIGIN`。开发服务与 standalone 生产构建均会自动下发 COOP/COEP 响应头，以启用跨源隔离相关的浏览器媒体能力。

## 测试与构建

~~~bash
cd backend
python -m pytest

cd ../frontend
npm test
npm run lint
npm run typecheck
npm run build
~~~

运行 `npm run build` 时会先执行 TypeScript 类型检查，随后生成用于部署的 standalone 产物。

## 数据存储与目录结构

Docker Compose 默认持久化以下数据与模型缓存：

| 数据内容 | 容器路径 | 宿主机路径或数据卷 |
| --- | --- | --- |
| SQLite 数据库 | `/app/backend/data/nicokara.sqlite3` | `backend-data` 卷 |
| 任务输入、中间文件与导出结果 | `/app/storage/jobs` | `./storage/jobs` |
| Whisper / Hugging Face 模型缓存 | `/root/.cache/huggingface` | `whisper-cache` 卷 |
| MMS / PyTorch 模型缓存 | `/root/.cache/torch` | `mms-model-cache` 卷 |
| UVR 模型缓存 | `/app/models/audio-separator` | `mdx-model-cache` 卷 |

~~~text
nicokara-cloud/
|-- frontend/                 前端页面、浏览器媒体处理、预览器与测试
|-- backend/                  FastAPI 服务、任务队列、对齐引擎、字幕模块与测试
|-- backend/config/           处理工作进程配置
|-- storage/jobs/             任务文件与导出视频（不纳入 Git）
|-- models/                   本地模型文件（不纳入 Git）
|-- release/                  发布校验、打包与生产部署脚本
|-- docs/                     架构、部署、开发规范、质量评测与路线图文档
|-- docker-compose*.yml       生产、开发与 GPU 容器编排配置
+-- .env.example              环境变量配置示例
~~~

## 延伸阅读

- [本地构建与无 Docker 部署](./docs/deployment/DEPLOYMENT_LOCAL_BUILD.md)：生产构建、发布包打包、Nginx、systemd、升级与回滚流程。
- [上传与发布路径恢复指南](./docs/deployment/UPLOAD_RECOVERY.md)：慢网分片续传、不可变发布目录与故障排查流程。
- [浏览器本地处理设计](./docs/architecture/MOBILE_BROWSER_PROCESSING.md)：自动选路策略、音频分片契约、能力边界与本地导出架构。
- [双模型对齐运行约束](./docs/development/ALIGNMENT_RUNTIME.md)：Yohane 与 `MMS_FA` 分段声学推理、CTC 约束及验收标准。
- [FA-Kara / MMS_FA 对齐基准](./docs/quality/ALIGNMENT_BENCHMARK.md)：固定日语歌曲集的误差、耗时与峰值内存评估工具。
- [FA-Kara 接入完整性审计](./docs/integrations/FA_KARA_INTEGRATION_AUDIT.md)：上游实现核对、云端适配范围与降级策略。
- [Kirakara Player 上游核对与引擎合并](./docs/integrations/KIRAKARA_PLAYER_AUDIT.md)：上游源码入库状态、解析器接入边界与 KRL 导出校验。
- [更新日志](./CHANGELOG.md)：已完成并验证的版本变更记录。
- [产品路线图](./docs/planning/ROADMAP.md)：产品定位、里程碑与后续规划。
- [第三方许可声明](./THIRD_PARTY_NOTICES.md) 与 [项目许可证](./LICENSE)。

## 致谢

- [Kirakara-Player](https://github.com/FMPeach/Kirakara-Player)：提供字幕布局、预览、KRL 解析与浏览器渲染适配参考。
- [FA-Kara](https://github.com/moriwx/FA-Kara)：提供歌词发音标注、非静音检测、MMS 强制对齐与时间回映射参考。

第三方组件的版权与许可证详情以 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 为准。
