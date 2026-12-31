import {
  ArrowClockwise,
  ArrowSquareOut,
  Check,
  ClipboardText,
  Copy,
  Crop,
  DotsThree,
  FilmStrip,
  FolderOpen,
  MusicNote,
  UploadSimple,
} from "@phosphor-icons/react";
import * as Popover from "@radix-ui/react-popover";
import { useEffect, useRef, useState } from "react";
import type { I18nStrings } from "../i18n";
import {
  formatBytes,
  formatDuration,
  type CropRect,
  type JobResult,
  type MediaInfo,
  type PreviewResult,
  type ToolMode,
  type TrimConfig,
} from "../types";
import { resolveMediaSrc } from "../utils/tauri";

interface PreviewCanvasProps {
  item: MediaInfo | null;
  result: JobResult | null;
  mode: ToolMode;
  preview: PreviewResult | null;
  isPreviewLoading: boolean;
  crop: CropRect;
  trim: TrimConfig;
  isDragging: boolean;
  className?: string;
  t: I18nStrings;
  onAddFiles: () => void;
  onPasteClipboard: () => void;
  onCropChange: (crop: CropRect) => void;
  onTrimChange: (trim: TrimConfig) => void;
  onRevealFile: (path: string, isOutput: boolean) => void;
  onOpenFile: (path: string) => void;
  onCopyPath: (path: string) => void;
  onQuickRotate: () => void;
  onToggleCrop: () => void;
}

