# 本地构建与无 Docker 部署指南

本文档说明如何在本地完成前端生产构建，并将 Nicokara Cloud 部署或升级至 Linux 服务器的 `/data/nicokara` 目录。

## 升级现有服务器部署

当服务器已运行 `/data/nicokara` 服务时，请优先使用 `release/package_release.py` 与 `release/deploy-update.template.sh` 执行自动化打包与升级。

前端构建完成并提交源码后，在项目根目录运行：

```powershell
cd frontend
$env:NEXT_PUBLIC_API_URL = '/api/v1'
npm run build
cd ..
backend/.venv/Scripts/python.exe release/package_release.py
```

打包脚本仅收录明确声明的前端 standalone 产物、后端源码与校验清单，不包含本地密钥、数据库、模型文件、任务数据或虚拟环境，并会生成配套升级脚本与 SSH 执行命令。

升级脚本在服务器上按以下顺序执行：

1. 获取部署锁并安装新版本所需的 Linux Python 依赖（前端无需在服务器重新构建）。
2. 等待当前活动任务队列空闲，随后停止服务并备份 SQLite 数据库。
3. 保留现有的工作进程配置、公告配置与密钥，切换至不可变的新发布目录。
4. 校验后端健康状态、TLS 上下文与前端静态资源；若校验失败，则自动切回原版本与原配置，同时保留数据库快照供人工核查，不自动删除新任务或倒退数据。

以下章节适用于首次部署或手动维护场景：

- 在本地执行前端生产构建。
- 服务器不使用 Docker，也不在服务器端构建前端。
- 应用统一安装至 `/data/nicokara`。
- Whisper 与 UVR 模型仅在首次部署时单独上传，后续应用升级无需重复传输。
- 后端 Python 依赖必须在目标 Linux 服务器上安装（macOS 或 Windows 的 `.venv` 不可跨平台复用）。

## 1. 在本地构建前端

项目要求 Node.js `>=22.13.0`，建议本地与服务器统一使用 Node.js 24。

在项目根目录运行：

```bash
cd "./frontend"
npm ci
NEXT_PUBLIC_API_URL=/api/v1 npm run build

PORT=3100 HOST=127.0.0.1 node dist/standalone/server.js
cd ..
```

在另一个终端窗口中验证服务响应，确认返回 `200 OK` 后停止本地预览进程：

```bash
curl -I http://127.0.0.1:3100/
```

## 2. 生成应用包与模型包

将应用代码与模型文件分开打包，后续仅升级应用时无需重复上传模型：

```bash
PROJECT_ROOT="$(pwd)"
PACKAGE_STAGE="$(mktemp -d)"
RELEASE_NAME="nicokara-app-$(date +%Y%m%d-%H%M%S)"

mkdir -p "$PROJECT_ROOT/release"
mkdir -p \
  "$PACKAGE_STAGE/nicokara/frontend" \
  "$PACKAGE_STAGE/nicokara/backend"

rsync -a \
  --exclude=".DS_Store" \
  "$PROJECT_ROOT/frontend/dist/standalone/" \
  "$PACKAGE_STAGE/nicokara/frontend/"
rsync -a \
  --exclude="__pycache__/" \
  --exclude="*.pyc" \
  --exclude="*.pyo" \
  "$PROJECT_ROOT/backend/app/" \
  "$PACKAGE_STAGE/nicokara/backend/app/"
cp "$PROJECT_ROOT/backend/pyproject.toml" \
  "$PACKAGE_STAGE/nicokara/backend/pyproject.toml"

tar -C "$PACKAGE_STAGE" -czf \
  "$PROJECT_ROOT/release/$RELEASE_NAME.tar.gz" nicokara

tar \
  --exclude="faster-whisper-small/.cache" \
  -C "$PROJECT_ROOT/models" \
  -czf "$PROJECT_ROOT/release/faster-whisper-small.tar.gz" \
  faster-whisper-small

tar \
  -C "$PROJECT_ROOT/models" \
  -czf "$PROJECT_ROOT/release/audio-separator-UVR_MDXNET_KARA_2.tar.gz" \
  audio-separator

(
  cd "$PROJECT_ROOT/release"
  shasum -a 256 \
    "$RELEASE_NAME.tar.gz" \
    "faster-whisper-small.tar.gz" \
    "audio-separator-UVR_MDXNET_KARA_2.tar.gz" \
    > "SHA256SUMS"
)
```

