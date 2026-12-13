# Kirakara Player 上游核对与引擎合并

## 结论

本次核对基于 Kirakara Player 上游提交
`45b85d0fdaa2588183e6a76b828d0258b9cbcd4d`（2026-12-13）。

- **源码合并：完全一致。** `frontend/vendor/kirakara-player/` 中的 20 个
  `js/` 文件、`LICENSE` 和 `README.upstream.md` 共 22 个文件，与上游同一提交的
  Git blob 哈希全部一致，没有本地改写。
- **解析器：已接入。** KRL 解析直接执行 vendored 的 `parser.js` 及其依赖，
  不在项目内复制解析逻辑。
- **渲染器与导出器：只完成 vendoring，尚未接入。** 主预览和视频导出仍走项目
  自研的 `kirakara-timeline.ts`、`kirakara-canvas.ts` 链路，行为与上游不完全一致。
- 因此不能表述为“Kirakara Player 已完整照搬并完全接入”。当前准确状态是：
  **解析引擎已原样接入，渲染/导出引擎已原样入库但未接线。**

## 核对基准

- 仓库：[FMPeach/Kirakara-Player](https://github.com/FMPeach/Kirakara-Player)
- 固定提交：`45b85d0fdaa2588183e6a76b828d0258b9cbcd4d`
- 格式文档：[Kirakara-Show](https://github.com/FMPeach/Kirakara-Show)
  - `main` 分支 `docs/formats.md`
  - 分页说明提交 `f48b5cd`（2026-12-03）
  - 旧的 `Multiline-Dev` 分支已不存在，分页格式以 `main` 为准

完整性使用两种方式核对：

1. `MANIFEST.sha256` 对 22 个文件逐一校验；
2. 从 GitHub 重新浅克隆固定提交，再用 `git hash-object --no-filters` 与本地
   vendored 文件逐一比较 Git blob 哈希，结果为 **22/22 一致，0 mismatch**。

Windows 克隆会把文本文件按 `core.autocrlf` 转成 CRLF，因此不能直接用
`Get-FileHash` 比较工作区字节；上面的 Git blob 比较才是源码一致性依据。

## Vendored 文件使用状态

| 文件 | 状态 |
|---|---|
| `js/parser.js` | 已接入，`kirakara-player-parser.ts` 直接执行 |
| `js/shared/config.js` | 已接入，使用 `normalizeConfig()` 与 `getEntryBuf()` |
| `js/shared/multiline.js` | 已接入，供 `parseLyrics()` 处理分页 |
| `js/shared/title.js` | 已接入，供配置默认值与标题配置归一化 |
| `js/dom-renderer.js` | 已 vendored，未执行 |
| `js/canvas-renderer.js` | 已 vendored，未执行 |
| `js/exporter.js`、`js/codec.js`、`js/muxer.js` | 已 vendored，未执行 |
| `js/export/*` | 已 vendored，未执行 |
| `js/shared/fonts.js`、`measure.js`、`parser.js`、`progress.js`、`utils.js` | 已 vendored，当前解析适配器不依赖；接入上游渲染/导出器时需要 |

`frontend/components/kirakara-dom-frame.tsx` 是项目自研的测试用 DOM 帧，
**不是**上游 `dom-renderer.js`，主预览也没有使用它；它目前不渲染罗马音。

## 解析器接入

`frontend/lib/kirakara-player-parser.ts` 在隔离作用域中加载：

```text
vendored js/shared/title.js
vendored js/shared/config.js
vendored js/shared/multiline.js
vendored js/parser.js
```

然后调用上游的 `normalizeConfig()`、`getEntryBuf()` 和 `parseLyrics()`。
适配器只负责：

- 按 Player 导入器的规则分离 `config { ... }` 和歌词正文；
- 处理 config JSON 的尾随逗号；
- 在 config JSON 损坏时保留歌词正文并回到默认配置；
- 把 Player 的结构化结果转换成 TypeScript 类型。

`splitKirakaraPlayerProject()` 复刻了 Player 的导入边界：

```text
/^config\s*\{/m
→ 花括号配对找到 config 结束位置
→ 删除 config 后对剩余正文 trim()
```

这一步是必要的：config 中的 `songTitle` 等字符串可能包含
`[00:01:00]` 形式的时间文本，直接送入 `parseLyrics()` 会被误识别为歌词。
适配器测试已覆盖该场景、尾随逗号和空行。

## KRL 导出对齐

KRL 正文固定为：

```text
config { ... }


LRC 正文（可以是行内注音）
```

注音使用上游支持的行内格式 `{主字|か>ろ}`，不再输出 `@RubyN` 标签。
为保持 Player 的解析时间，导出器遵守以下规则：

- 每个普通字符（包括标点、空格、非假名文本）都写入自己的时间边界；
- 注音块内保留假名/罗马音的时间标签；
- 使用 `emittedEndMs` 防止 gap、尾音或标点让时间倒退；
- 混合汉字/假名 ruby run 时按实际读音边界拆分；
- 非假名的非均分时间不会被 Player 重新均分；
- 普通文本中的 `\` 和 `【` 会转义，避免被误读为角色标签；
- 空行不写入无意义时间戳，下载校验只统计 Player 可解析的非空行；
- 下载前对解析结果的**行数和逐行文本**同时校验，防止字符被静默吞掉。

本轮核对中发现并修复的实际问题：

- config 块内的 `[00:01:00]` 被当成歌词；
- 标点/空格导致时间戳回退，甚至让前一个字符变成零宽；
- 只给假名逐字打时间戳，导致汉字/拉丁文本的非均分时间丢失；
- 混合汉字/假名 ruby run 的时间边界错位；
- 普通 `【@...】` 文本被误写成角色标签；
- 指示灯方向与上游相反（上游视觉为最右侧先消失）；
- 含空行的工程因源行数多于 Player 可解析行数而无法下载。

固定回归测试位于：

- `frontend/lib/kirakara-player-parity.test.ts`
- `frontend/lib/kirakara-project.test.ts`
- `frontend/lib/kirakara-timeline.test.ts`
- `frontend/vendor/kirakara-player/vendor.test.ts`

## 尚未接线或未完全一致的部分

### 渲染器

当前主预览路径是：

```text
KirakaraPreview
→ KirakaraCanvasFrame
→ frontend/lib/kirakara-canvas.ts
→ frontend/lib/kirakara-timeline.ts
```

它没有执行上游 `dom-renderer.js` 或 `canvas-renderer.js`。已知差异：

| 能力 | 上游 Player | 当前项目 |
|---|---|---|
| 主注音 | 支持 | 支持，但 ruby 进度是自研近似算法，未逐行移植 `calcGroupedProgress` |
| 第二层注音 `ruby2` | 支持 | 未渲染；KRL config 有字段，时间轴/画布没有数据通路 |
| 角色标签、`characterProfiles`、角色图片 | 支持 | 未实现 |
| `songTitle` 标题层、prelude 背景 | 支持 | 未实现 |
| 显式分页 `【>LRC】` | 解析与渲染支持 | 解析器支持；导出与预览不生成/不消费分页标记 |
| ruby isolate/avoidance | 完整实现 | 仅有简化的标签避让 |
| DOM 预览 | 上游 `dom-renderer.js` | 项目自研 DOM 帧仅测试使用，且没有罗马音 |

### 时间轴与淡出

- `ENTRY_BUFFER_MS` 固定为 `666 + 500 + 3000 = 4166ms`，没有按任意 config
  动态调用 `getEntryBuf()`；这与当前固定 KRL 模板一致，但不等同于上游的通用配置。
- 未实现上游的 `slotReplacedTime` 裁剪；同一显示槽的上一行在某些长间奏场景下
  会比 Player 更早消失，无法完整复现 Player 的交叉淡出。
- 走字保护始终启用；上游仅在 `indicatorEnabled` 时启用。
- 指示灯的方向已与上游一致（右侧先消失），但尺寸、间距、描边、颜色和
  `indicatorFadeRatio` 仍是固定值，没有跟随任意 config。

### KRL config 默认值

项目当前沿用 SUG 模板值，**不是**上游 `CONFIG_DEFAULTS`。KRL 会显式写入这些值，
所以 Player 打开工程时会按工程配置渲染，而不是回落到上游默认值：

| 字段 | 项目输出 | 上游默认 |
|---|---|---|
| `fontFamily` | 项目样式默认（`Noto Sans JP` 等） | `'Microsoft YaHei', sans-serif` |
| `rubyBold` | `true` | `false` |
| `ruby2Size` | `22` | `20` |
| `ruby2Offset` | `3` | `4` |
| `ruby2LetterSpacing` | `1` | `4` |
| `ruby2Bold` | `true` | `false` |
| `ruby2StrokeWidth` | `2` | `3` |
| `indicatorFillColor` | `#ebebeb` | `#ffffff` |
| `bgColor` | `#008000` | `#005500` |
| `roleLabelSuffix` | `：` | `""` |

这些差异由 `kirakara-project.test.ts` 明确断言，属于历史模板选择，不是偶然遗漏。

## 已知 KRL 格式限制

上游 lexer 没有为 `{`、`|`、`}`、`[` 提供通用转义：

- 普通歌词中若出现完整的 `{...|...}`，会被 Player 当作行内注音；
- 普通歌词中若出现 `[mm:ss:cc]` 形式，会被当作时间标签；
- 角色标签可以通过 `\【` 转义，但上述结构无法在不改变可见文本的前提下转义。

项目的下载校验会比较逐行文本；遇到这类无法表示的歌词时会拒绝下载，而不是
静默生成缺字工程。若未来需要支持，必须扩展 KRL 格式或与上游协调转义规则。

## 同步与验证

同步命令：

```powershell
cd frontend
node scripts/sync-kirakara-player.mjs                 # 上游 main
node scripts/sync-kirakara-player.mjs --ref <commit>  # 固定提交
node scripts/sync-kirakara-player.mjs --source ..\work\Kirakara-Player-reference
npm.cmd test -- vendor/kirakara-player/vendor.test.ts
```

同步后必须复核 `UPSTREAM.json`、`MANIFEST.sha256` 和格式文档差异，再决定是否
调整 `kirakara-project.ts` 的导出格式。不要用 `D:\study\kirakara-player-reference`
判断当前上游一致性；该目录是停在 `d33151d` 的旧参考。

本次验证结果：

- vendored 文件：22/22 与上游 `45b85d0` 的 Git blob 哈希一致；
- 定向测试：`kirakara-project`、`kirakara-player-parity`、`kirakara-timeline`、
  `vendor`、`kirakara-project-download` 共 50 项通过；
- `npm.cmd run typecheck`、`npm.cmd run lint`、`npm.cmd run build` 通过；
- 全量前端测试：522 通过、3 失败；失败项为尚未完成的桌面版下载页与首页入口
  断言，与本次 Kirakara 移植无关；
- `python release/check_version.py` 输出 `Version OK: v4.13`。
