import { ArrowClockwise, FolderOpen, Play, Stop } from "@phosphor-icons/react";
import * as Switch from "@radix-ui/react-switch";
import type { I18nStrings } from "../i18n";
import {
  formatBytes,
  type AudioFormat,
  type HwCapabilities,
  type ImageFormat,
  type JobOptions,
  type MediaInfo,
  type OutputPolicy,
  type ResizeFilter,
  type VideoCodec,
  type VideoFormat,
} from "../types";

interface InspectorPanelProps {
  options: JobOptions;
  selectedItem: MediaInfo | null;
  queueCount: number;
  isProcessing: boolean;
  hw: HwCapabilities;
  className?: string;
  t: I18nStrings;
  onChange: (next: JobOptions) => void;
  onPickOutputDir: () => void;
  onStartBatch: () => void;
  onCancelBatch: () => void;
}

const ASPECTS: { label: string; ratio: number | null }[] = [
  { label: "Free", ratio: null },
  { label: "1:1", ratio: 1 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "9:16", ratio: 9 / 16 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "4:5", ratio: 4 / 5 },
];

function computeSmartVideoMaxHeight(videoKbps: number, srcHeight?: number | null): number | null {
  let cap: number | null = null;
  if (videoKbps < 450) cap = 480;
  else if (videoKbps < 1200) cap = 720;
  else if (videoKbps < 2800) cap = 1080;
  if (!cap) return null;
  if (srcHeight && srcHeight <= cap) return null;
  return cap;
}

function roundMb(val: number): number {
  return Math.max(0.1, Math.round(val * 10) / 10);
}

