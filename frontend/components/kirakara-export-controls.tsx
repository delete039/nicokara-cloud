"use client";

import { CircleX, Download, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { createBrowserFileDestination } from "@/lib/browser-file-destination";
import type { KirakaraExportProfile } from "@/lib/kirakara-capabilities";
import type { KirakaraTimeline } from "@/lib/kirakara-timeline";
import type { KirakaraStyle } from "@/lib/kirakara-style";
import {
  exportKirakaraVideo,
  replaceKirakaraVideoAudio,
} from "@/lib/kirakara-video-export";
import {
  getInstrumentalAudio,
  getOrPrepareInstrumentalAudio,
} from "@/services/api";

type ExportState = "idle" | "exporting" | "completed" | "error";
type ExportPhase = "audio" | "rendering" | "replacing" | "validating";

export async function resolveExportAudio(
  jobId: string,
  vocalMode: string,
  loader: (
    jobId: string,
    signal?: AbortSignal,
  ) => Promise<File> = getOrPrepareInstrumentalAudio,
  signal?: AbortSignal,
  instrumentalReady = false,
  readyLoader: (
    jobId: string,
    signal?: AbortSignal,
  ) => Promise<File> = getInstrumentalAudio,
): Promise<File | undefined> {
  if (vocalMode !== "off") return undefined;
  return (instrumentalReady ? readyLoader : loader)(jobId, signal);
}

export function KirakaraExportControls({
  video,
  timeline,
  profile,
  style,
  jobId = "",
  vocalMode = "on",
  disabled = false,
  instrumentalReady = false,
  counterpartVideo = null,
  onCompleted,
  onExportingChange,
}: {
  video: File;
  timeline: KirakaraTimeline;
  profile: KirakaraExportProfile;
  style?: KirakaraStyle;
  jobId?: string;
  vocalMode?: string;
  disabled?: boolean;
  instrumentalReady?: boolean;
  counterpartVideo?: File | null;
  onCompleted?: (file: File | null) => void;
  onExportingChange?: (exporting: boolean) => void;
}) {
  const abortController = useRef<AbortController | null>(null);
  const [state, setState] = useState<ExportState>("idle");
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<ExportPhase>("rendering");
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState<string | null>(null);
  const [streamed, setStreamed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usesAudioSwap = Boolean(counterpartVideo);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  async function startExport() {
    if (abortController.current || disabled) return;
    const controller = new AbortController();
    abortController.current = controller;
    setState("exporting");
    onExportingChange?.(true);
    setProgress(0);
    setPhase(
      counterpartVideo
        ? vocalMode === "off" ? "audio" : "replacing"
        : vocalMode === "off" ? "audio" : "rendering",
    );
    setError(null);
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      setOutputUrl(null);
    }

    const suggestedName = `${video.name.replace(/\.[^.]+$/u, "") || "nicokara"}.${vocalMode === "off" ? "off-vocal" : "on-vocal"}.nicokara.mp4`;
    try {
      const destination = counterpartVideo
        ? await createBrowserFileDestination(suggestedName)
        : null;
      const replacementAudio = await resolveExportAudio(
        jobId,
        vocalMode,
        getOrPrepareInstrumentalAudio,
        controller.signal,
        instrumentalReady,
        getInstrumentalAudio,
      );
      let result;
      if (counterpartVideo) {
        setPhase("replacing");
        result = await replaceKirakaraVideoAudio({
          video: counterpartVideo,
          replacementAudio: vocalMode === "off" ? replacementAudio! : video,
          outputName: suggestedName,
          destination: destination ?? undefined,
          signal: controller.signal,
          onProgress: setProgress,
          onValidationStart: () => setPhase("validating"),
        });
      } else {
        setPhase("rendering");
        result = await exportKirakaraVideo({
          video,
          replacementAudio,
          outputName: suggestedName,
          timeline,
          style,
          profile,
          // Keep the first result in memory so the second mode can reuse it.
          destination: undefined,
          signal: controller.signal,
          onProgress: setProgress,
          onValidationStart: () => setPhase("validating"),
        });
      }
      setOutputName(suggestedName);
      setStreamed(result.streamed);
      if (result.file) setOutputUrl(URL.createObjectURL(result.file));
      onCompleted?.(result.file);
      setState("completed");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        setState("idle");
        setProgress(0);
      } else {
        setError(reason instanceof Error ? reason.message : "本地视频导出失败。");
        setState("error");
      }
    } finally {
      abortController.current = null;
      onExportingChange?.(false);
    }
  }

  return (
    <div className="mt-4 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        {state !== "exporting" && (
          <button
            type="button"
            onClick={startExport}
            disabled={disabled}
            aria-label={`${usesAudioSwap ? "本地替换音轨导出" : "本地导出"} ${vocalMode === "off" ? "OFF VOCAL" : "ON VOCAL"}`}
            className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            <Download className="size-4" />
            {state === "error" ? "重新导出" : usesAudioSwap ? "替换音轨导出" : "导出本地视频"}
          </button>
        )}
        {state === "exporting" && (
          <button
            type="button"
            onClick={() => abortController.current?.abort()}
            className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-destructive/40 px-4 py-2.5 text-sm font-semibold text-destructive"
          >
            <CircleX className="size-4" />
            取消导出
          </button>
        )}
        {state === "completed" && outputUrl && outputName && (
          <a
            href={outputUrl}
            download={outputName}
            className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold"
          >
            <Download className="size-4" />
            下载生成的视频
          </a>
        )}
        {state === "completed" && streamed && (
          <span className="text-sm font-medium text-primary">视频已存储</span>
        )}
      </div>

      {state === "exporting" && (
        <div className="mt-4" aria-live="polite">
          <div className="mb-2 flex items-center justify-between gap-4 text-sm">
            <span className="flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin" />
              {phase === "audio"
                ? "正在准备或下载 OFF VOCAL 伴奏…"
                : phase === "replacing"
                  ? "正在替换音轨…"
                : phase === "validating"
                  ? "正在校验输出视频…"
                  : "正在本地导出视频…"}
            </span>
            <span className="font-medium">{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {counterpartVideo
          ? vocalMode === "off" && instrumentalReady
            ? "将复用已生成的视频画面，并直接使用已分离的伴奏音轨，仅替换音轨。"
            : "将复用已生成的视频画面，仅替换音轨，不会重新渲染字幕。"
          : vocalMode === "off" && instrumentalReady
            ? "将使用已分离的伴奏音轨，不会重复分离。此步骤为串联导出的第一步。"
          : "此步骤为串联导出的第一步，会完整生成字幕画面；导出另一版本时将仅替换音轨。"}
      </p>
    </div>
  );
}
