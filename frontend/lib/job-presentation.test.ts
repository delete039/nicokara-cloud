import { describe, expect, it } from "vitest";

describe("jobPresentation", () => {
  it("maps Phase 3 and 4 stages to user-facing states", async () => {
    let jobPresentation: (
      status: string,
      stage: string,
    ) => {
      eyebrow: string;
      title: string;
      description: string;
      progressLabel: string;
      terminal: boolean;
      tone: string;
    };
    try {
      ({ jobPresentation } = await import("./job-presentation"));
    } catch {
      expect.fail("Phase 3 job presentation is not implemented");
    }

    expect(jobPresentation("PROCESSING", "EXTRACTING_AUDIO")).toMatchObject({
      eyebrow: "音频准备",
      title: "正在提取视频音轨…",
      progressLabel: "正在提取音频…",
      terminal: false,
      tone: "active",
    });
    expect(jobPresentation("PROCESSING", "REMOVING_VOCALS")).toMatchObject({
      eyebrow: "人声分离",
      title: "正在分离人声与伴奏…",
      progressLabel: "正在分离人声…",
      terminal: false,
      tone: "active",
    });
    expect(jobPresentation("UPLOADED", "UPLOAD_COMPLETE")).toMatchObject({
      eyebrow: "等待处理",
      title: "任务正在排队",
      progressLabel: "等待处理",
      terminal: false,
      tone: "pending",
    });
    expect(jobPresentation("FAILED", "REMOVING_VOCALS")).toMatchObject({
      title: "人声分离失败",
      terminal: true,
      tone: "error",
    });
    expect(jobPresentation("PROCESSING", "TRANSCRIBING")).toMatchObject({
      title: "正在分析歌声时间…",
      progressLabel: "正在分析歌声…",
      terminal: false,
      tone: "active",
    });
    expect(jobPresentation("TRANSCRIBED", "TRANSCRIPTION_COMPLETE")).toMatchObject({
      title: "歌声时间分析已完成",
      progressLabel: "识别已完成",
      terminal: true,
      tone: "success",
    });
    expect(jobPresentation("PROCESSING", "PROCESSING_LYRICS")).toMatchObject({
      title: "正在整理歌词与注音…",
      progressLabel: "正在整理歌词…",
      terminal: false,
      tone: "active",
    });
    expect(
      jobPresentation("LYRICS_PROCESSED", "LYRIC_PROCESSING_COMPLETE"),
    ).toMatchObject({
      title: "歌词与注音已整理",
      progressLabel: "歌词已整理",
      terminal: true,
      tone: "success",
    });
    expect(
      jobPresentation("LYRICS_PROCESSED", "READING_REVIEW_REQUIRED"),
    ).toMatchObject({
      title: "请确认假名注音",
      progressLabel: "等待确认注音",
      terminal: true,
      tone: "pending",
    });
    expect(
      jobPresentation("LYRICS_PROCESSED", "READING_REVIEW_SAVING"),
    ).toMatchObject({
      title: "正在存储假名注音…",
      progressLabel: "正在存储注音…",
      terminal: false,
      tone: "active",
    });
    expect(jobPresentation("FAILED", "TRANSCRIBING")).toMatchObject({
      title: "歌声时间分析失败",
      terminal: true,
      tone: "error",
    });
    expect(jobPresentation("PROCESSING", "ALIGNING")).toMatchObject({
      title: "正在匹配歌词时间…",
      progressLabel: "正在对齐时间轴…",
      terminal: false,
      tone: "active",
    });
    expect(jobPresentation("ALIGNED", "ALIGNMENT_COMPLETE")).toMatchObject({
      title: "歌词时间轴已生成",
      progressLabel: "时间轴已生成",
      terminal: true,
      tone: "success",
    });
    expect(jobPresentation("FAILED", "ALIGNING")).toMatchObject({
      title: "歌词时间轴对齐失败",
      terminal: true,
      tone: "error",
    });
    expect(jobPresentation("PROCESSING", "GENERATING_SUBTITLE")).toMatchObject({
      title: "正在生成逐字高亮字幕…",
      progressLabel: "正在生成字幕…",
      terminal: false,
      tone: "active",
    });
    expect(
      jobPresentation("SUBTITLE_GENERATED", "SUBTITLE_GENERATION_COMPLETE"),
    ).toMatchObject({
      title: "字幕文件已就绪",
      progressLabel: "字幕已生成",
      terminal: true,
      tone: "success",
    });
    expect(jobPresentation("FAILED", "GENERATING_SUBTITLE")).toMatchObject({
      title: "Kirakara 字幕生成失败",
      terminal: true,
      tone: "error",
    });
    expect(jobPresentation("PROCESSING", "RENDERING_VIDEO")).toMatchObject({
      title: "正在合成视频…",
      progressLabel: "正在合成视频…",
      terminal: false,
      tone: "active",
    });
    expect(
      jobPresentation("COMPLETED", "VIDEO_RENDERING_COMPLETE"),
    ).toMatchObject({
      title: "ニコカラ视频已生成",
      progressLabel: "已完成",
      terminal: true,
      tone: "success",
    });
    expect(jobPresentation("FAILED", "RENDERING_VIDEO")).toMatchObject({
      title: "视频导出失败",
      terminal: true,
      tone: "error",
    });
    expect(jobPresentation("CANCELED", "CANCELED_BY_USER")).toMatchObject({
      eyebrow: "已取消",
      title: "任务已停止",
      progressLabel: "已取消",
      terminal: true,
      tone: "canceled",
    });
  });

  it("explains that audio-only jobs finish with subtitles while video stays local", async () => {
    const { jobPresentation } = await import("./job-presentation");
    expect(
      jobPresentation(
        "SUBTITLE_GENERATED",
        "SUBTITLE_GENERATION_COMPLETE",
        "AUDIO_ONLY",
      ),
    ).toMatchObject({
      title: "字幕已就绪，原视频保留在本机",
      description: expect.stringContaining("重新选取原视频"),
      terminal: true,
      tone: "success",
    });
    expect(
      jobPresentation(
        "SUBTITLE_GENERATED",
        "SUBTITLE_GENERATION_COMPLETE",
        "AUDIO_ONLY",
      ).description,
    ).toContain("导出");
  });

  it("identifies a reviewed Kirakara video waiting for cloud rendering", async () => {
    const { jobPresentation } = await import("./job-presentation");
    expect(
      jobPresentation("UPLOADED", "CLOUD_RENDER_QUEUED", "AUDIO_ONLY"),
    ).toMatchObject({
      title: "Kirakara 视频正在排队",
      progressLabel: "等待云端导出",
      terminal: false,
      tone: "pending",
    });
  });

  it("describes audio-only extraction failures as audio conversion failures", async () => {
    const { jobPresentation } = await import("./job-presentation");

    expect(
      jobPresentation("FAILED", "EXTRACTING_AUDIO", "AUDIO_ONLY"),
    ).toMatchObject({
      title: "音频转换失败",
      terminal: true,
      tone: "error",
    });
  });

  it("describes failures for a deployed server instead of a local setup", async () => {
    const { jobPresentation } = await import("./job-presentation");

    const presentation = jobPresentation("FAILED", "TRANSCRIBING");

    expect(presentation.description).toContain("服务器");
    expect(presentation.description).not.toContain("本地依赖");
  });

  it("explains active stages without exposing internal stage codes", async () => {
    const { jobPresentation } = await import("./job-presentation");

    const presentation = jobPresentation("PROCESSING", "RENDERING_VIDEO");

    expect(presentation.description).toContain("服务器");
    expect(presentation.description).toContain("耗时可能较长");
    expect(presentation.description).not.toContain("FFmpeg");
    expect(presentation.progressLabel).not.toContain("RENDERING_VIDEO");
  });

  it("uses the same vocal mode label as the upload form", async () => {
    const { jobPresentation } = await import("./job-presentation");

    const presentation = jobPresentation("PROCESSING", "REMOVING_VOCALS");

    expect(presentation.description).toContain("OFF VOCAL");
    expect(presentation.description).toContain("原始音频");
    expect(presentation.description).not.toContain("人声音轨用于提高歌词对齐精度");
  });

  it("presents the current high-accuracy alignment flow", async () => {
    const { jobPresentation } = await import("./job-presentation");

    const presentation = jobPresentation("PROCESSING", "ALIGNING");

    expect(presentation.description).toContain("高精度时间轴引擎");
    expect(presentation.description).toContain("备用");
    expect(presentation.description).not.toContain("Whisper");
  });

  it("describes reading confirmation without naming an outdated primary engine", async () => {
    const { jobPresentation } = await import("./job-presentation");

    expect(
      jobPresentation("LYRICS_PROCESSED", "READING_REVIEW_REQUIRED").description,
    ).toContain("高精度时间轴引擎");
    expect(
      jobPresentation("LYRICS_PROCESSED", "READING_REVIEW_SAVING").description,
    ).toContain("高精度 Mora 时间轴");
  });
});