## 3. 上传并校验部署包

将以下命令中的 `SERVER_IP` 与压缩包名称替换为实际值：

```bash
scp \
  "./release/nicokara-app-YYYYMMDD-HHMMSS.tar.gz" \
  "./release/faster-whisper-small.tar.gz" \
  "./release/audio-separator-UVR_MDXNET_KARA_2.tar.gz" \
  "./release/SHA256SUMS" \
  root@SERVER_IP:/data/
```

解压前先在服务器校验文件完整性：

```bash
cd /data
sha256sum -c SHA256SUMS
```

如需使用历史一键首次部署脚本，可上传并运行（仅适用于全新安装，不会覆盖已有服务）：

```bash
scp \
  "./release/deploy-nicokara-from-data.sh" \
  root@SERVER_IP:/data/

ssh root@SERVER_IP
chmod +x /data/deploy-nicokara-from-data.sh
/data/deploy-nicokara-from-data.sh http://SERVER_IP 20260731-01
```

## 4. 准备服务器环境

以下命令以 Ubuntu 24.04 为例，安装基础依赖与 Node.js 24：

```bash
sudo apt update
sudo apt install -y \
  build-essential \
  curl \
  ffmpeg \
  fonts-noto-cjk \
  nginx \
  python3 \
  python3-venv

curl -fsSL https://deb.nodesource.com/setup_24.x \
  -o /tmp/nodesource_setup.sh
sudo -E bash /tmp/nodesource_setup.sh
sudo apt install -y nodejs

node -v
python3 --version
ffmpeg -version
```

环境最低要求：

- Node.js `>=22.13.0`（推荐 24.x）
- Python `>=3.11`
- `ffmpeg` 可从系统 `PATH` 直接调用

## 5. 解压文件并安装后端依赖

每次发布使用独立且不可变的版本目录，并通过 `/data/nicokara/current` 软链接指向当前生效版本，方便快速回滚：

```bash
RELEASE_ID="$(date +%Y%m%d-%H%M%S)"
APP_ARCHIVE="/data/nicokara-app-YYYYMMDD-HHMMSS.tar.gz"
RELEASE_DIR="/data/nicokara/releases/$RELEASE_ID"

sudo mkdir -p \
  "$RELEASE_DIR" \
  /data/nicokara/shared/data \
  /data/nicokara/shared/storage/jobs \
  /data/nicokara/shared/models

sudo tar -xzf "$APP_ARCHIVE" \
  -C "$RELEASE_DIR" \
  --strip-components=1

sudo tar -xzf /data/faster-whisper-small.tar.gz \
  -C /data/nicokara/shared/models

sudo tar -xzf /data/audio-separator-UVR_MDXNET_KARA_2.tar.gz \
  -C /data/nicokara/shared/models

sudo chown -R www-data:www-data /data/nicokara/shared

cd "$RELEASE_DIR/backend"
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -e ".[ai]"

sudo ln -sfn "$RELEASE_DIR" /data/nicokara/current
```

## 6. 配置后端环境变量与运行参数

### 工作进程与公告配置

创建 `/data/nicokara/shared/workers.toml`：

```toml
[processing]
worker_count = 3
reload_interval_seconds = 1.0
```

修改 `worker_count` 后会在 1 秒内热生效，无需重启 systemd 服务。

