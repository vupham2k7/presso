import {
  CheckCircle,
  FilmStrip,
  FolderOpen,
  MusicNote,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { I18nStrings } from "../i18n";
import {
  formatBytes,
  formatDuration,
  type JobProgressEvent,
  type JobResult,
  type MediaInfo,
} from "../types";
import { resolveMediaSrc } from "../utils/tauri";

interface WorkbenchSidebarProps {
  items: MediaInfo[];
  selectedId: string | null;
  progressMap: Record<string, JobProgressEvent>;
  resultMap: Record<string, JobResult>;
  isProcessing: boolean;
  className?: string;
  t: I18nStrings;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onRevealFile: (path: string, isOutput: boolean) => void;
}

export function WorkbenchSidebar({
  items,
  selectedId,
  progressMap,
  resultMap,
  isProcessing,
  className = "",
  t,
  onSelect,
  onRemove,
  onRevealFile,
}: WorkbenchSidebarProps) {
  const totalInput = items.reduce((acc, i) => acc + i.sizeBytes, 0);
  const doneResults = items
    .map((i) => resultMap[i.id])
    .filter((r): r is JobResult => !!r && r.status === "done");
  const totalSaved = doneResults.reduce((acc, r) => acc + Math.max(0, r.savedBytes), 0);
  const totalDoneIn = doneResults.reduce((acc, r) => acc + r.inputBytes, 0);
  const totalSavedPct = totalDoneIn > 0 ? (totalSaved / totalDoneIn) * 100 : 0;

  return (
    <aside
      className={`flex w-full lg:w-[264px] shrink-0 flex-col lg:border-r min-h-0 ${className}`}
      style={{
        backgroundColor: "var(--panel-bg)",
        borderColor: "var(--divider-subtle)",
      }}
    >
      {/* Compact count and total size bar (no redundant section label) */}
      <div
        className="flex items-center justify-between px-4 h-10 shrink-0 border-b text-[12px] tabular-nums"
        style={{
          borderColor: "var(--divider-subtle)",
          color: "var(--ink-secondary)",
        }}
      >
        <span>
          {items.length} {items.length === 1 ? t.fileSingular : t.filesPlural}
        </span>
        <span style={{ color: "var(--ink-muted)" }}>{formatBytes(totalInput)}</span>
      </div>

      <div className="scroll-region flex-1 p-2 flex flex-col gap-1 min-h-0">
        {items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-6 text-center">
            <span className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              {t.queueEmpty}
            </span>
          </div>
        ) : (
          items.map((item) => {
            const selected = item.id === selectedId;
            const prog = progressMap[item.id];
            const res = resultMap[item.id];
            const pct = res?.status === "done" ? 1 : prog?.progress ?? 0;
            const revealTarget = res?.status === "done" ? res.outputPath : item.path;
            const isOutputTarget = res?.status === "done";

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                data-selected={selected ? "true" : "false"}
                onClick={() => onSelect(item.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(item.id);
                  }
                }}
                className="queue-row relative flex flex-col gap-2 p-2 rounded-[8px] cursor-pointer border"
                style={{
                  backgroundColor: selected ? "var(--control-bg)" : "transparent",
                  borderColor: selected ? "var(--divider-strong)" : "transparent",
                  boxShadow: selected ? "var(--shadow-control)" : "none",
                  transition: "background-color 120ms var(--ease-out), border-color 120ms var(--ease-out)",
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {/* Concentric thumbnail: row padding 8px, micro radius 4px */}
                  <div
                    className="size-8 shrink-0 rounded-[4px] overflow-hidden flex items-center justify-center media-frame"
                    style={{
                      backgroundColor: "var(--field-bg)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {item.kind === "image" ? (
                      <img
                        src={resolveMediaSrc(item.path)}
                        alt=""
                        width={32}
                        height={32}
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    ) : item.kind === "video" ? (
                      <FilmStrip size={16} />
                    ) : (
                      <MusicNote size={16} />
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <span
                      className="truncate text-[13px] font-medium leading-tight"
                      style={{ color: "var(--ink-primary)" }}
                      title={item.fileName}
                    >
                      {item.fileName}
                    </span>

                    <div
                      className="flex items-center gap-2 text-[12px] tabular-nums leading-tight min-w-0"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <span className="shrink-0">{item.ext.toUpperCase()}</span>
                      {res?.status === "done" ? (
                        <span
                          className="inline-flex items-center gap-1 truncate"
                          style={{
                            color:
                              res.savedPercent >= 0
                                ? "var(--state-saved)"
                                : "var(--state-warning)",
                          }}
                        >
                          {res.savedPercent >= 0 ? (
                            <CheckCircle size={12} weight="fill" className="shrink-0" />
                          ) : (
                            <WarningCircle size={12} weight="fill" className="shrink-0" />
                          )}
                          <span>{formatBytes(res.outputBytes)}</span>
                          <span>
                            {res.savedPercent >= 0
                              ? `-${res.savedPercent.toFixed(0)}%`
                              : `+${Math.abs(res.savedPercent).toFixed(0)}%`}
                          </span>
                        </span>
                      ) : res?.status === "error" ? (
                        <span
                          className="inline-flex items-center gap-1 truncate"
                          style={{ color: "var(--state-danger)" }}
                          title={res.error || t.errorLabel}
                        >
                          <WarningCircle size={12} weight="fill" className="shrink-0" />
                          <span>{t.errorLabel}</span>
                        </span>
                      ) : (
                        <span className="truncate">
                          {formatBytes(item.sizeBytes)}
                          {item.width && item.height ? ` ${item.width}x${item.height}` : ""}
                          {item.durationSecs ? ` ${formatDuration(item.durationSecs)}` : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick row actions: Show in Explorer + Remove */}
                  <div className="row-actions flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      className="flex size-6 items-center justify-center rounded-[4px] cursor-pointer border-0 bg-transparent"
                      style={{ color: "var(--ink-secondary)" }}
                      aria-label={isOutputTarget ? t.revealOutput : t.revealInExplorer}
                      title={isOutputTarget ? t.revealOutput : t.revealInExplorer}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRevealFile(revealTarget, isOutputTarget);
                      }}
                    >
                      <FolderOpen size={16} />
                    </button>

                    {!isProcessing && (
                      <button
                        type="button"
                        className="flex size-6 items-center justify-center rounded-[4px] cursor-pointer border-0 bg-transparent"
                        style={{ color: "var(--ink-muted)" }}
                        aria-label={`${t.removeLabel} ${item.fileName}`}
                        title={t.removeLabel}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(item.id);
                        }}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Signature detail: 3px progress / byte-delta meter */}
                {(pct > 0 || res?.status === "error") && (
                  <div
                    className="h-[3px] w-full rounded-[2px] overflow-hidden"
                    style={{ backgroundColor: "var(--divider-subtle)" }}
                  >
                    <div
                      className="h-full rounded-[2px]"
                      style={{
                        width: `${Math.max(res?.status === "error" ? 100 : pct * 100, 4)}%`,
                        backgroundColor:
                          res?.status === "error"
                            ? "var(--state-danger)"
                            : res?.status === "done"
                              ? res.savedPercent >= 0
                                ? "var(--state-saved)"
                                : "var(--state-warning)"
                              : "var(--action-primary)",
                        transition: "width 160ms var(--ease-out)",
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
      {items.length > 0 && doneResults.length > 0 && (
        <div
          className="px-4 py-3 border-t flex items-center justify-between text-[12px] tabular-nums shrink-0"
          style={{
            borderColor: "var(--divider-subtle)",
            color: "var(--ink-secondary)",
          }}
        >
          <span>{t.saved}</span>
          <span style={{ color: "var(--state-saved)" }}>
            {formatBytes(totalSaved)} ({totalSavedPct.toFixed(1)}%)
          </span>
        </div>
      )}
    </aside>
  );
}
