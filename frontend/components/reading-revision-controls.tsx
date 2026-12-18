"use client";

import { ArrowLeft, LoaderCircle } from "lucide-react";

export function ReadingRevisionControls({
  reopening,
  onReopen,
}: {
  reopening: boolean;
  onReopen: () => void;
}) {
  return (
    <section className="mt-6 border-l-2 border-primary pl-4">
      <p className="text-sm leading-6 text-muted-foreground">
        你可以基于上次存储的注音继续修改。存储后将重新生成时间轴、字幕与视频。
      </p>
      <button
        type="button"
        disabled={reopening}
        onClick={onReopen}
        className="focus-ring mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm font-semibold transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
      >
        {reopening ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <ArrowLeft className="size-4" />
        )}
        {reopening ? "正在返回…" : "返回修改假名注音"}
      </button>
    </section>
  );
}