export function PreviewCanvas({
  item,
  result,
  mode,
  preview,
  isPreviewLoading,
  crop,
  trim,
  isDragging,
  className = "",
  t,
  onAddFiles,
  onPasteClipboard,
  onCropChange,
  onTrimChange,
  onRevealFile,
  onOpenFile,
  onCopyPath,
  onQuickRotate,
  onToggleCrop,
}: PreviewCanvasProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [copiedPath, setCopiedPath] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const splitBoxRef = useRef<HTMLDivElement>(null);
  const draggingSplit = useRef(false);

  const cropBoxRef = useRef<HTMLDivElement>(null);
  const cropDrag = useRef<{
    type: "move" | "nw" | "ne" | "sw" | "se";
    startX: number;
    startY: number;
    orig: CropRect;
  } | null>(null);

  useEffect(() => {
    setCopiedPath(false);
  }, [item?.id]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingSplit.current && splitBoxRef.current) {
        const rect = splitBoxRef.current.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitPct(Math.max(2, Math.min(98, x)));
      }
      if (cropDrag.current && cropBoxRef.current) {
        const rect = cropBoxRef.current.getBoundingClientRect();
        const dx = (e.clientX - cropDrag.current.startX) / rect.width;
        const dy = (e.clientY - cropDrag.current.startY) / rect.height;
        const o = cropDrag.current.orig;
        let { x, y, width, height } = o;

        if (cropDrag.current.type === "move") {
          x = Math.max(0, Math.min(1 - width, o.x + dx));
          y = Math.max(0, Math.min(1 - height, o.y + dy));
        } else {
          if (cropDrag.current.type.includes("w")) {
            const nx = Math.max(0, Math.min(o.x + o.width - 0.08, o.x + dx));
            width = o.width + (o.x - nx);
            x = nx;
          }
          if (cropDrag.current.type.includes("e")) {
            width = Math.max(0.08, Math.min(1 - o.x, o.width + dx));
          }
          if (cropDrag.current.type.includes("n")) {
            const ny = Math.max(0, Math.min(o.y + o.height - 0.08, o.y + dy));
            height = o.height + (o.y - ny);
            y = ny;
          }
          if (cropDrag.current.type.includes("s")) {
            height = Math.max(0.08, Math.min(1 - o.y, o.height + dy));
          }
        }
        onCropChange({ ...o, x, y, width, height });
      }
    };
    const onUp = () => {
      draggingSplit.current = false;
      cropDrag.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [onCropChange]);

  // Empty State
  if (!item) {
    return (
      <main
        className={`flex-1 flex flex-col items-center justify-center p-6 sm:p-8 relative min-w-0 min-h-0 ${className}`}
        style={{ backgroundColor: "var(--canvas-bg)" }}
      >
        <div
          className="flex flex-col items-center text-center w-full max-w-[384px] p-8 rounded-[12px] border border-dashed"
          style={{
            backgroundColor: isDragging ? "var(--action-subtle-bg)" : "var(--control-bg)",
            borderColor: isDragging ? "var(--action-primary)" : "var(--divider-strong)",
            transition: "background-color 140ms var(--ease-out), border-color 140ms var(--ease-out)",
          }}
        >
          <div className="mb-4" style={{ color: "var(--ink-secondary)" }}>
            <UploadSimple size={24} />
          </div>

          <h1
            className="text-[16px] font-medium mb-6"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.dropTitle}
          </h1>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={onAddFiles}>
              {t.addFiles}
            </button>
            <button type="button" className="btn" onClick={onPasteClipboard}>
              <ClipboardText size={16} />
              <span>{t.pasteAction}</span>
              <kbd className="keycap">Ctrl+V</kbd>
            </button>
          </div>
        </div>
      </main>
    );
  }

  const fileUrl = resolveMediaSrc(item.path);
  const hasOutput = result?.status === "done";
  const primaryRevealPath = hasOutput ? result.outputPath : item.path;

  const handleCopy = () => {
    onCopyPath(primaryRevealPath);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1800);
  };

  return (
    <main
      className={`flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden ${className}`}
      style={{ backgroundColor: "var(--canvas-bg)" }}
    >
      {/* Top Media Info & Quick File Actions Bar */}
      <div
        className="h-12 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-3 border-b"
        style={{
          backgroundColor: "var(--stage-bar-bg)",
          borderColor: "var(--divider-subtle)",
        }}
      >
        {/* Left: Filename and numeric specs */}
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="text-[13px] font-medium truncate"
            style={{ color: "var(--ink-primary)" }}
            title={item.fileName}
          >
            {item.fileName}
          </span>
          <span
            className="hidden sm:inline text-[12px] tabular-nums shrink-0"
            style={{ color: "var(--ink-muted)" }}
          >
            {item.width && item.height ? `${item.width}x${item.height}` : ""}
            {item.durationSecs ? ` ${formatDuration(item.durationSecs)}` : ""}
          </span>
        </div>

        {/* Right: Byte-delta readout (fixed slot, zero CLS) + Quick Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {item.kind === "image" && (
            <div
              className="hidden md:flex items-center justify-end gap-2 tabular-nums text-[12px] min-w-[168px] pr-2 border-r"
              style={{ borderColor: "var(--divider-subtle)" }}
            >
              {isPreviewLoading ? (
                <span style={{ color: "var(--ink-muted)" }}>{t.generatingPreview}</span>
              ) : preview ? (
                <>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {formatBytes(preview.beforeBytes)}
                  </span>
                  <span style={{ color: "var(--ink-primary)" }}>
                    {formatBytes(preview.afterBytes)}
                  </span>
                  <span
                    className="px-2 py-1 rounded-[4px] leading-none font-medium"
                    style={{
                      backgroundColor:
                        preview.savedPercent >= 0
                          ? "var(--state-saved-bg)"
                          : "var(--state-warning-bg)",
                      color:
                        preview.savedPercent >= 0
                          ? "var(--state-saved)"
                          : "var(--state-warning)",
                    }}
                  >
                    {preview.savedPercent >= 0
                      ? `-${preview.savedPercent.toFixed(1)}%`
                      : `+${Math.abs(preview.savedPercent).toFixed(1)}%`}
                  </span>
                </>
              ) : (
                <span style={{ color: "var(--ink-muted)" }}>
                  {formatBytes(item.sizeBytes)}
                </span>
              )}
            </div>
          )}

          {/* Quick Action 1: Show in File Explorer */}
          <button
            type="button"
            className="btn"
            onClick={() => onRevealFile(primaryRevealPath, hasOutput)}
            aria-label={hasOutput ? t.revealOutput : t.revealInExplorer}
            title={hasOutput ? t.revealOutput : t.revealInExplorer}
          >
            <FolderOpen size={16} />
            <span className="hidden xl:inline">
              {hasOutput ? t.revealOutput : t.revealInExplorer}
            </span>
          </button>

          {/* Quick Action 2: Open in Default App for quick editing */}
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => onOpenFile(primaryRevealPath)}
            aria-label={t.openDefaultApp}
            title={t.openDefaultApp}
          >
            <ArrowSquareOut size={16} />
          </button>

          {/* Quick Action 3: Overflow menu with extra quick options */}
          <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label={t.fileActions}
                title={t.fileActions}
              >
                <DotsThree size={16} weight="bold" />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={8}
                className="popover-surface min-w-[232px] w-max max-w-[280px] p-1 z-50"
              >
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    onRevealFile(item.path, false);
                    setMenuOpen(false);
                  }}
                >
                  <FolderOpen size={16} />
                  <span className="truncate">{t.revealSource}</span>
                </button>

                {hasOutput && (
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      onRevealFile(result.outputPath, true);
                      setMenuOpen(false);
                    }}
                  >
                    <FolderOpen size={16} />
                    <span className="truncate">{t.revealOutput}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    onOpenFile(primaryRevealPath);
                    setMenuOpen(false);
                  }}
                >
                  <ArrowSquareOut size={16} />
                  <span className="truncate">{t.openDefaultApp}</span>
                </button>

                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    handleCopy();
                    setMenuOpen(false);
                  }}
                >
                  {copiedPath ? <Check size={16} /> : <Copy size={16} />}
                  <span className="truncate">
                    {copiedPath ? t.pathCopied : t.copyPath}
                  </span>
                </button>

                {item.kind === "image" && (
                  <>
                    <div
                      className="my-1 border-t"
                      style={{ borderColor: "var(--divider-subtle)" }}
                    />
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        onQuickRotate();
                        setMenuOpen(false);
                      }}
                    >
                      <ArrowClockwise size={16} />
                      <span className="truncate">{t.rotateQuick}</span>
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        onToggleCrop();
                        setMenuOpen(false);
                      }}
                    >
                      <Crop size={16} />
                      <span className="truncate">{t.cropQuick}</span>
                    </button>
                  </>
                )}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>

      {/* Main Stage */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 min-h-0 overflow-hidden">
        {item.kind === "image" && mode === "resize_crop" && crop.enabled ? (
          <div
            ref={cropBoxRef}
            className="relative max-w-full max-h-full media-frame checker-bg select-none overflow-hidden"
            style={{ lineHeight: 0 }}
          >
            <img
              src={fileUrl}
              alt={item.fileName}
              className="max-w-full max-h-[calc(100dvh-200px)] block pointer-events-none"
              draggable={false}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundColor: "rgba(0,0,0,0.48)",
                clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${crop.x * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${(crop.y + crop.height) * 100}%, ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%, ${(crop.x + crop.width) * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${crop.y * 100}%)`,
              }}
            />
            <div
              className="absolute border border-white cursor-move"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                cropDrag.current = {
                  type: "move",
                  startX: e.clientX,
                  startY: e.clientY,
                  orig: { ...crop },
                };
              }}
            >
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/40 pointer-events-none" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/40 pointer-events-none" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/40 pointer-events-none" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/40 pointer-events-none" />

              {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                <div
                  key={corner}
                  className="absolute size-3 bg-white border border-black/40 rounded-[2px]"
                  style={{
                    top: corner.includes("n") ? -6 : undefined,
                    bottom: corner.includes("s") ? -6 : undefined,
                    left: corner.includes("w") ? -6 : undefined,
                    right: corner.includes("e") ? -6 : undefined,
                    cursor:
                      corner === "nw" || corner === "se"
                        ? "nwse-resize"
                        : "nesw-resize",
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    cropDrag.current = {
                      type: corner,
                      startX: e.clientX,
                      startY: e.clientY,
                      orig: { ...crop },
                    };
                  }}
                />
              ))}
            </div>
          </div>
        ) : item.kind === "image" ? (
          <div
            ref={splitBoxRef}
            className="relative max-w-full max-h-full media-frame checker-bg select-none overflow-hidden cursor-ew-resize"
            onPointerDown={(e) => {
              draggingSplit.current = true;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * 100;
              setSplitPct(Math.max(2, Math.min(98, x)));
            }}
          >
            <img
              src={preview?.afterDataUrl || fileUrl}
              alt={t.after}
              className="max-w-full max-h-[calc(100dvh-200px)] block pointer-events-none"
              draggable={false}
            />
            {preview?.afterDataUrl && (
              <>
                <div
                  className="absolute inset-0 pointer-events-none overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={fileUrl}
                    alt={t.before}
                    className="w-full h-full object-contain block"
                    draggable={false}
                  />
                </div>
                <div
                  className="absolute inset-y-0 w-px bg-white pointer-events-none"
                  style={{
                    left: `${splitPct}%`,
                    boxShadow: "0 0 0 1px rgba(0,0,0,0.35)",
                  }}
                />
                <div
                  className="absolute top-3 left-3 px-2 py-1 rounded-[4px] text-[12px] font-medium pointer-events-none leading-none"
                  style={{ backgroundColor: "rgba(0,0,0,0.64)", color: "#ffffff" }}
                >
                  {t.before}
                </div>
                <div
                  className="absolute top-3 right-3 px-2 py-1 rounded-[4px] text-[12px] font-medium pointer-events-none leading-none flex items-center gap-2"
                  style={{ backgroundColor: "rgba(0,0,0,0.64)", color: "#ffffff" }}
                >
                  <span>{t.after}</span>
                  <span>{preview.afterFormat}</span>
                </div>
              </>
            )}
          </div>
        ) : item.kind === "video" ? (
          <div className="w-full max-w-[820px] flex flex-col gap-4">
            <div
              className="rounded-[8px] overflow-hidden border bg-black media-frame"
              style={{ borderColor: "var(--divider-subtle)" }}
            >
              <video
                src={fileUrl}
                controls
                className="w-full max-h-[calc(100dvh-280px)] block"
              />
            </div>

            {item.durationSecs && item.durationSecs > 0 && (
              <div
                className="p-4 rounded-[12px] border flex flex-col gap-3"
                style={{
                  backgroundColor: "var(--control-bg)",
                  borderColor: "var(--divider-subtle)",
                }}
              >
                <div className="flex items-center justify-between text-[12px]">
                  <span
                    className="flex items-center gap-2 font-medium"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    <FilmStrip size={16} />
                    {t.trim}
                  </span>
                  <span
                    className="tabular-nums"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {formatDuration(trim.startSecs)} –{" "}
                    {formatDuration(trim.endSecs || item.durationSecs)}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    aria-label="Trim start"
                    min={0}
                    max={item.durationSecs}
                    step={0.1}
                    value={trim.startSecs}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      const maxEnd =
                        trim.endSecs > 0 ? trim.endSecs : item.durationSecs!;
                      onTrimChange({
                        ...trim,
                        enabled: true,
                        startSecs: Math.min(val, maxEnd - 0.5),
                        endSecs: maxEnd,
                      });
                    }}
                    className="range flex-1"
                  />
                  <input
                    type="range"
                    aria-label="Trim end"
                    min={0}
                    max={item.durationSecs}
                    step={0.1}
                    value={trim.endSecs > 0 ? trim.endSecs : item.durationSecs}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onTrimChange({
                        ...trim,
                        enabled: true,
                        endSecs: Math.max(val, trim.startSecs + 0.5),
                      });
                    }}
                    className="range flex-1"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            className="p-6 w-full max-w-[480px] rounded-[12px] border flex flex-col items-center gap-4"
            style={{
              backgroundColor: "var(--control-bg)",
              borderColor: "var(--divider-subtle)",
            }}
          >
            <div style={{ color: "var(--ink-secondary)" }}>
              <MusicNote size={24} />
            </div>
            <div className="text-center flex flex-col gap-1">
              <div
                className="text-[13px] font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                {item.fileName}
              </div>
              <div
                className="flex items-center justify-center gap-3 text-[12px] tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                <span>{formatBytes(item.sizeBytes)}</span>
                {item.durationSecs ? (
                  <span>{formatDuration(item.durationSecs)}</span>
                ) : null}
                {item.codec ? <span>{item.codec.toUpperCase()}</span> : null}
              </div>
            </div>
            <audio src={fileUrl} controls className="w-full" />
          </div>
        )}
      </div>
    </main>
  );
}
