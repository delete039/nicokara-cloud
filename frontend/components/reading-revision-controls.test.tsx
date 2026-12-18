import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ReadingRevisionControls } from "./reading-revision-controls";

describe("ReadingRevisionControls", () => {
  it("offers a previous step for changing the last reviewed kana", () => {
    const html = renderToStaticMarkup(
      <ReadingRevisionControls reopening={false} onReopen={vi.fn()} />,
    );

    expect(html).toContain("返回修改假名注音");
    expect(html).toContain("基于上次存储的注音继续修改");
  });
});
