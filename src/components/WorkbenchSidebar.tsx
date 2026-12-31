import { convertFileSrc } from "@tauri-apps/api/core";
import { AlertCircle, CheckCircle2, Film, Music, X } from "lucide-react";
import type { I18nStrings } from "../i18n";
import { formatBytes, formatDuration, type JobProgressEvent, type JobResult, type MediaInfo } from "../types";

interface WorkbenchSidebarProps {
  items: MediaInfo[];
  selectedId: string | null;
  progressMap: Record<string, JobProgressEvent>;
  resultMap: Record<string, JobResult>;
  isProcessing: boolean;
  t: I18nStrings;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

export function WorkbenchSidebar({
  items,
  selectedId,
  progressMap,
  resultMap,
  isProcessing,
  t,
  onSelect,
  onRemove,
}: WorkbenchSidebarProps) {
  const totalInput = items.reduce((acc, i) => acc + i.sizeBytes, 0);
  const doneResults = items
    .map((i) => resultMap[i.id])
    .filter((r): r is JobResult => !!r && r.status === "done");
  const totalSaved = doneResults.reduce((acc, r) => acc + r.savedBytes, 0);
  const totalDoneIn = doneResults.reduce((acc, r) => acc + r.inputBytes, 0);
  const totalSavedPct = totalDoneIn > 0 ? (totalSaved / totalDoneIn) * 100 : 0;

  return (
    <aside
      className="flex w-[264px] shrink-0 flex-col border-r"
      style={{
        backgroundColor: "var(--surface-sidebar)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div className="flex items-center justify-between px-4 h-[40px] border-b" style={{ borderColor: "var(--border-hairline)" }}>
        <span className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>
          {t.queueTitle}
        </span>
        <span className="text-[11.5px] font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
          {items.length}
        </span>
      </div>

      <div className="adw-scroll flex-1 p-2 flex flex-col gap-1">
        {items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-4 text-center">
            <span className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              {t.queueEmpty}
            </span>
          </div>
        ) : (
          items.map((item) => {
            const selected = item.id === selectedId;
            const prog = progressMap[item.id];
            const res = resultMap[item.id];
            const pct = res?.status === "done" ? 1 : prog?.progress ?? 0;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(item.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onSelect(item.id);
                }}
                className="group relative flex flex-col gap-1.5 p-2 rounded-[8px] cursor-pointer border"
                style={{
                  backgroundColor: selected ? "var(--surface-card)" : "transparent",
                  borderColor: selected ? "var(--border-strong)" : "transparent",
                  transition: "background-color 120ms var(--ease-ui)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Thumbnail */}
                  <div
                    className="size-9 shrink-0 rounded-[6px] overflow-hidden flex items-center justify-center border"
                    style={{
                      backgroundColor: "var(--surface-input)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    {item.kind === "image" ? (
                      <img
                        src={convertFileSrc(item.path)}
                        alt=""
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    ) : item.kind === "video" ? (
                      <Film size={15} strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                    ) : (
                      <Music size={15} strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="truncate text-[12.5px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                        title={item.fileName}
                      >
                        {item.fileName}
                      </span>
                      {!isProcessing && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemove(item.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded-[4px] cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                          aria-label={`Remove ${item.fileName}`}
                        >
                          <X size={13} strokeWidth={1.75} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
                      <span>{item.ext.toUpperCase()}</span>
                      <span>·</span>
                      {res?.status === "done" ? (
                        <span style={{ color: "var(--semantic-saved)" }}>
                          {formatBytes(res.outputBytes)} ({res.savedPercent >= 0 ? `−${res.savedPercent.toFixed(0)}%` : `+${Math.abs(res.savedPercent).toFixed(0)}%`})
                        </span>
                      ) : (
                        <span>
                          {formatBytes(item.sizeBytes)}
                          {item.width && item.height ? ` · ${item.width}×${item.height}` : ""}
                          {item.durationSecs ? ` · ${formatDuration(item.durationSecs)}` : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  {res?.status === "done" && (
                    <CheckCircle2 size={14} strokeWidth={1.75} style={{ color: "var(--semantic-saved)", flexShrink: 0 }} />
                  )}
                  {res?.status === "error" && (
                    <span title={res.error || "Error"} style={{ color: "var(--semantic-danger)", flexShrink: 0 }}>
                      <AlertCircle size={14} strokeWidth={1.75} />
                    </span>
                  )}
                </div>

                {/* Signature Detail: 3px Byte-Delta / Progress Meter */}
                {(pct > 0 || res?.status === "error") && (
                  <div
                    className="h-[3px] w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--surface-raised)" }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(res?.status === "error" ? 100 : pct * 100, 4)}%`,
                        backgroundColor:
                          res?.status === "error"
                            ? "var(--semantic-danger)"
                            : res?.status === "done"
                              ? "var(--semantic-saved)"
                              : "var(--accent)",
                        transition: "width 160ms var(--ease-ui)",
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Summary Footer */}
      {items.length > 0 && (
        <div
          className="px-4 py-2.5 border-t flex items-center justify-between text-[11.5px] font-mono tabular-nums"
          style={{ borderColor: "var(--border-hairline)", color: "var(--text-muted)" }}
        >
          <span>{formatBytes(totalInput)}</span>
          {doneResults.length > 0 && (
            <span style={{ color: "var(--semantic-saved)" }}>
              −{formatBytes(Math.max(0, totalSaved))} ({totalSavedPct.toFixed(1)}%)
            </span>
          )}
        </div>
      )}
    </aside>
  );
}
