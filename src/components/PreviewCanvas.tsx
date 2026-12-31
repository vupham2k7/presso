import { convertFileSrc } from "@tauri-apps/api/core";
import { Clipboard, Film, Loader2, Music, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { I18nStrings } from "../i18n";
import {
  formatBytes,
  formatDuration,
  type CropRect,
  type MediaInfo,
  type PreviewResult,
  type ToolMode,
  type TrimConfig,
} from "../types";

interface PreviewCanvasProps {
  item: MediaInfo | null;
  mode: ToolMode;
  preview: PreviewResult | null;
  isPreviewLoading: boolean;
  crop: CropRect;
  trim: TrimConfig;
  isDragging: boolean;
  t: I18nStrings;
  onAddFiles: () => void;
  onPasteClipboard: () => void;
  onCropChange: (crop: CropRect) => void;
  onTrimChange: (trim: TrimConfig) => void;
}

export function PreviewCanvas({
  item,
  mode,
  preview,
  isPreviewLoading,
  crop,
  trim,
  isDragging,
  t,
  onAddFiles,
  onPasteClipboard,
  onCropChange,
  onTrimChange,
}: PreviewCanvasProps) {
  const [splitPct, setSplitPct] = useState(50);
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
        className="flex-1 flex flex-col items-center justify-center p-8 relative"
        style={{ backgroundColor: "var(--surface-canvas)" }}
      >
        <div
          className="flex flex-col items-center text-center max-w-[400px] p-8 rounded-[16px] border border-dashed"
          style={{
            backgroundColor: isDragging ? "var(--accent-soft)" : "var(--surface-card)",
            borderColor: isDragging ? "var(--accent)" : "var(--border-strong)",
            transition: "background-color 140ms var(--ease-ui), border-color 140ms var(--ease-ui)",
          }}
        >
          <div
            className="size-12 rounded-[12px] flex items-center justify-center mb-4 border"
            style={{
              backgroundColor: "var(--surface-raised)",
              borderColor: "var(--border-hairline)",
              color: "var(--text-secondary)",
            }}
          >
            <Upload size={22} strokeWidth={1.5} />
          </div>
          <h1 className="text-[18px] font-medium mb-1.5" style={{ color: "var(--text-primary)" }}>
            {t.dropTitle}
          </h1>
          <p className="text-[13px] mb-5" style={{ color: "var(--text-secondary)" }}>
            {t.dropSubtitle}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" className="adw-btn adw-btn-primary h-[36px] px-4" onClick={onAddFiles}>
              {t.addFiles}
            </button>
            <button type="button" className="adw-btn h-[36px] px-3" onClick={onPasteClipboard}>
              <Clipboard size={14} strokeWidth={1.5} />
              <span>{t.pasteHint}</span>
            </button>
          </div>
          <div className="flex items-center gap-2 mt-5 text-[11.5px]" style={{ color: "var(--text-muted)" }}>
            <kbd className="adw-keycap">Ctrl+V</kbd>
            <span>{t.pasteHint}</span>
          </div>
        </div>
      </main>
    );
  }

  const fileUrl = convertFileSrc(item.path);

  return (
    <main
      className="flex-1 flex flex-col min-w-0 relative overflow-hidden"
      style={{ backgroundColor: "var(--surface-canvas)" }}
    >
      {/* Top Info Strip */}
      <div
        className="h-[40px] shrink-0 px-4 flex items-center justify-between border-b text-[12px]"
        style={{ backgroundColor: "var(--surface-window)", borderColor: "var(--border-hairline)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium truncate" style={{ color: "var(--text-primary)" }}>
            {item.fileName}
          </span>
          <span className="font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
            {item.width && item.height ? `${item.width}×${item.height}` : ""}
            {item.durationSecs ? ` ${formatDuration(item.durationSecs)}` : ""}
          </span>
        </div>

        {/* Live Byte-Delta Meter for Image Preview */}
        {item.kind === "image" && (
          <div className="flex items-center gap-2 font-mono tabular-nums text-[12px]">
            {isPreviewLoading ? (
              <span className="flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                <Loader2 size={13} className="animate-spin" />
                {t.generatingPreview}
              </span>
            ) : preview ? (
              <>
                <span style={{ color: "var(--text-muted)" }}>{formatBytes(preview.beforeBytes)}</span>
                <span style={{ color: "var(--text-muted)" }}>→</span>
                <span style={{ color: "var(--text-primary)" }}>{formatBytes(preview.afterBytes)}</span>
                <span
                  className="px-1.5 py-0.5 rounded-[5px] text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      preview.savedPercent >= 0 ? "var(--semantic-saved-soft)" : "var(--semantic-warn-soft)",
                    color: preview.savedPercent >= 0 ? "var(--semantic-saved)" : "var(--semantic-warn)",
                  }}
                >
                  {preview.savedPercent >= 0
                    ? `−${preview.savedPercent.toFixed(1)}%`
                    : `+${Math.abs(preview.savedPercent).toFixed(1)}%`}
                </span>
              </>
            ) : null}
          </div>
        )}
      </div>

      {/* Main Stage */}
      <div className="flex-1 flex items-center justify-center p-6 min-h-0 overflow-hidden">
        {item.kind === "image" && mode === "resize_crop" && crop.enabled ? (
          /* Interactive Crop Overlay */
          <div
            ref={cropBoxRef}
            className="relative max-w-full max-h-full adw-media-frame checker-bg select-none overflow-hidden"
            style={{ lineHeight: 0 }}
          >
            <img
              src={fileUrl}
              alt={item.fileName}
              className="max-w-full max-h-[calc(100vh-200px)] block pointer-events-none"
              draggable={false}
            />
            {/* Dimmed Overlay outside Crop */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundColor: "rgba(0,0,0,0.48)",
                clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${crop.x * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${(crop.y + crop.height) * 100}%, ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%, ${(crop.x + crop.width) * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${crop.y * 100}%)`,
              }}
            />
            {/* Crop Frame */}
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
                cropDrag.current = { type: "move", startX: e.clientX, startY: e.clientY, orig: { ...crop } };
              }}
            >
              {/* Rule-of-thirds grid */}
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/35 pointer-events-none" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/35 pointer-events-none" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/35 pointer-events-none" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/35 pointer-events-none" />

              {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                <div
                  key={corner}
                  className="absolute size-3 bg-white border border-black/40 rounded-[2px]"
                  style={{
                    top: corner.includes("n") ? -6 : undefined,
                    bottom: corner.includes("s") ? -6 : undefined,
                    left: corner.includes("w") ? -6 : undefined,
                    right: corner.includes("e") ? -6 : undefined,
                    cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    cropDrag.current = { type: corner, startX: e.clientX, startY: e.clientY, orig: { ...crop } };
                  }}
                />
              ))}
            </div>
          </div>
        ) : item.kind === "image" ? (
          /* Before / After Split-Curtain Inspector */
          <div
            ref={splitBoxRef}
            className="relative max-w-full max-h-full adw-media-frame checker-bg select-none overflow-hidden cursor-ew-resize"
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
              className="max-w-full max-h-[calc(100vh-200px)] block pointer-events-none"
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
                {/* Hairline divider */}
                <div
                  className="absolute inset-y-0 w-px bg-white pointer-events-none"
                  style={{ left: `${splitPct}%`, boxShadow: "0 0 0 1px rgba(0,0,0,0.35)" }}
                />
                <div
                  className="absolute top-3 left-3 px-2 py-0.5 rounded-[5px] text-[11px] font-medium pointer-events-none"
                  style={{ backgroundColor: "rgba(0,0,0,0.62)", color: "#ffffff" }}
                >
                  {t.before}
                </div>
                <div
                  className="absolute top-3 right-3 px-2 py-0.5 rounded-[5px] text-[11px] font-medium pointer-events-none"
                  style={{ backgroundColor: "rgba(0,0,0,0.62)", color: "#ffffff" }}
                >
                  {t.after} · {preview.afterFormat}
                </div>
              </>
            )}
          </div>
        ) : item.kind === "video" ? (
          /* Video Preview + Trim Timeline */
          <div className="w-full max-w-[820px] flex flex-col gap-4">
            <div className="rounded-[10px] overflow-hidden border bg-black" style={{ borderColor: "var(--border-hairline)" }}>
              <video
                src={fileUrl}
                controls
                className="w-full max-h-[calc(100vh-300px)] block"
              />
            </div>

            {item.durationSecs && item.durationSecs > 0 && (
              <div className="adw-card p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-1.5 font-medium" style={{ color: "var(--text-primary)" }}>
                    <Film size={14} strokeWidth={1.5} />
                    {t.trim}
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {formatDuration(trim.startSecs)} → {formatDuration(trim.endSecs || item.durationSecs)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={item.durationSecs}
                    step={0.1}
                    value={trim.startSecs}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      const maxEnd = trim.endSecs > 0 ? trim.endSecs : item.durationSecs!;
                      onTrimChange({
                        ...trim,
                        enabled: true,
                        startSecs: Math.min(val, maxEnd - 0.5),
                        endSecs: maxEnd,
                      });
                    }}
                    className="adw-range flex-1"
                  />
                  <input
                    type="range"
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
                    className="adw-range flex-1"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Audio Preview */
          <div className="adw-card p-6 w-full max-w-[520px] flex flex-col items-center gap-4">
            <div
              className="size-14 rounded-[14px] flex items-center justify-center border"
              style={{
                backgroundColor: "var(--surface-raised)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-secondary)",
              }}
            >
              <Music size={26} strokeWidth={1.5} />
            </div>
            <div className="text-center">
              <div className="text-[14px] font-medium" style={{ color: "var(--text-primary)" }}>
                {item.fileName}
              </div>
              <div className="text-[12px] font-mono tabular-nums mt-0.5" style={{ color: "var(--text-muted)" }}>
                {formatBytes(item.sizeBytes)}
                {item.durationSecs ? ` · ${formatDuration(item.durationSecs)}` : ""}
                {item.codec ? ` · ${item.codec.toUpperCase()}` : ""}
              </div>
            </div>
            <audio src={fileUrl} controls className="w-full" />
          </div>
        )}
      </div>
    </main>
  );
}
