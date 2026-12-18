export type JobTone =
  | "pending"
  | "active"
  | "success"
  | "error"
  | "canceled";

export type JobPresentation = {
  eyebrow: string;
  title: string;
  description: string;
  progressLabel: string;
  terminal: boolean;
  tone: JobTone;
};

export function jobPresentation(
  status: string,
  stage: string,
  inputMode?: "VIDEO" | "AUDIO_ONLY",
): JobPresentation {
  if (status === "CANCELED") {
    return {
      eyebrow: "已取消",
      title: "任务已停止",
      description: "任务已退出队列或处理流程，不会继续执行后续步骤。",
      progressLabel: "已取消",
      terminal: true,
      tone: "canceled",
    };
  }
  if (status === "COMPLETED") {
    return {
      eyebrow: "已完成",
      title: "ニコカラ视频已生成",
      description: "视频已准备就绪，你可以直接预览或下载。",
      progressLabel: "已完成",
      terminal: true,
      tone: "success",
    };
  }
  if (status === "SUBTITLE_GENERATED") {
    if (inputMode === "AUDIO_ONLY") {
      return {
        eyebrow: "字幕已生成",
        title: "字幕已就绪，原视频保留在本机",
        description:
          "云端时间轴已生成。重新选取原视频后，即可在浏览器中预览并导出ニコカラ视频。",
        progressLabel: "字幕已生成",
        terminal: true,
        tone: "success",
      };
    }
    return {
      eyebrow: "字幕已生成",
      title: "字幕文件已就绪",
      description: "逐字高亮与汉字假名注音已写入字幕文件。",
      progressLabel: "字幕已生成",
      terminal: true,
      tone: "success",
    };
  }
  if (status === "ALIGNED") {
    return {
      eyebrow: "时间轴已就绪",
      title: "歌词时间轴已生成",
      description: "歌词已完成与演唱时间的对齐。",
      progressLabel: "时间轴已生成",
      terminal: true,
      tone: "success",
    };
  }
  if (status === "LYRICS_PROCESSED") {
    if (stage === "READING_REVIEW_SAVING") {
      return {
        eyebrow: "正在存储注音",
        title: "正在存储假名注音…",
        description: "存储完成后将自动开始生成高精度 Mora 时间轴。",
        progressLabel: "正在存储注音…",
        terminal: false,
        tone: "active",
      };
    }
    if (stage === "READING_REVIEW_REQUIRED") {
      return {
        eyebrow: "等待确认",
        title: "请确认假名注音",
        description: "确认后，系统将按当前读音交由高精度时间轴引擎处理。",
        progressLabel: "等待确认注音",
        terminal: true,
        tone: "pending",
      };
    }
    return {
      eyebrow: "歌词已整理",
      title: "歌词与注音已整理",
      description: "歌词分句、假名读音与汉字注音已准备完成。",
      progressLabel: "歌词已整理",
      terminal: true,
      tone: "success",
    };
  }
  if (status === "TRANSCRIBED") {
    return {
      eyebrow: "识别已完成",
      title: "歌声时间分析已完成",
      description: "日语歌声与对应时间信息已分析完成。",
      progressLabel: "识别已完成",
      terminal: true,
      tone: "success",
    };
  }
  if (status === "FAILED") {
    return {
      eyebrow: "处理失败",
      title:
        stage === "REMOVING_VOCALS"
          ? "人声分离失败"
          : stage === "EXTRACTING_AUDIO"
            ? inputMode === "AUDIO_ONLY"
              ? "音频转换失败"
              : "音频提取失败"
            : stage === "RENDERING_VIDEO"
              ? "视频导出失败"
              : stage === "GENERATING_SUBTITLE"
                ? "Kirakara 字幕生成失败"
                : stage === "ALIGNING"
                  ? "歌词时间轴对齐失败"
                  : stage === "PROCESSING_LYRICS"
                    ? "歌词整理失败"
                    : "歌声时间分析失败",
      description: "服务器未能完成当前步骤。请参考下方建议检查素材或服务状态。",
      progressLabel: "处理失败",
      terminal: true,
      tone: "error",
    };
  }
  if (stage === "OFF_VOCAL_QUEUED" || stage === "INSTRUMENTAL_QUEUED") {
    return {
      eyebrow: "等待伴奏",
      title: "正在准备 OFF VOCAL…",
      description: "将复用当前任务，仅执行必要的伴奏分离与音轨替换，不会重新识别歌词或对齐时间轴。",
      progressLabel: "等待伴奏处理",
      terminal: false,
      tone: "pending",
    };
  }
  if (stage === "CLOUD_AUDIO_SWAP_QUEUED") {
    return {
      eyebrow: "音轨替换排队",
      title: "正在切换 ON / OFF VOCAL…",
      description: "将复用已生成的字幕画面，仅替换音轨，不会重新编码视频。",
      progressLabel: "等待替换音轨",
      terminal: false,
      tone: "pending",
    };
  }
  if (stage === "CLOUD_RENDER_QUEUED") {
    return {
      eyebrow: "云端导出排队",
      title: "Kirakara 视频正在排队",
      description: "原视频与调整数据已存储。轮到后，服务器将直接完成 Kirakara 嵌字与视频编码。",
      progressLabel: "等待云端导出",
      terminal: false,
      tone: "pending",
    };
  }
  if (stage === "REMOVING_VOCALS") {
    return {
      eyebrow: "人声分离",
      title: "正在分离人声与伴奏…",
      description: "服务器正在生成伴奏音轨。时间轴对齐使用原始音频，导出 OFF VOCAL 时将切换为伴奏音轨。",
      progressLabel: "正在分离人声…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "EXTRACTING_AUDIO") {
    return {
      eyebrow: "音频准备",
      title: "正在提取视频音轨…",
      description: "服务器正在读取视频音轨，以供后续分析与对齐使用。",
      progressLabel: "正在提取音频…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "TRANSCRIBING") {
    return {
      eyebrow: "歌声分析",
      title: "正在分析歌声时间…",
      description: "服务器正在生成备用歌声时间参考信息。",
      progressLabel: "正在分析歌声…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "PROCESSING_LYRICS") {
    return {
      eyebrow: "歌词整理",
      title: "正在整理歌词与注音…",
      description: "服务器正在处理歌词分句、假名读音与汉字注音。",
      progressLabel: "正在整理歌词…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "ALIGNING") {
    return {
      eyebrow: "时间轴对齐",
      title: "正在匹配歌词时间…",
      description: "服务器正在使用高精度时间轴引擎匹配人声与歌词；主模型不可用时会自动切换备用方案。",
      progressLabel: "正在对齐时间轴…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "GENERATING_SUBTITLE") {
    return {
      eyebrow: "字幕生成",
      title: "正在生成逐字高亮字幕…",
      description: "服务器正在生成逐字高亮与汉字假名注音字幕。",
      progressLabel: "正在生成字幕…",
      terminal: false,
      tone: "active",
    };
  }
  if (stage === "RENDERING_VIDEO") {
    return {
      eyebrow: "视频合成",
      title: "正在合成视频…",
      description: "服务器正在将字幕嵌入视频并编码输出，此阶段耗时可能较长。",
      progressLabel: "正在合成视频…",
      terminal: false,
      tone: "active",
    };
  }
  return {
    eyebrow: "等待处理",
    title: "任务正在排队",
    description: "素材已存储，服务器将按顺序自动开始处理。你可以保持页面打开，或保留当前链接稍后返回查看。",
    progressLabel: "等待处理",
    terminal: false,
    tone: "pending",
  };
}
