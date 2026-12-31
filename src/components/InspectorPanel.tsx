import * as Switch from "@radix-ui/react-switch";
import { FolderOpen, Play, RotateCw, Square } from "lucide-react";
import type { I18nStrings } from "../i18n";
import type {
  AudioFormat,
  HwCapabilities,
  ImageFormat,
  JobOptions,
  MediaInfo,
  OutputPolicy,
  ResizeFilter,
  VideoCodec,
  VideoFormat,
} from "../types";

interface InspectorPanelProps {
  options: JobOptions;
  selectedItem: MediaInfo | null;
  queueCount: number;
  isProcessing: boolean;
  hw: HwCapabilities;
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

export function InspectorPanel({
  options,
  selectedItem,
  queueCount,
  isProcessing,
  hw,
  t,
  onChange,
  onPickOutputDir,
  onStartBatch,
  onCancelBatch,
}: InspectorPanelProps) {
  const update = <K extends keyof JobOptions>(key: K, val: JobOptions[K]) => {
    onChange({ ...options, [key]: val });
  };

  const applyPreset = (preset: "balanced" | "high" | "discord" | "email" | "lossless") => {
    if (preset === "balanced") {
      onChange({ ...options, quality: 78, targetSizeMb: null, pngLossy: false });
    } else if (preset === "high") {
      onChange({ ...options, quality: 92, targetSizeMb: null, pngLossy: false });
    } else if (preset === "discord") {
      onChange({ ...options, quality: 70, targetSizeMb: 7.5 });
    } else if (preset === "email") {
      onChange({ ...options, quality: 75, targetSizeMb: 24 });
    } else {
      onChange({ ...options, quality: 100, targetSizeMb: null, pngLossy: false });
    }
  };

  const applyAspect = (ratio: number | null) => {
    if (!ratio || !selectedItem?.width || !selectedItem?.height) {
      update("crop", { ...options.crop, enabled: true, x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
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

  const hasGpu = hw.nvenc || hw.qsv || hw.amf;

  return (
    <aside
      className="flex w-[312px] shrink-0 flex-col border-l"
      style={{
        backgroundColor: "var(--surface-sidebar)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div className="adw-scroll flex-1 p-3 flex flex-col gap-3">
        {/* COMPRESS */}
        {options.mode === "compress" && (
          <>
            <section className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium px-1" style={{ color: "var(--text-secondary)" }}>
                {t.presets}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: "balanced" as const, label: t.presetBalanced },
                  { id: "high" as const, label: t.presetHigh },
                  { id: "discord" as const, label: t.presetDiscord },
                  { id: "email" as const, label: t.presetEmail },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="adw-btn h-[30px] text-[12px] justify-start"
                    style={{ backgroundColor: "var(--surface-card)" }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium">{t.quality}</span>
                  <span className="font-mono tabular-nums text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {options.quality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={options.quality}
                  onChange={(e) => update("quality", Number(e.target.value))}
                  className="adw-range"
                />
              </div>

              <div className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium">{t.pngLossy}</div>
                  <div className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    {t.pngLossyDesc}
                  </div>
                </div>
                <Switch.Root
                  className="adw-switch"
                  checked={options.pngLossy}
                  onCheckedChange={(v) => update("pngLossy", v)}
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>

              <div className="p-3 flex flex-col gap-1.5">
                <label className="text-[12.5px] font-medium" htmlFor="target-mb">
                  {t.targetSize}
                </label>
                <input
                  id="target-mb"
                  type="number"
                  min={0.5}
                  step={0.5}
                  placeholder={t.targetSizePlaceholder}
                  value={options.targetSizeMb ?? ""}
                  onChange={(e) =>
                    update("targetSizeMb", e.target.value === "" ? null : Number(e.target.value))
                  }
                  className="adw-input font-mono tabular-nums w-full"
                />
              </div>

              <div className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium">{t.stripMeta}</div>
                  <div className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    {t.stripMetaDesc}
                  </div>
                </div>
                <Switch.Root
                  className="adw-switch"
                  checked={options.stripMetadata}
                  onCheckedChange={(v) => update("stripMetadata", v)}
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>
            </section>

            <section className="adw-card p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-medium">{t.useGpu}</div>
                <div className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                  {hasGpu ? `${hw.recommendedEncoder}` : t.useGpuDesc}
                </div>
              </div>
              <Switch.Root
                className="adw-switch"
                checked={options.useGpu}
                onCheckedChange={(v) => update("useGpu", v)}
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </section>
          </>
        )}

        {/* RESIZE & CROP */}
        {options.mode === "resize_crop" && (
          <>
            <section className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="p-3 flex items-center justify-between">
                <span className="text-[13px] font-medium">{t.enableResize}</span>
                <Switch.Root
                  className="adw-switch"
                  checked={options.resize.enabled}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, enabled: v })
                  }
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>

              <div className="p-3 grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    {t.width} (px)
                  </label>
                  <input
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
                    className="adw-input font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    {t.height} (px)
                  </label>
                  <input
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
                    className="adw-input font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="p-3 flex items-center justify-between">
                <span className="text-[12.5px]">{t.keepAspect}</span>
                <Switch.Root
                  className="adw-switch"
                  checked={options.resize.keepAspect}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, keepAspect: v })
                  }
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>

              <div className="p-3 flex items-center justify-between">
                <span className="text-[12.5px]">{t.noUpscale}</span>
                <Switch.Root
                  className="adw-switch"
                  checked={options.resize.noUpscale}
                  onCheckedChange={(v) =>
                    update("resize", { ...options.resize, noUpscale: v })
                  }
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>

              <div className="p-3 flex items-center justify-between gap-2">
                <span className="text-[12.5px]">{t.filter}</span>
                <select
                  className="adw-input"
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
            </section>

            <section className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              <div className="p-3 flex items-center justify-between">
                <span className="text-[13px] font-medium">{t.enableCrop}</span>
                <Switch.Root
                  className="adw-switch"
                  checked={options.crop.enabled}
                  onCheckedChange={(v) => update("crop", { ...options.crop, enabled: v })}
                >
                  <Switch.Thumb className="adw-switch-thumb" />
                </Switch.Root>
              </div>

              <div className="p-3 flex flex-col gap-2">
                <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                  {t.aspect}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ASPECTS.map((a) => (
                    <button
                      key={a.label}
                      type="button"
                      onClick={() => applyAspect(a.ratio)}
                      className="adw-btn h-[28px] text-[12px] font-mono"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  className="adw-btn flex-1 text-[12px]"
                  onClick={() =>
                    update("transform", {
                      ...options.transform,
                      rotateDeg: (options.transform.rotateDeg + 90) % 360,
                    })
                  }
                >
                  <RotateCw size={13} strokeWidth={1.6} />
                  <span className="font-mono">{options.transform.rotateDeg}°</span>
                </button>
                <button
                  type="button"
                  className="adw-btn text-[12px]"
                  style={{
                    backgroundColor: options.transform.flipH ? "var(--accent-soft)" : undefined,
                    color: options.transform.flipH ? "var(--accent)" : undefined,
                  }}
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
                  className="adw-btn text-[12px]"
                  style={{
                    backgroundColor: options.transform.flipV ? "var(--accent-soft)" : undefined,
                    color: options.transform.flipV ? "var(--accent)" : undefined,
                  }}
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
            </section>
          </>
        )}

        {/* TRIM & AUDIO */}
        {options.mode === "trim_audio" && (
          <section className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="p-3 flex items-center justify-between">
              <span className="text-[13px] font-medium">{t.enableTrim}</span>
              <Switch.Root
                className="adw-switch"
                checked={options.trim.enabled}
                onCheckedChange={(v) => update("trim", { ...options.trim, enabled: v })}
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </div>

            <div className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-medium">{t.losslessCopy}</div>
                <div className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                  {t.losslessCopyDesc}
                </div>
              </div>
              <Switch.Root
                className="adw-switch"
                checked={options.trim.losslessCopy}
                onCheckedChange={(v) => update("trim", { ...options.trim, losslessCopy: v })}
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-[12.5px]">{t.extractAudio}</span>
              <Switch.Root
                className="adw-switch"
                checked={options.extractAudio}
                onCheckedChange={(v) =>
                  onChange({ ...options, extractAudio: v, muteVideo: v ? false : options.muteVideo })
                }
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-[12.5px]">{t.muteVideo}</span>
              <Switch.Root
                className="adw-switch"
                checked={options.muteVideo}
                onCheckedChange={(v) =>
                  onChange({ ...options, muteVideo: v, extractAudio: v ? false : options.extractAudio })
                }
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-[12.5px]">{t.loudnorm}</span>
              <Switch.Root
                className="adw-switch"
                checked={options.loudnorm}
                onCheckedChange={(v) => update("loudnorm", v)}
              >
                <Switch.Thumb className="adw-switch-thumb" />
              </Switch.Root>
            </div>

            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-[12.5px]">{t.audioBitrate}</span>
              <select
                className="adw-input font-mono"
                value={options.audioBitrateKbps}
                onChange={(e) => update("audioBitrateKbps", Number(e.target.value))}
              >
                {[64, 96, 128, 160, 192, 256, 320].map((br) => (
                  <option key={br} value={br}>
                    {br} kbps
                  </option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* CONVERT */}
        {options.mode === "convert" && (
          <section className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium">{t.imageFormat}</span>
              <select
                className="adw-input font-mono"
                value={options.imageFormat}
                onChange={(e) => update("imageFormat", e.target.value as ImageFormat)}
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

            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium">{t.videoFormat}</span>
              <select
                className="adw-input font-mono"
                value={options.videoFormat}
                onChange={(e) => update("videoFormat", e.target.value as VideoFormat)}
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

            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium">{t.videoCodec}</span>
              <select
                className="adw-input font-mono"
                value={options.videoCodec}
                onChange={(e) => update("videoCodec", e.target.value as VideoCodec)}
              >
                <option value="h264">H.264</option>
                <option value="h265">H.265 / HEVC</option>
                <option value="av1">AV1 (SVT)</option>
                <option value="vp9">VP9</option>
              </select>
            </div>

            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium">{t.audioFormat}</span>
              <select
                className="adw-input font-mono"
                value={options.audioFormat}
                onChange={(e) => update("audioFormat", e.target.value as AudioFormat)}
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

            {(options.videoFormat === "gif" || options.videoFormat === "animated_webp") && (
              <div className="p-3 grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    GIF FPS
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    value={options.gifFps}
                    onChange={(e) => update("gifFps", Number(e.target.value))}
                    className="adw-input font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                    {t.width} (px)
                  </label>
                  <input
                    type="number"
                    min={120}
                    max={1920}
                    value={options.gifWidth}
                    onChange={(e) => update("gifWidth", Number(e.target.value))}
                    className="adw-input font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </section>
        )}

        {/* Output Destination (Always Visible) */}
        <section className="flex flex-col gap-1.5 mt-1">
          <span className="text-[12px] font-medium px-1" style={{ color: "var(--text-secondary)" }}>
            {t.output}
          </span>
          <div className="adw-card divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="p-2.5">
              <select
                className="adw-input w-full"
                value={options.outputPolicy}
                onChange={(e) => update("outputPolicy", e.target.value as OutputPolicy)}
              >
                <option value="same_dir_suffix">{t.policySameSuffix}</option>
                <option value="custom_dir">{t.policyCustomDir}</option>
                <option value="overwrite">{t.policyOverwrite}</option>
              </select>
            </div>

            {options.outputPolicy === "same_dir_suffix" && (
              <div className="p-2.5 flex items-center justify-between gap-2">
                <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                  {t.suffix}
                </span>
                <input
                  type="text"
                  value={options.suffix}
                  onChange={(e) => update("suffix", e.target.value)}
                  className="adw-input font-mono w-[120px]"
                />
              </div>
            )}

            {options.outputPolicy === "custom_dir" && (
              <div className="p-2.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={options.outputDir || ""}
                  placeholder="Select folder..."
                  className="adw-input flex-1 min-w-0 font-mono text-[11.5px]"
                />
                <button type="button" className="adw-btn h-[30px] px-2.5" onClick={onPickOutputDir}>
                  <FolderOpen size={14} strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Sticky Primary Action */}
      <div className="p-3 border-t" style={{ borderColor: "var(--border-hairline)" }}>
        {isProcessing ? (
          <button
            type="button"
            className="adw-btn adw-btn-danger w-full h-[38px]"
            onClick={onCancelBatch}
          >
            <Square size={14} strokeWidth={2} />
            <span>{t.cancel}</span>
          </button>
        ) : (
          <button
            type="button"
            className="adw-btn adw-btn-primary w-full h-[38px]"
            onClick={onStartBatch}
            disabled={queueCount === 0}
          >
            <Play size={14} strokeWidth={2} />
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
