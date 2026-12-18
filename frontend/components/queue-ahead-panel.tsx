import { jobPresentation } from "@/lib/job-presentation";
import type { QueueAheadEntry } from "@/types/job";

type QueueAheadPanelProps = {
  entries: QueueAheadEntry[];
  kind: "job" | "upload";
  className?: string;
};

const MAX_VISIBLE_ENTRIES = 4;

function entryLabel(entry: QueueAheadEntry, kind: "job" | "upload"): string {
  if (kind === "job") {
    return jobPresentation(entry.status, entry.stage ?? "").title;
  }
  if (entry.status === "UPLOADING") return "正在上传…";
  if (entry.status === "READY") return "正在准备上传…";
  return "等待中";
}

export function QueueAheadPanel({
  entries,
  kind,
  className,
}: QueueAheadPanelProps) {
  if (entries.length === 0) return null;
  const visible = entries.slice(0, MAX_VISIBLE_ENTRIES);
  const hidden = entries.length - visible.length;

  return (
    <section className={className}>
      <p className="text-xs font-medium text-muted-foreground">
        前方还有 {entries.length} 个任务
      </p>
      <ol className="mt-2 space-y-2">
        {visible.map((entry, index) => {
          const label = entryLabel(entry, kind);
          const progress = Math.max(0, Math.min(100, entry.progress));
          return (
            <li
              key={`${entry.position}-${index}`}
              className="flex items-center gap-3 text-xs"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-primary/40 text-[11px] font-semibold tabular-nums text-primary">
                {entry.position}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-muted-foreground">
                  {label}
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    aria-label={label}
                    className="block h-full rounded-full bg-primary transition-[width]"
                    style={{ width: `${progress}%` }}
                  />
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {progress}%
              </span>
            </li>
          );
        })}
      </ol>
      {hidden > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">另有 {hidden} 个任务</p>
      )}
    </section>
  );
}
