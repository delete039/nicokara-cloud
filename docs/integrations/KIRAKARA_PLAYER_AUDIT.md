# Kirakara Player 上游核对与引擎合并

本文档记录 Kirakara Player 上游源码的入库核对结果、解析器接入方式、KRL 导出对齐规则以及尚未接线的渲染与导出差异。

## 核对结论

本次核对基于 Kirakara Player 上游提交 `45b85d0fdaa2588183e6a76b828d0258b9cbcd4d`（2026-12-13）：

- **源码一致性**：`frontend/vendor/kirakara-player/` 中的 20 个 `js/` 源码文件、`LICENSE` 与 `README.upstream.md`（共 22 个文件）与上游同一提交的 Git blob 哈希完全一致，无本地改写。
- **解析器状态**：已原样接入。KRL 解析直接执行入库的 `parser.js` 及其依赖模块，不在项目内重复实现解析逻辑。
- **渲染器与导出器状态**：已完成源码入库，但尚未接入主流程。当前预览与本地视频导出继续使用项目自研的 `kirakara-timeline.ts` 与 `kirakara-canvas.ts` 链路，细节与上游尚不完全一致。

因此，当前准确状态为：**解析引擎已原样接入，渲染与导出引擎已原样入库但尚未接线**。

## 核对基准与完整性校验

