# 发布目录说明

本目录存放 Nicokara Cloud 的版本校验工具、发布打包脚本和部署模板。每次发布生成的压缩包、SHA-256 校验文件与部署说明应归档在对应版本的子目录中。

## 版本与归档规则

当前源码版本为 `v4.13`，对应的发布产物归档至 `release/artifacts/v4.13/`。本目录根目录中保留的 `v0.3.0-alpha.*` 文件属于早期历史产物，仅用于版本追溯，请勿作为当前版本的部署包使用。

修改版本元数据后，先运行一致性校验：

```bash
python release/check_version.py
```

发布产物采用以下命名结构：

```text
release/artifacts/vX.Y/nicokara-cloud-vX.Y-<shortsha>-<buildtime>.tar.gz
release/artifacts/vX.Y/deploy-nicokara-cloud-vX.Y-<shortsha>-<buildtime>.sh
release/artifacts/vX.Y/部署说明-vX.Y-<shortsha>-<buildtime>.md
```

## 通过 SSH 升级现有部署

当服务器已部署 `/data/nicokara` 服务时，可直接运行以下命令拉取并执行最新升级脚本：

```bash
curl -fsSL -H 'Accept: application/vnd.github.raw' \
  'https://api.github.com/repos/delete039/nicokara-cloud/contents/release/install-latest.sh?ref=main' | sudo bash
```

如需自定义站点地址或产物源地址，可通过环境变量覆盖：

```bash
curl -fsSL -H 'Accept: application/vnd.github.raw' \
  'https://api.github.com/repos/delete039/nicokara-cloud/contents/release/install-latest.sh?ref=main' | \
  sudo env NICOKARA_RELEASE_BASE_URL=https://api.github.com/repos/delete039/nicokara-cloud/contents/release/artifacts/v4.13 \
  bash -s -- https://your-domain.example
```

## 自定义 Python 依赖镜像

升级脚本默认使用阿里云 PyPI 镜像（`https://mirrors.aliyun.com/pypi/simple`）与 PyTorch wheel 镜像（`https://mirrors.aliyun.com/pytorch-wheels`）；当镜像缺少指定版本时自动回退至官方源。如需按服务器网络环境更换镜像，可在执行部署脚本时覆盖以下环境变量：

```bash
sudo env NICOKARA_PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple \
  NICOKARA_TORCH_WHEELS_URL=https://mirrors.aliyun.com/pytorch-wheels \
  bash deploy-nicokara-cloud-vX.Y-<shortsha>-<buildtime>.sh https://www.nicokara.icu
```
