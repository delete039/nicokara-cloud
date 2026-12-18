# FA-Kara / MMS_FA 对齐基准指南

本文档说明如何使用基准评估工具，将 `whisper_mora` 与 `fa_kara_mms` 输出的时间轴同人工校准基线进行对比，统计 Mora 误差、失败率、平均耗时和峰值内存。由于音频与歌词可能涉及版权，仓库仅提供清单格式模板，不包含测试素材。

## 准备样本清单

为每首测试歌曲准备三份结构一致的 `timeline.json` 文件：

- `reference.timeline.json`：人工逐 Mora 校准的参考时间轴。
- `whisper.timeline.json`：关闭 FA-Kara 后生成的时间轴。
- `mms.timeline.json`：启用 FA-Kara 后生成的时间轴。

拷贝 [ALIGNMENT_BENCHMARK.example.json](./ALIGNMENT_BENCHMARK.example.json) 为本地清单，填入各文件路径、实际耗时与峰值 RSS 内存。清单中的相对路径以清单文件所在目录为基准。

## 生成基准报告

在 `backend` 目录运行：

```bash
python -m app.alignment.benchmark_cli \
  ../docs/quality/ALIGNMENT_BENCHMARK.json \
  --output ../alignment-benchmark-report.json
```

报告按对齐引擎分别汇总以下指标：

- 样本总数、成功数与失败率。
- Mora 起止时间的平均绝对误差与中位绝对误差。
- 单个时间点的最大绝对误差。
- 每首歌曲的 P95 时间点误差（最近秩法）以及全部歌曲的 P95 均值。
- 平均处理耗时与样本峰值 RSS 内存。

### 统计口径说明

- 平均误差按歌曲等权计算；`median_absolute_error_ms` 为各歌曲中位数的算术平均值，而非将所有歌曲的 Mora 合并后再取中位数。
- 含有实测资源数据的失败任务仍计入资源统计。
- 未采集的耗时或内存字段请填写 `null`，切勿使用 `0` 占位。
- 本工具仅比对已有时间轴文件，不会调用对齐模型或自动采集运行资源。

## 完整性校验与质量门禁

清单顶层的 `engines` 字段定义本轮参与评测的引擎集合。以下情况均会触发失败或校验拒绝：

- 某首歌曲缺少任一参评引擎的结果。
- 标为 `fa_kara_mms` 的结果实际触发了 Whisper 降级回退。
- 清单为空、样本名重复、时间区间无效，或耗时与内存为负数及非有限值。

生成的报告会自动记录清单文件与每份时间轴的 SHA-256 摘要，方便确认多轮评测是否基于同一批数据。

你可以在清单的 `limits` 字段中配置质量阈值：`max_failure_rate`、`max_mean_absolute_error_ms`、`max_mean_case_p95_absolute_error_ms`、`max_mean_elapsed_seconds` 与 `max_peak_rss_mb`。默认要求失败率为 `0`，其余阈值按项目基线设定。启用资源阈值后，任一样本缺失对应测量数据均会导致质量门禁不通过。若某模型运行失败，可在结果中填写 `error`，同时保留已记录的耗时与峰值内存。

使用 `--strict` 选项执行严格门禁检查：

```bash
python -m app.alignment.benchmark_cli \
  ../docs/quality/ALIGNMENT_BENCHMARK.json \
  --output ../alignment-benchmark-report.json --strict
```

- 质量检查未通过时，`--strict` 仍会写出完整报告，并以退出码 `1` 结束。
- 清单格式无效时，进程以退出码 `2` 结束。
- 不启用 `--strict` 时，未通过项目仍会完整记录在报告的 `quality_gate` 字段中。

仓库附带的示例清单不包含真实音频与人工标注，直接运行将输出文件缺失报告。单元测试使用构造数据验证统计和门禁逻辑，不能替代真实歌曲的准确率评估。

进行横向对比时，请保持同一批样本的音频、歌词、人工参考时间轴、UVR 模型及各项配置完全一致。仅当 FA-Kara 在真实歌曲集上的误差显著降低且资源开销可控时，才应维持其默认启用状态。
