import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { QueueAheadPanel } from "./queue-ahead-panel";

describe("QueueAheadPanel", () => {
  it("labels job entries with the same presentation as the task page", () => {
    const html = renderToStaticMarkup(
      <QueueAheadPanel
        kind="job"
        entries={[
          {
            position: 1,
            status: "PROCESSING",
            stage: "ALIGNING",
            progress: 64,
          },
          {
            position: 2,
            status: "UPLOADED",
            stage: "UPLOAD_COMPLETE",
            progress: 0,
          },
        ]}
      />,
    );

    expect(html).toContain("前方还有 2 个任务");
    expect(html).toContain("正在匹配歌词时间…");
    expect(html).toContain("任务正在排队");
    expect(html).toContain("64%");
    expect(html).toContain("0%");
  });

  it("labels upload entries by their queue status", () => {
    const html = renderToStaticMarkup(
      <QueueAheadPanel
        kind="upload"
        entries={[
          { position: 1, status: "UPLOADING", stage: null, progress: 50 },
          { position: 2, status: "READY", stage: null, progress: 0 },
          { position: 3, status: "WAITING", stage: null, progress: 0 },
        ]}
      />,
    );

    expect(html).toContain("前方还有 3 个任务");
    expect(html).toContain("正在上传…");
    expect(html).toContain("正在准备上传…");
    expect(html).toContain("等待中");
    expect(html).toContain("50%");
  });

  it("renders nothing for an empty queue", () => {
    expect(
      renderToStaticMarkup(<QueueAheadPanel kind="job" entries={[]} />),
    ).toBe("");
  });

  it("caps the visible rows and summarizes the rest", () => {
    const html = renderToStaticMarkup(
      <QueueAheadPanel
        kind="job"
        entries={Array.from({ length: 7 }, (_, index) => ({
          position: index + 1,
          status: "PROCESSING",
          stage: "ALIGNING",
          progress: 10,
        }))}
      />,
    );

    expect(html).toContain("前方还有 7 个任务");
    expect(html).toContain("另有 3 个任务");
    expect(html.match(/role="progressbar"/g)).toHaveLength(4);
  });
});