- **上游仓库**：[FMPeach/Kirakara-Player](https://github.com/FMPeach/Kirakara-Player)
- **固定提交**：`45b85d0fdaa2588183e6a76b828d0258b9cbcd4d`
- **格式文档**：[Kirakara-Show](https://github.com/FMPeach/Kirakara-Show)（`main` 分支 `docs/formats.md`，分页说明提交 `f48b5cd`，2026-12-03；旧 `Multiline-Dev` 分支已移除，分页格式以 `main` 为准）

完整性通过以下两项校验确认：

1. 使用 `MANIFEST.sha256` 逐一校验全部 22 个入库文件。
2. 从 GitHub 浅克隆固定提交，并使用 `git hash-object --no-filters` 逐一比对 Git blob 哈希，结果为 22/22 完全一致。

在 Windows 环境下，Git 可能受 `core.autocrlf` 影响将工作区文本转换为 CRLF，因此不能直接以工作区字节的 `Get-FileHash` 作为一致性依据，须以上述 Git blob 哈希比对为准。

## 入库文件使用状态

| 文件 | 使用状态 |
| --- | --- |
| `js/parser.js` | 已接入，由 `kirakara-player-parser.ts` 直接调用 |
| `js/shared/config.js` | 已接入，调用 `normalizeConfig()` 与 `getEntryBuf()` |
| `js/shared/multiline.js` | 已接入，供 `parseLyrics()` 处理分页 |
| `js/shared/title.js` | 已接入，用于配置默认值与标题配置归一化 |
| `js/dom-renderer.js` | 已入库，未接线 |
| `js/canvas-renderer.js` | 已入库，未接线 |
| `js/exporter.js`、`js/codec.js`、`js/muxer.js` | 已入库，未接线 |
| `js/export/*` | 已入库，未接线 |
| `js/shared/fonts.js`、`measure.js`、`parser.js`、`progress.js`、`utils.js` | 已入库；当前解析适配器不依赖，待接入上游渲染与导出器时启用 |

`frontend/components/kirakara-dom-frame.tsx` 属于项目自研的测试用 DOM 帧，并非上游 `dom-renderer.js`，主预览未使用该组件，且目前不支持渲染罗马音。

## 解析器接入方式

`frontend/lib/kirakara-player-parser.ts` 在隔离作用域中按以下顺序加载上游脚本：

```text
js/shared/title.js
js/shared/config.js
js/shared/multiline.js
js/parser.js
```

随后调用上游的 `normalizeConfig()`、`getEntryBuf()` 与 `parseLyrics()`。适配层仅负责：

- 按上游导入规则分离 `config { ... }` 与歌词正文。
- 兼容 `config` JSON 中的尾随逗号。
- 当 `config` JSON 损坏时保留歌词正文并回退至默认配置。
- 将上游解析结果转换为强类型 TypeScript 结构。

`splitKirakaraPlayerProject()` 按以下流程隔离配置块：

```text
匹配 /^config\s*\{/m
-> 通过花括号配对定位 config 结束位置
-> 移除 config 块后对剩余正文执行 trim()
```

隔离 `config` 块可防止 `songTitle` 等字段中出现的 `[00:01:00]` 样式文本被 `parseLyrics()` 误判为歌词时间标签。相关回归测试已覆盖该场景、尾随逗号与空行。

## KRL 导出规范与修复记录

导出的 KRL 文件固定采用以下结构：

```text
config { ... }


LRC 逐字正文（含行内注音）
```

注音统一采用上游支持的行内语法 `{主字|か>ろ}`，不再输出 `@RubyN` 标签。为与上游解析时间保持一致，导出器遵循以下规则：

- 为每个普通字符（含标点、空格与非假名文本）独立写入时间边界。
- 在注音块内保留假名与罗马音的时间标签。
- 通过 `emittedEndMs` 保证时间单调递增，避免间隙、尾音或标点导致时间戳回退。
- 遇到混合汉字与假名的 Ruby 片段时，按实际读音边界拆分。
- 保留非假名文本的非均分时间，防止被上游解析器重新均分。
- 对普通文本中的 `\` 与 `【` 执行转义，避免被误识别为角色标签。
- 不为空行写入无意义时间戳；下载前校验仅统计上游可解析的非空行。
- 下载前同时校验解析结果的**非空行数**与**逐行文本**，防止字符被静默丢弃。

本轮核对已发现并修复以下问题：

- `config` 块中的 `[00:01:00]` 被误判为歌词行。
- 标点或空格导致时间戳回退，使前序字符宽度归零。
- 仅对假名逐字打时间戳，导致汉字与拉丁文本的非均分时间丢失。
- 混合汉字与假名 Ruby 片段的时间边界错位。
- 普通 `【@...】` 文本被误识别为角色标签。
- 段落指示灯消失方向与上游相反（现已修正为右侧先消失）。
- 含空行的工程因源行数多于可解析行数而被误判校验失败。

相关回归测试位于：

- `frontend/lib/kirakara-player-parity.test.ts`
- `frontend/lib/kirakara-project.test.ts`
- `frontend/lib/kirakara-timeline.test.ts`
- `frontend/vendor/kirakara-player/vendor.test.ts`

## 尚未接线或存在差异的功能

### 渲染器

当前主预览链路如下，尚未调用上游 `dom-renderer.js` 或 `canvas-renderer.js`：

```text
KirakaraPreview
-> KirakaraCanvasFrame
-> frontend/lib/kirakara-canvas.ts
-> frontend/lib/kirakara-timeline.ts
```

已知差异如下：

| 能力 | 上游 Kirakara Player | 当前项目实现 |
| --- | --- | --- |
| 主注音 | 完整支持 | 已支持，但注音走字进度采用自研近似算法，未移植 `calcGroupedProgress` |
| 第二层注音 `ruby2` | 支持 | 仅写入 KRL `config` 字段，预览与画布尚未接入数据通路 |
| 角色标签、`characterProfiles` 与角色图片 | 支持 | 尚未实现 |
| `songTitle` 标题层与前奏背景 | 支持 | 尚未实现 |
| 显式分页 `【>LRC】` | 解析与渲染均支持 | 解析器已支持，预览与导出暂不生成或消费分页标记 |
| Ruby 避让与隔离 | 完整实现 | 仅提供简化版避让 |
| DOM 预览 | 上游 `dom-renderer.js` | 自研 DOM 帧仅用于测试，不含罗马音 |

### 时间轴缓冲与指示灯

- `ENTRY_BUFFER_MS` 当前固定为 `666 + 500 + 3000 = 4166 ms`，未根据任意 `config` 动态调用 `getEntryBuf()`；该值与项目固定 KRL 模板一致，但不等同于上游的通用动态配置。
- 尚未实现上游的 `slotReplacedTime` 裁剪逻辑；在部分长间奏场景下，同一显示槽的上一行会比上游更早消失，无法完全复现交叉淡出效果。
- 走字保护始终启用；上游仅在 `indicatorEnabled` 开启时启用。
- 段落指示灯消失方向已与上游一致（右侧先消失），但尺寸、间距、描边、颜色与 `indicatorFadeRatio` 仍为固定值，未跟随任意 `config` 变化。

### KRL 默认配置差异

项目沿用既有 SUG 模板默认值，而非上游 `CONFIG_DEFAULTS`。由于导出时会显式写入全部配置字段，上游播放器打开 `.krl` 时会直接应用工程内配置，不会回退至上游默认值：

| 字段 | 项目输出值 | 上游默认值 |
| --- | --- | --- |
| `fontFamily` | 项目样式默认（如 `Noto Sans JP`） | `'Microsoft YaHei', sans-serif` |
| `rubyBold` | `true` | `false` |
| `ruby2Size` | `22` | `20` |
| `ruby2Offset` | `3` | `4` |
| `ruby2LetterSpacing` | `1` | `4` |
| `ruby2Bold` | `true` | `false` |
| `ruby2StrokeWidth` | `2` | `3` |
| `indicatorFillColor` | `#ebebeb` | `#ffffff` |
| `bgColor` | `#008000` | `#005500` |
| `roleLabelSuffix` | `：` | `""` |

以上差异已由 `kirakara-project.test.ts` 显式断言，属于既有模板约定而非遗漏。

## 已知 KRL 语法限制

上游词法分析器尚未为 `{`、`|`、`}` 与 `[` 提供通用转义语法：

- 普通歌词中若包含完整的 `{...|...}`，会被上游解析器识别为行内注音。
- 普通歌词中若包含 `[mm:ss:cc]`，会被识别为时间标签。
- 角色标签可通过 `\【` 转义，但上述两类语法无法在不改动可见文本的前提下转义。

下载前校验会逐行比对解析文本；遇到无法准确表示的歌词结构时，系统会拒绝生成并提示错误，避免静默产出缺字工程。后续如需支持此类文本，须扩展 KRL 格式并与上游协同约定转义规则。

## 同步脚本与验证记录

在 `frontend` 目录运行以下命令同步上游源码并校验完整性：

```powershell
cd frontend
node scripts/sync-kirakara-player.mjs                 # 同步上游 main 分支
node scripts/sync-kirakara-player.mjs --ref <commit>  # 同步指定提交
node scripts/sync-kirakara-player.mjs --source ..\work\Kirakara-Player-reference
npm test -- vendor/kirakara-player/vendor.test.ts
```

完成同步后，务必核对 `UPSTREAM.json`、`MANIFEST.sha256` 与格式文档变更，再决定是否调整 `kirakara-project.ts` 的导出格式。请勿使用停留在 `d33151d` 的旧参考目录判断当前上游一致性。

### v4.13 核对验证结果

- **入库文件校验**：22/22 文件与上游 `45b85d0` 的 Git blob 哈希完全一致。
- **定向测试**：`kirakara-project`、`kirakara-player-parity`、`kirakara-timeline`、`vendor` 与 `kirakara-project-download` 共 50 项测试通过。
- **代码检查与构建**：TypeScript 类型检查、ESLint 与生产构建均通过。
- **版本校验**：`python release/check_version.py` 通过（`Version OK: v4.13`）。
