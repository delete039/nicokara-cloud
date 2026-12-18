// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { KirakaraTimeline } from "@/lib/kirakara-timeline";
import type { Job } from "@/types/job";
import * as api from "@/services/api";
import { KirakaraCloudRenderControls } from "./kirakara-cloud-render-controls";

vi.mock("@/services/api", async (original) => ({
  ...await original<typeof import("@/services/api")>(),
  submitCloudRender: vi.fn(),
}));

afterEach(cleanup);

const timeline: KirakaraTimeline = {
  confidence: 1,
  warnings: [],
  durationMs: 0,
  lines: [],
};

it("shows the upload queue ahead while waiting for an upload slot", async () => {
  let resolve: ((job: Job) => void) | undefined;
  vi.mocked(api.submitCloudRender).mockImplementation(
    async (_jobId, _video, _review, _onProgress, _signal, onQueueUpdate) => {
      onQueueUpdate?.({
        id: "ticket-1",
        status: "WAITING",
        video_name: "song.mp4",
        video_size_bytes: 5,
        queue_position: 2,
        queue_size: 2,
        queue_ahead: [
          { position: 1, status: "UPLOADING", stage: null, progress: 45 },
        ],
        created_at: "2026-12-05",
        updated_at: "2026-12-05",
      });
      return new Promise<Job>((resolveJob) => { resolve = resolveJob; });
    },
  );

  render(
    <KirakaraCloudRenderControls
      jobId="job-1"
      video={new File(["video"], "song.mp4", { type: "video/mp4" })}
      timeline={timeline}
      onQueued={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "云端导出 ON VOCAL" }));

  expect(await screen.findByText("前方还有 1 个任务")).toBeTruthy();
  expect(screen.getAllByText("等待上传（第 2 位）").length).toBeGreaterThan(0);
  expect(screen.getByText("正在上传…")).toBeTruthy();
  expect(screen.getByText("45%")).toBeTruthy();
  expect(screen.queryByRole("progressbar", { name: "ON VOCAL 云端导出进度" })).toBeNull();

  resolve?.({
    id: "job-1",
    status: "UPLOADED",
    stage: "CLOUD_RENDER_QUEUED",
    progress: 10,
    original_video_name: "song.mp4",
    video_size_bytes: 5,
    video_sha256: "test",
    lyrics_source: "text",
    error_code: null,
    error_message: null,
    created_at: "2026-12-05",
    updated_at: "2026-12-05",
  });
});