全站公告配置文件位于 `/data/nicokara/shared/announcement.json`，编辑后刷新网页即可生效；将 `enabled` 设为 `false` 可关闭弹窗公告。配置文件支持可选的 `history` 数组，每项包含 `id`、`title`、`publishedAt` 与 `content` 字段，用户可在公告弹窗或首页“查看公告”入口中点按“查看历史公告”浏览往期记录。

### 环境变量文件

创建 `/data/nicokara/shared/nicokara.env`：

```ini
NICOKARA_DATA_DIR=/data/nicokara/shared/data
NICOKARA_STORAGE_DIR=/data/nicokara/shared/storage/jobs
NICOKARA_ALLOWED_ORIGINS=http://SERVER_IP
NICOKARA_TRUSTED_PROXY_HOSTS=127.0.0.1,::1
NICOKARA_MAX_PENDING_JOBS=4
NICOKARA_MAX_ACTIVE_JOBS=32
NICOKARA_MAX_UPLOAD_SESSIONS=32
NICOKARA_MIN_FREE_DISK_BYTES=2147483648
NICOKARA_SHUTDOWN_TIMEOUT_SECONDS=30
NICOKARA_MAX_ACTIVE_JOBS_PER_CLIENT=2
NICOKARA_WORKER_CONFIG_PATH=/data/nicokara/shared/workers.toml
NICOKARA_WORKER_HEARTBEAT_INTERVAL_SECONDS=5
NICOKARA_PROCESSING_ENABLED=true
NICOKARA_FFMPEG_PATH=ffmpeg
NICOKARA_WHISPER_MODEL=/data/nicokara/shared/models/faster-whisper-small
NICOKARA_WHISPER_DEVICE=cpu
NICOKARA_WHISPER_COMPUTE_TYPE=int8
NICOKARA_VOCAL_REMOVAL_BACKEND=mdx
NICOKARA_VOCAL_REMOVAL_MODEL=UVR_MDXNET_KARA_2.onnx
NICOKARA_VOCAL_REMOVAL_MODEL_DIR=/data/nicokara/shared/models/audio-separator
NICOKARA_DEEPSEEK_API_KEY=
NICOKARA_ADMIN_TOKEN=请替换为随机管理员令牌
```

配置安全注意事项：

- 绑定域名并启用 HTTPS 后，务必将 `NICOKARA_ALLOWED_ORIGINS` 更新为真实来源（例如 `https://karaoke.example.com`）。
- `NICOKARA_TRUSTED_PROXY_HOSTS` 仅填写实际反向代理的 IP 或网段。默认单机部署中 Nginx 与后端同机运行，使用 `127.0.0.1,::1` 即可。请勿填写 `0.0.0.0/0`，否则客户端可伪造转发头绕过按来源限流。

运行以下命令生成随机管理员令牌并写入 `NICOKARA_ADMIN_TOKEN`（请勿将令牌提交至 Git）：

```bash
python3 -c 'import secrets; print(secrets.token_urlsafe(32))'
```

配置完成后重启后端，前往 `https://你的域名/admin` 进入管理员监控页面。队列健康探针地址为 `/api/v1/admin/queue-health`，请求须携带 `Authorization: Bearer <令牌>` 请求头。

## 7. 配置 systemd 服务

### 并发、资源限制与优雅停机

后端必须保持单个 Uvicorn 进程运行，由 `workers.toml` 统一管理处理并发；请勿通过 Uvicorn `--workers` 启动多个独立调度器。SQLite 串行校验活动任务与上传会话上限；内存队列仅保留 `NICOKARA_MAX_PENDING_JOBS` 个待执行任务，其余已上传任务持久保存在数据库中，待空位释放后自动调度。

