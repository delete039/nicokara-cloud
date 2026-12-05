import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { KirakaraTimeline } from "@/lib/kirakara-timeline";
import type { ErrorFeedback } from "@/lib/error-feedback";
import { ApiRequestError } from "@/services/api";
import {
  cloudRenderErrorFeedback,
  KirakaraCloudRenderControls,
} from "./kirakara-cloud-render-controls";

describe("KirakaraCloudRenderControls", () => {
  it("offers the render queue when local export is unsupported", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 0,
      lines: [],
    };
    const html = renderToStaticMarkup(
      <KirakaraCloudRenderControls
        jobId="job-1"
        video={new File(["video"], "song.mp4", { type: "video/mp4" })}
        timeline={timeline}
        emphasized
        onQueued={vi.fn()}
      />,
    );

    expect(html).toContain("进入云端渲染队列");
    expect(html).toContain("不会重新识别");
  });

  it("labels a completed cloud result as a rerender", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 0,
      lines: [],
    };
    const html = renderToStaticMarkup(
      <KirakaraCloudRenderControls
        jobId="job-1"
        video={new File(["video"], "song.mp4", { type: "video/mp4" })}
        timeline={timeline}
        rerender
        onQueued={vi.fn()}
      />,
    );

    expect(html).toContain("按当前设置重新云端渲染");
  });

  it("labels a cloud request as an audio swap when the other vocal version exists", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 0,
      lines: [],
    };
    const html = renderToStaticMarkup(
      <KirakaraCloudRenderControls
        jobId="job-1"
        video={new File(["video"], "song.mp4", { type: "video/mp4" })}
        timeline={timeline}
        vocalMode="off"
        audioSwapAvailable
        onQueued={vi.fn()}
      />,
    );

    expect(html).toContain("云端替换音轨");
    expect(html).toContain("沿用已完成的字幕画面");
  });

  it("keeps actionable validation guidance for the full error panel", () => {
    const feedback: ErrorFeedback = {
      title: "提交内容未通过校验",
      description: "调整后的时间轴未提供。",
      solutions: ["点击“返回修改”并检查时间轴。"],
      technicalDetails: ["HTTP 状态码：422"],
      retryable: false,
    };

    expect(cloudRenderErrorFeedback(new ApiRequestError(feedback))).toBe(
      feedback,
    );
  });

  it("shows the tasks ahead while the render waits in the processing queue", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 0,
      lines: [],
    };
    const html = renderToStaticMarkup(
      <KirakaraCloudRenderControls
        jobId="job-1"
        video={new File(["video"], "song.mp4", { type: "video/mp4" })}
        timeline={timeline}
        onQueued={vi.fn()}
        job={{
          id: "job-1",
          status: "UPLOADED",
          stage: "CLOUD_RENDER_QUEUED",
          progress: 10,
          original_video_name: "song.mp4",
          video_size_bytes: 5,
          video_sha256: "test",
          lyrics_source: "text",
          render_pending: true,
          render_vocal_mode: "on",
          queue_position: 2,
          queue_size: 2,
          queue_ahead: [
            { position: 1, status: "PROCESSING", stage: "RENDERING_VIDEO", progress: 98 },
          ],
          error_code: null,
          error_message: null,
          created_at: "2026-12-05",
          updated_at: "2026-12-05",
        }}
      />,
    );

    expect(html).toContain("排队第 2 位");
    expect(html).toContain("前面还有 1 个任务");
    expect(html).toContain("正在合成最终视频");
    expect(html).toContain("98%");
    expect(html).not.toContain("云端导出进度");
  });
});
