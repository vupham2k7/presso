export type MediaKind = "image" | "video" | "audio" | "unknown";

export interface MediaInfo {
  id: string;
  path: string;
  fileName: string;
  ext: string;
  kind: MediaKind;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSecs?: number | null;
  codec?: string | null;
  fps?: number | null;
  bitrateKbps?: number | null;
  hasAudio: boolean;
}

export type ToolMode = "compress" | "resize_crop" | "trim_audio" | "convert";

export type ImageFormat =
  | "original"
  | "jpeg"
  | "png"
  | "webp"
  | "avif"
  | "bmp"
  | "tiff"
  | "ico";

export type VideoFormat =
  | "original"
  | "mp4"
  | "webm"
  | "mkv"
  | "mov"
  | "gif"
  | "animated_webp";

export type AudioFormat =
  | "original"
  | "opus"
  | "mp3"
  | "aac"
  | "flac"
  | "wav"
  | "ogg";

export type ResizeFilter = "lanczos3" | "catmull_rom" | "bilinear" | "nearest";
export type VideoCodec = "h264" | "h265" | "av1" | "vp9";
export type OutputPolicy = "same_dir_suffix" | "custom_dir" | "overwrite";

export interface ResizeConfig {
  enabled: boolean;
  width: number | null;
  height: number | null;
  keepAspect: boolean;
  noUpscale: boolean;
  filter: ResizeFilter;
}

export interface CropRect {
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TransformConfig {
  rotateDeg: number;
  flipH: boolean;
  flipV: boolean;
}

export interface TrimConfig {
  enabled: boolean;
  startSecs: number;
  endSecs: number;
  losslessCopy: boolean;
}

export interface JobOptions {
  mode: ToolMode;
  quality: number;
  pngLossy: boolean;
  stripMetadata: boolean;
  targetSizeMb: number | null;
  autoDownscale: boolean;
  useGpu: boolean;
  videoCodec: VideoCodec;
  audioBitrateKbps: number;
  extractAudio: boolean;
  muteVideo: boolean;
  loudnorm: boolean;
  gifFps: number;
  gifWidth: number;
  imageFormat: ImageFormat;
  videoFormat: VideoFormat;
  audioFormat: AudioFormat;
  resize: ResizeConfig;
  crop: CropRect;
  transform: TransformConfig;
  trim: TrimConfig;
  outputPolicy: OutputPolicy;
  outputDir: string | null;
  suffix: string;
}

export interface HwCapabilities {
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
  nvenc: boolean;
  qsv: boolean;
  amf: boolean;
  recommendedEncoder: string;
}

export interface PreviewResult {
  beforeBytes: number;
  afterBytes: number;
  savedPercent: number;
  afterWidth: number;
  afterHeight: number;
  afterFormat: string;
  afterDataUrl: string;
  elapsedMs: number;
}

export interface JobProgressEvent {
  id: string;
  progress: number;
  stage: string;
  speed?: string | null;
}

export type JobStatus = "done" | "error" | "cancelled";

export interface JobResult {
  id: string;
  inputPath: string;
  outputPath: string;
  inputBytes: number;
  outputBytes: number;
  savedBytes: number;
  savedPercent: number;
  elapsedMs: number;
  status: JobStatus;
  error?: string | null;
}

export interface FfmpegDownloadProgress {
  percent: number;
  message: string;
  done: boolean;
  error?: string | null;
}

export interface LaunchIntent {
  action: string;
  paths: string[];
  autoRun: boolean;
}

export const DEFAULT_OPTIONS: JobOptions = {
  mode: "compress",
  quality: 80,
  pngLossy: false,
  stripMetadata: true,
  targetSizeMb: null,
  autoDownscale: true,
  useGpu: true,
  videoCodec: "h264",
  audioBitrateKbps: 128,
  extractAudio: false,
  muteVideo: false,
  loudnorm: false,
  gifFps: 15,
  gifWidth: 480,
  imageFormat: "original",
  videoFormat: "original",
  audioFormat: "original",
  resize: {
    enabled: false,
    width: null,
    height: null,
    keepAspect: true,
    noUpscale: true,
    filter: "lanczos3",
  },
  crop: {
    enabled: false,
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.8,
  },
  transform: {
    rotateDeg: 0,
    flipH: false,
    flipV: false,
  },
  trim: {
    enabled: false,
    startSecs: 0,
    endSecs: 0,
    losslessCopy: true,
  },
  outputPolicy: "same_dir_suffix",
  outputDir: null,
  suffix: "_opt",
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  if (i === 0) return `${Math.round(val)} B`;
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDuration(secs?: number | null): string {
  if (secs == null || !Number.isFinite(secs) || secs < 0) return "00:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  const ms = Math.floor((secs % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${ms}`;
}