- `NICOKARA_MAX_ACTIVE_JOBS` 限制 `UPLOADED` 与 `PROCESSING` 任务总数。
- `NICOKARA_MAX_UPLOAD_SESSIONS` 统一限制视频上传票据与音频分片会话总数。
- 创建上传会话前会按文件大小的两倍校验合并空间，并确保任务存储目录、数据库目录及系统临时目录至少剩余 `NICOKARA_MIN_FREE_DISK_BYTES` 可用空间。资源不足或队列已满时返回 `503` 与 `Retry-After: 60`，已有分片在资源恢复后可继续提交。
- 磁盘空间检查属于安全保护阈值；生产环境仍应配置反向代理的请求体上限，并持续监控产物与临时目录占用。
- 收到停机信号后，服务停止领取新任务，最多等待当前任务 `NICOKARA_SHUTDOWN_TIMEOUT_SECONDS` 秒，随后中止 FFmpeg 与 MMS 子进程并预留 `0.5` 秒回收时间。Whisper 在分段间隙响应取消，UVR 在当前推理返回后响应取消；无法强制终止的原生推理线程不会阻塞 Python 退出。等待中的任务会在重启后自动恢复，中断的处理任务会标记为失败并支持原任务重试。systemd 的 `TimeoutStopSec`（以及 Docker 的停止超时，默认 45 秒）应始终大于后端等待时间。

### 创建服务单元

创建 `/etc/systemd/system/nicokara-backend.service`：

```ini
[Unit]
Description=Nicokara FastAPI Backend
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/data/nicokara/current/backend
EnvironmentFile=/data/nicokara/shared/nicokara.env
ExecStart=/data/nicokara/current/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=3
TimeoutStopSec=45

[Install]
WantedBy=multi-user.target
```

创建 `/etc/systemd/system/nicokara-frontend.service`：

```ini
[Unit]
Description=Nicokara Frontend
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/data/nicokara/current/frontend
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
ExecStart=/usr/bin/node /data/nicokara/current/frontend/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

启用并启动服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now nicokara-backend nicokara-frontend
sudo systemctl status nicokara-backend nicokara-frontend --no-pager
```

如需提升处理吞吐，请优先调整 `/data/nicokara/shared/workers.toml` 中的 `processing.worker_count`，保持单进程架构；在部署多后端实例前，须先迁移至共享外部任务队列。

## 8. 配置 Nginx 反向代理

创建 `/etc/nginx/sites-available/nicokara`：

```nginx
server {
    listen 80;
    server_name SERVER_IP_OR_DOMAIN;

    client_max_body_size 1024m;
    add_header Cross-Origin-Opener-Policy same-origin always;
    add_header Cross-Origin-Embedder-Policy require-corp always;

    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_read_timeout 7200s;
        proxy_send_timeout 7200s;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

校验配置并重载 Nginx：

```bash
sudo ln -sfn \
  /etc/nginx/sites-available/nicokara \
  /etc/nginx/sites-enabled/nicokara
sudo nginx -t
sudo systemctl reload nginx
```

## 9. 验收服务

```bash
curl -fsS http://127.0.0.1:8000/health
curl -I http://127.0.0.1:3000/
curl -I http://SERVER_IP/

sudo journalctl -u nicokara-backend -n 100 --no-pager
sudo journalctl -u nicokara-frontend -n 100 --no-pager
```

完成基础接口检查后，前往网站上传一段短视频（推荐使用 MP4 或其他受支持容器）与日语歌词，验证完整链路：上传、注音确认、时间轴对齐、字幕生成、视频导出与下载。

## 10. 注意事项

- `faster-whisper-small` 与 `UVR_MDXNET_KARA_2.onnx` 已通过独立模型包预置，服务器运行时无需重新下载这两个模型。
- 当 `NICOKARA_DEEPSEEK_API_KEY` 为空时，读音整理仅使用本地处理器（Janome / pykakasi / alkana），不会调用外部 DeepSeek API。
- 请勿上传本地生成的 Python `.venv` 或 `frontend/node_modules`，其中包含与本地操作系统及 CPU 架构绑定的二进制文件。
- 升级前端依赖时请单独评估兼容性，避免盲目运行可能引入破坏性变更的 `npm audit fix --force`。