export function InspectorPanel({
  options,
  selectedItem,
  queueCount,
  isProcessing,
  hw,
  className = "",
  t,
  onChange,
  onPickOutputDir,
  onStartBatch,
  onCancelBatch,
}: InspectorPanelProps) {
  const update = <K extends keyof JobOptions>(key: K, val: JobOptions[K]) => {
    onChange({ ...options, [key]: val });
  };

  const activeKind = selectedItem?.kind ?? null;
  const isImage = activeKind === "image";
  const isVideo = activeKind === "video";
  const isAudio = activeKind === "audio";
  const isPng = isImage && selectedItem?.ext.toLowerCase() === "png";

  const showPngQuantize = activeKind === null || isPng;
  const showGpu = activeKind === null || isVideo;
  const showStripMeta = activeKind === null || isImage || isVideo;
  const hasGpu = hw.nvenc || hw.qsv || hw.amf;

  // Target size bounds derived directly from the active file
  const srcBytes = selectedItem?.sizeBytes ?? 0;
  const srcMb = srcBytes > 0 ? srcBytes / (1024 * 1024) : 0;
  const sliderMin = srcMb > 0 ? Math.max(0.1, Math.min(0.5, roundMb(srcMb * 0.05))) : 0.5;
  const sliderMax = srcMb > 0 ? Math.max(sliderMin + 0.5, roundMb(srcMb * 0.95)) : 50;
  const sliderStep = sliderMax <= 5 ? 0.1 : sliderMax <= 20 ? 0.2 : 0.5;

  const isTargetMode = options.targetSizeMb !== null;
  const currentTargetMb =
    options.targetSizeMb ??
    (srcMb > 0 ? Math.max(sliderMin, roundMb(srcMb * 0.5)) : 8);

  const switchToTargetMode = () => {
    const defaultTarget =
      options.targetSizeMb ??
      (srcMb > 0 ? Math.max(sliderMin, roundMb(srcMb * 0.5)) : 8);
    update("targetSizeMb", defaultTarget);
  };

  const switchToQualityMode = () => {
    update("targetSizeMb", null);
  };

  // Live expected-outcome calculations for Target Size mode
  const targetBytes = currentTargetMb * 1024 * 1024;
  const deltaPct = srcBytes > 0 ? Math.round(((srcBytes - targetBytes) / srcBytes) * 100) : null;
  const effectiveDuration =
    options.trim.enabled && options.trim.endSecs > options.trim.startSecs
      ? options.trim.endSecs - options.trim.startSecs
      : selectedItem?.durationSecs ?? null;

  const estTotalKbps =
    isVideo && effectiveDuration && effectiveDuration > 0
      ? (currentTargetMb * 8192 * 0.92) / effectiveDuration
      : null;
  const estAudioKbps =
    isVideo && selectedItem?.hasAudio && !options.muteVideo && estTotalKbps
      ? estTotalKbps < 500
        ? Math.min(options.audioBitrateKbps, 64)
        : estTotalKbps < 1000
          ? Math.min(options.audioBitrateKbps, 96)
          : Math.min(options.audioBitrateKbps, 128)
      : 0;
  const estVideoKbps =
    estTotalKbps !== null ? Math.max(100, Math.round(estTotalKbps - estAudioKbps)) : null;
  const smartMaxH =
    isVideo && options.autoDownscale && !options.resize.enabled && estVideoKbps !== null
      ? computeSmartVideoMaxHeight(estVideoKbps, selectedItem?.height)
      : null;
  const smartScaleLabel =
    smartMaxH && selectedItem?.width && selectedItem?.height
      ? `${Math.round((selectedItem.width * smartMaxH) / selectedItem.height / 2) * 2}x${smartMaxH}`
      : smartMaxH
        ? `${smartMaxH}p`
        : null;

  const qualityLabel =
    options.quality >= 85
      ? t.qualityHigh
      : options.quality >= 60
        ? t.qualityBalanced
        : t.qualityLow;

  const applyAspect = (ratio: number | null) => {
    if (!ratio || !selectedItem?.width || !selectedItem?.height) {
      update("crop", {
        ...options.crop,
        enabled: true,
        x: 0.1,
        y: 0.1,
        width: 0.8,
        height: 0.8,
      });
      return;
    }
    const imgRatio = selectedItem.width / selectedItem.height;
    let w = 0.85;
    let h = 0.85;
    if (ratio > imgRatio) {
      h = (w * imgRatio) / ratio;
    } else {
      w = (h * ratio) / imgRatio;
    }
    w = Math.min(1, w);
    h = Math.min(1, h);
    update("crop", {
      enabled: true,
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    });
  };

  return (
    <aside
      className={`flex w-full lg:w-[300px] shrink-0 flex-col lg:border-l min-h-0 ${className}`}
      style={{
        backgroundColor: "var(--panel-bg)",
        borderColor: "var(--divider-subtle)",
      }}
    >
      <div className="scroll-region flex-1 p-4 flex flex-col gap-4 min-h-0">
        {options.mode === "compress" && (
          <>
            {/* Mutually exclusive goal switch: Target size vs Quality */}
            <div
              className="flex p-1 rounded-[8px] border gap-1"
              style={{
                backgroundColor: "var(--field-bg)",
                borderColor: "var(--divider-subtle)",
              }}
            >
              <button
                type="button"
                aria-pressed={isTargetMode}
                onClick={switchToTargetMode}
                className="flex-1 h-7 rounded-[4px] text-[13px] font-medium cursor-pointer"
                style={{
                  backgroundColor: isTargetMode ? "var(--control-bg)" : "transparent",
                  color: isTargetMode ? "var(--ink-primary)" : "var(--ink-secondary)",
                  boxShadow: isTargetMode ? "var(--shadow-control)" : "none",
                  border: isTargetMode ? "1px solid var(--divider-subtle)" : "1px solid transparent",
                }}
              >
                {t.goalTargetSize}
              </button>
              <button
                type="button"
                aria-pressed={!isTargetMode}
                onClick={switchToQualityMode}
                className="flex-1 h-7 rounded-[4px] text-[13px] font-medium cursor-pointer"
                style={{
                  backgroundColor: !isTargetMode ? "var(--control-bg)" : "transparent",
                  color: !isTargetMode ? "var(--ink-primary)" : "var(--ink-secondary)",
                  boxShadow: !isTargetMode ? "var(--shadow-control)" : "none",
                  border: !isTargetMode ? "1px solid var(--divider-subtle)" : "1px solid transparent",
                }}
              >
                {t.goalQuality}
              </button>
            </div>

            {isTargetMode ? (
              <div className="flex flex-col gap-3">
                {/* Target size slider synced 1:1 with MB input */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="target-mb-range" className="text-[13px] font-medium">
                      {t.targetSize}
                    </label>
                    <input
                      id="target-mb"
                      type="number"
                      min={0.1}
                      step={0.1}
                      value={currentTargetMb}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val > 0) {
                          update("targetSizeMb", roundMb(val));
                        }
                      }}
                      className="field tabular-nums w-20 text-right"
                    />
                  </div>
                  <input
                    id="target-mb-range"
                    type="range"
                    min={sliderMin}
                    max={sliderMax}
                    step={sliderStep}
                    value={Math.min(Math.max(currentTargetMb, sliderMin), sliderMax)}
                    onChange={(e) => update("targetSizeMb", roundMb(Number(e.target.value)))}
                    className="range"
                  />
                </div>

                {/* Quick target buttons */}
                <div className="grid grid-cols-2 gap-2">
                  {srcMb > 0 && (
                    <>
                      {[
                        { label: "25%", mb: Math.max(0.1, roundMb(srcMb * 0.25)) },
                        { label: "50%", mb: Math.max(0.1, roundMb(srcMb * 0.5)) },
                      ].map((p) => {
                        const active = Math.abs(currentTargetMb - p.mb) < 0.05;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => update("targetSizeMb", p.mb)}
                            className={`btn tabular-nums ${active ? "btn-preset-active" : ""}`}
                          >
                            {p.label} ({p.mb} MB)
                          </button>
                        );
                      })}
                    </>
                  )}
                  <button
                    type="button"
                    aria-pressed={Math.abs(currentTargetMb - 7.5) < 0.05}
                    onClick={() => update("targetSizeMb", 7.5)}
                    className={`btn ${Math.abs(currentTargetMb - 7.5) < 0.05 ? "btn-preset-active" : ""}`}
                  >
                    Discord 8 MB
                  </button>
                  <button
                    type="button"
                    aria-pressed={Math.abs(currentTargetMb - 24) < 0.05}
                    onClick={() => update("targetSizeMb", 24)}
                    className={`btn ${Math.abs(currentTargetMb - 24) < 0.05 ? "btn-preset-active" : ""}`}
                  >
                    Email 25 MB
                  </button>
                </div>

                {/* Expected outcome summary (truthful, tabular) */}
                <div
                  className="p-3 rounded-[8px] border flex flex-col gap-1 text-[12px] tabular-nums"
                  style={{
                    backgroundColor: "var(--field-bg)",
                    borderColor: "var(--divider-subtle)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{t.expectedOutput}</span>
                    <span
                      style={{
                        color:
                          deltaPct !== null && deltaPct < 0
                            ? "var(--state-warning)"
                            : "var(--ink-primary)",
                      }}
                    >
                      {formatBytes(targetBytes)}
                      {deltaPct !== null
                        ? deltaPct >= 0
                          ? ` (-${deltaPct}%)`
                          : ` (+${Math.abs(deltaPct)}%)`
                        : ""}
                    </span>
                  </div>
                  {estVideoKbps !== null && (
                    <div
                      className="flex items-center justify-between gap-2"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <span>{estVideoKbps} kbps</span>
                      {smartScaleLabel && (
                        <span>
                          {t.downscaleTo} {smartScaleLabel}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Auto-downscale resolution toggle */}
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="auto-downscale" className="text-[13px] cursor-pointer">
                    {t.autoDownscale}
                  </label>
                  <Switch.Root
                    id="auto-downscale"
                    className="switch"
                    checked={options.autoDownscale}
                    onCheckedChange={(v) => update("autoDownscale", v)}
                  >
                    <Switch.Thumb className="switch-thumb" />
                  </Switch.Root>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: t.qualityBalanced, q: 78 },
                    { label: t.qualityHigh, q: 92 },
                  ].map((p) => {
                    const active = options.quality === p.q && !options.pngLossy;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onChange({
                            ...options,
                            quality: p.q,
                            targetSizeMb: null,
                            pngLossy: false,
                          })
                        }
                        className={`btn ${active ? "btn-preset-active" : ""}`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="quality-range" className="text-[13px] font-medium">
                      {t.quality}
                    </label>
                    <span
                      className="tabular-nums text-[12px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {options.quality}% ({qualityLabel})
                    </span>
                  </div>
                  <input
                    id="quality-range"
                    type="range"
                    min={10}
                    max={100}
                    value={options.quality}
                    onChange={(e) => update("quality", Number(e.target.value))}
                    className="range"
                  />
                </div>
              </div>
            )}

            {/* Context-aware options: only show controls relevant to the selected media type */}
            {(showPngQuantize || showStripMeta || showGpu) && (
              <div
                className="border-t pt-4 flex flex-col gap-3"
                style={{ borderColor: "var(--divider-subtle)" }}
              >
                {showPngQuantize && (
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="png-lossy" className="text-[13px] cursor-pointer">
                      {t.pngLossy}
                    </label>
                    <Switch.Root
                      id="png-lossy"
                      className="switch"
                      checked={options.pngLossy}
                      onCheckedChange={(v) => update("pngLossy", v)}
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>
                )}

                {showStripMeta && (
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="strip-meta" className="text-[13px] cursor-pointer">
                      {t.stripMeta}
                    </label>
                    <Switch.Root
                      id="strip-meta"
                      className="switch"
                      checked={options.stripMetadata}
                      onCheckedChange={(v) => update("stripMetadata", v)}
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>
                )}

                {showGpu && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <label htmlFor="use-gpu" className="text-[13px] cursor-pointer">
                        {t.useGpu}
                      </label>
                      <span
                        className="text-[12px] tabular-nums truncate"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {hasGpu ? hw.recommendedEncoder : t.cpuOnly}
                      </span>
                    </div>
                    <Switch.Root
                      id="use-gpu"
                      className="switch"
                      checked={options.useGpu}
                      onCheckedChange={(v) => update("useGpu", v)}
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {options.mode === "resize_crop" && (
          <>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label htmlFor="enable-resize" className="text-[13px] font-medium cursor-pointer">
                  {t.enableResize}
                </label>
                <Switch.Root
                  id="enable-resize"
                  className="switch"
                  checked={options.resize.enabled}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, enabled: v })
                  }
                >
                  <Switch.Thumb className="switch-thumb" />
                </Switch.Root>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="resize-width"
                    className="text-[12px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {t.width} (px)
                  </label>
                  <input
                    id="resize-width"
                    type="number"
                    min={16}
                    placeholder="Auto"
                    value={options.resize.width ?? ""}
                    onChange={(e) =>
                      update("resize", {
                        ...options.resize,
                        enabled: true,
                        width: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="field tabular-nums w-full"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="resize-height"
                    className="text-[12px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {t.height} (px)
                  </label>
                  <input
                    id="resize-height"
                    type="number"
                    min={16}
                    placeholder="Auto"
                    value={options.resize.height ?? ""}
                    onChange={(e) =>
                      update("resize", {
                        ...options.resize,
                        enabled: true,
                        height: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="field tabular-nums w-full"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label htmlFor="keep-aspect" className="text-[13px] cursor-pointer">
                  {t.keepAspect}
                </label>
                <Switch.Root
                  id="keep-aspect"
                  className="switch"
                  checked={options.resize.keepAspect}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, keepAspect: v })
                  }
                >
                  <Switch.Thumb className="switch-thumb" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between">
                <label htmlFor="no-upscale" className="text-[13px] cursor-pointer">
                  {t.noUpscale}
                </label>
                <Switch.Root
                  id="no-upscale"
                  className="switch"
                  checked={options.resize.noUpscale}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, noUpscale: v })
                  }
                >
                  <Switch.Thumb className="switch-thumb" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="resize-filter" className="text-[13px]">
                  {t.filter}
                </label>
                <select
                  id="resize-filter"
                  className="field w-32"
                  value={options.resize.filter}
                  onChange={(e) =>
                    update("resize", {
                      ...options.resize,
                      filter: e.target.value as ResizeFilter,
                    })
                  }
                >
                  <option value="lanczos3">Lanczos3</option>
                  <option value="catmull_rom">Catmull-Rom</option>
                  <option value="bilinear">Bilinear</option>
                  <option value="nearest">Nearest</option>
                </select>
              </div>
            </div>

            <div
              className="border-t pt-4 flex flex-col gap-3"
              style={{ borderColor: "var(--divider-subtle)" }}
            >
              <div className="flex items-center justify-between">
                <label htmlFor="enable-crop" className="text-[13px] font-medium cursor-pointer">
                  {t.enableCrop}
                </label>
                <Switch.Root
                  id="enable-crop"
                  className="switch"
                  checked={options.crop.enabled}
                  onCheckedChange={(v) =>
                    update("crop", { ...options.crop, enabled: v })
                  }
                >
                  <Switch.Thumb className="switch-thumb" />
                </Switch.Root>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {ASPECTS.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    onClick={() => applyAspect(a.ratio)}
                    className="btn tabular-nums"
                  >
                    {a.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn flex-1 tabular-nums"
                  onClick={() =>
                    update("transform", {
                      ...options.transform,
                      rotateDeg: (options.transform.rotateDeg + 90) % 360,
                    })
                  }
                >
                  <ArrowClockwise size={16} />
                  <span>{options.transform.rotateDeg}°</span>
                </button>
                <button
                  type="button"
                  aria-pressed={options.transform.flipH}
                  className={`btn ${options.transform.flipH ? "btn-preset-active" : ""}`}
                  onClick={() =>
                    update("transform", {
                      ...options.transform,
                      flipH: !options.transform.flipH,
                    })
                  }
                >
                  {t.flipH}
                </button>
                <button
                  type="button"
                  aria-pressed={options.transform.flipV}
                  className={`btn ${options.transform.flipV ? "btn-preset-active" : ""}`}
                  onClick={() =>
                    update("transform", {
                      ...options.transform,
                      flipV: !options.transform.flipV,
                    })
                  }
                >
                  {t.flipV}
                </button>
              </div>
            </div>
          </>
        )}

        {options.mode === "trim_audio" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label htmlFor="enable-trim" className="text-[13px] font-medium cursor-pointer">
                {t.enableTrim}
              </label>
              <Switch.Root
                id="enable-trim"
                className="switch"
                checked={options.trim.enabled}
                onCheckedChange={(v) =>
                  update("trim", { ...options.trim, enabled: v })
                }
              >
                <Switch.Thumb className="switch-thumb" />
              </Switch.Root>
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="lossless-copy" className="text-[13px] cursor-pointer">
                {t.losslessCopy}
              </label>
              <Switch.Root
                id="lossless-copy"
                className="switch"
                checked={options.trim.losslessCopy}
                onCheckedChange={(v) =>
                  update("trim", { ...options.trim, losslessCopy: v })
                }
              >
                <Switch.Thumb className="switch-thumb" />
              </Switch.Root>
            </div>

            <div
              className="border-t pt-3 flex flex-col gap-3"
              style={{ borderColor: "var(--divider-subtle)" }}
            >
              {!isAudio && (
                <>
                  <div className="flex items-center justify-between">
                    <label htmlFor="extract-audio" className="text-[13px] cursor-pointer">
                      {t.extractAudio}
                    </label>
                    <Switch.Root
                      id="extract-audio"
                      className="switch"
                      checked={options.extractAudio}
                      onCheckedChange={(v) =>
                        onChange({
                          ...options,
                          extractAudio: v,
                          muteVideo: v ? false : options.muteVideo,
                        })
                      }
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>

                  <div className="flex items-center justify-between">
                    <label htmlFor="mute-video" className="text-[13px] cursor-pointer">
                      {t.muteVideo}
                    </label>
                    <Switch.Root
                      id="mute-video"
                      className="switch"
                      checked={options.muteVideo}
                      onCheckedChange={(v) =>
                        onChange({
                          ...options,
                          muteVideo: v,
                          extractAudio: v ? false : options.extractAudio,
                        })
                      }
                    >
                      <Switch.Thumb className="switch-thumb" />
                    </Switch.Root>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between">
                <label htmlFor="loudnorm" className="text-[13px] cursor-pointer">
                  {t.loudnorm}
                </label>
                <Switch.Root
                  id="loudnorm"
                  className="switch"
                  checked={options.loudnorm}
                  onCheckedChange={(v) => update("loudnorm", v)}
                >
                  <Switch.Thumb className="switch-thumb" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="audio-bitrate" className="text-[13px]">
                  {t.audioBitrate}
                </label>
                <select
                  id="audio-bitrate"
                  className="field tabular-nums w-28"
                  value={options.audioBitrateKbps}
                  onChange={(e) =>
                    update("audioBitrateKbps", Number(e.target.value))
                  }
                >
                  {[64, 96, 128, 160, 192, 256, 320].map((br) => (
                    <option key={br} value={br}>
                      {br} kbps
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {options.mode === "convert" && (
          <div className="flex flex-col gap-3">
            {(activeKind === null || isImage) && (
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="img-format" className="text-[13px]">
                  {t.imageFormat}
                </label>
                <select
                  id="img-format"
                  className="field w-36"
                  value={options.imageFormat}
                  onChange={(e) =>
                    update("imageFormat", e.target.value as ImageFormat)
                  }
                >
                  <option value="original">Original</option>
                  <option value="webp">WebP</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="avif">AVIF</option>
                  <option value="ico">ICO</option>
                  <option value="tiff">TIFF</option>
                  <option value="bmp">BMP</option>
                </select>
              </div>
            )}

            {(activeKind === null || isVideo) && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="vid-format" className="text-[13px]">
                    {t.videoFormat}
                  </label>
                  <select
                    id="vid-format"
                    className="field w-36"
                    value={options.videoFormat}
                    onChange={(e) =>
                      update("videoFormat", e.target.value as VideoFormat)
                    }
                  >
                    <option value="original">Original</option>
                    <option value="mp4">MP4</option>
                    <option value="webm">WebM</option>
                    <option value="mkv">MKV</option>
                    <option value="mov">MOV</option>
                    <option value="gif">GIF (2-pass)</option>
                    <option value="animated_webp">Animated WebP</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="vid-codec" className="text-[13px]">
                    {t.videoCodec}
                  </label>
                  <select
                    id="vid-codec"
                    className="field w-36"
                    value={options.videoCodec}
                    onChange={(e) =>
                      update("videoCodec", e.target.value as VideoCodec)
                    }
                  >
                    <option value="h264">H.264</option>
                    <option value="h265">H.265 / HEVC</option>
                    <option value="av1">AV1 (SVT)</option>
                    <option value="vp9">VP9</option>
                  </select>
                </div>

                {(options.videoFormat === "gif" ||
                  options.videoFormat === "animated_webp") && (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="gif-fps"
                        className="text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        GIF FPS
                      </label>
                      <input
                        id="gif-fps"
                        type="number"
                        min={5}
                        max={30}
                        value={options.gifFps}
                        onChange={(e) => update("gifFps", Number(e.target.value))}
                        className="field tabular-nums w-full"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="gif-width"
                        className="text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {t.width} (px)
                      </label>
                      <input
                        id="gif-width"
                        type="number"
                        min={120}
                        max={1920}
                        value={options.gifWidth}
                        onChange={(e) => update("gifWidth", Number(e.target.value))}
                        className="field tabular-nums w-full"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {(activeKind === null || isAudio) && (
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="aud-format" className="text-[13px]">
                  {t.audioFormat}
                </label>
                <select
                  id="aud-format"
                  className="field w-36"
                  value={options.audioFormat}
                  onChange={(e) =>
                    update("audioFormat", e.target.value as AudioFormat)
                  }
                >
                  <option value="original">Original</option>
                  <option value="opus">Opus</option>
                  <option value="mp3">MP3</option>
                  <option value="aac">AAC (M4A)</option>
                  <option value="flac">FLAC</option>
                  <option value="wav">WAV</option>
                  <option value="ogg">OGG</option>
                </select>
              </div>
            )}

            {isAudio && (
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="convert-audio-bitrate" className="text-[13px]">
                  {t.audioBitrate}
                </label>
                <select
                  id="convert-audio-bitrate"
                  className="field tabular-nums w-36"
                  value={options.audioBitrateKbps}
                  onChange={(e) =>
                    update("audioBitrateKbps", Number(e.target.value))
                  }
                >
                  {[64, 96, 128, 160, 192, 256, 320].map((br) => (
                    <option key={br} value={br}>
                      {br} kbps
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Output Policy */}
        <div
          className="border-t pt-4 mt-auto flex flex-col gap-2"
          style={{ borderColor: "var(--divider-subtle)" }}
        >
          <select
            aria-label="Output policy"
            className="field w-full"
            value={options.outputPolicy}
            onChange={(e) =>
              update("outputPolicy", e.target.value as OutputPolicy)
            }
          >
            <option value="same_dir_suffix">{t.policySameSuffix}</option>
            <option value="custom_dir">{t.policyCustomDir}</option>
            <option value="overwrite">{t.policyOverwrite}</option>
          </select>

          {options.outputPolicy === "same_dir_suffix" && (
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="output-suffix"
                className="text-[12px]"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.suffix}
              </label>
              <input
                id="output-suffix"
                type="text"
                value={options.suffix}
                onChange={(e) => update("suffix", e.target.value)}
                className="field w-28"
                spellCheck={false}
              />
            </div>
          )}

          {options.outputPolicy === "custom_dir" && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={options.outputDir || ""}
                placeholder={`${t.chooseFolder}…`}
                className="field flex-1 min-w-0"
              />
              <button
                type="button"
                className="btn btn-icon"
                onClick={onPickOutputDir}
                aria-label={t.chooseFolder}
                title={t.chooseFolder}
              >
                <FolderOpen size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Primary Action */}
      <div
        className="p-4 border-t shrink-0"
        style={{ borderColor: "var(--divider-subtle)" }}
      >
        {isProcessing ? (
          <button
            type="button"
            className="btn btn-danger w-full h-9"
            onClick={onCancelBatch}
          >
            <Stop size={16} weight="fill" />
            <span>{t.cancel}</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary w-full h-9 tabular-nums"
            onClick={onStartBatch}
            disabled={queueCount === 0}
          >
            <Play size={16} weight="fill" />
            <span>
              {t.processFiles} {queueCount}{" "}
              {queueCount === 1 ? t.fileSingular : t.filesPlural}
            </span>
          </button>
        )}
      </div>
    </aside>
  );
}
