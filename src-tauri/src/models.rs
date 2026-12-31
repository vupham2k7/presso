use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaKind {
    Image,
    Video,
    Audio,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub id: String,
    pub path: String,
    pub file_name: String,
    pub ext: String,
    pub kind: MediaKind,
    pub size_bytes: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_secs: Option<f64>,
    pub codec: Option<String>,
    pub fps: Option<f64>,
    pub bitrate_kbps: Option<u32>,
    pub has_audio: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolMode {
    Compress,
    ResizeCrop,
    TrimAudio,
    Convert,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImageFormat {
    Original,
    Jpeg,
    Png,
    Webp,
    Avif,
    Bmp,
    Tiff,
    Ico,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoFormat {
    Original,
    Mp4,
    Webm,
    Mkv,
    Mov,
    Gif,
    AnimatedWebp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AudioFormat {
    Original,
    Opus,
    Mp3,
    Aac,
    Flac,
    Wav,
    Ogg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResizeFilter {
    Lanczos3,
    CatmullRom,
    Bilinear,
    Nearest,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResizeConfig {
    pub enabled: bool,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub keep_aspect: bool,
    pub no_upscale: bool,
    pub filter: ResizeFilter,
}

impl Default for ResizeConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            width: None,
            height: None,
            keep_aspect: true,
            no_upscale: true,
            filter: ResizeFilter::Lanczos3,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropRect {
    pub enabled: bool,
    /// Normalized coordinates in [0.0, 1.0]
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Default for CropRect {
    fn default() -> Self {
        Self {
            enabled: false,
            x: 0.0,
            y: 0.0,
            width: 1.0,
            height: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformConfig {
    pub rotate_deg: u16, // 0, 90, 180, 270
    pub flip_h: bool,
    pub flip_v: bool,
}

impl Default for TransformConfig {
    fn default() -> Self {
        Self {
            rotate_deg: 0,
            flip_h: false,
            flip_v: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimConfig {
    pub enabled: bool,
    pub start_secs: f64,
    pub end_secs: f64,
    pub lossless_copy: bool,
}

impl Default for TrimConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            start_secs: 0.0,
            end_secs: 0.0,
            lossless_copy: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OutputPolicy {
    SameDirSuffix,
    CustomDir,
    Overwrite,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VideoCodec {
    H264,
    H265,
    Av1,
    Vp9,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobOptions {
    pub mode: ToolMode,
    pub quality: u8, // 1..=100
    pub png_lossy: bool,
    pub strip_metadata: bool,
    pub target_size_mb: Option<f64>,
    #[serde(default = "default_true")]
    pub auto_downscale: bool,
    pub use_gpu: bool,
    pub video_codec: VideoCodec,
    pub audio_bitrate_kbps: u32,
    pub extract_audio: bool,
    pub mute_video: bool,
    pub loudnorm: bool,
    pub gif_fps: u32,
    pub gif_width: u32,
    pub image_format: ImageFormat,
    pub video_format: VideoFormat,
    pub audio_format: AudioFormat,
    pub resize: ResizeConfig,
    pub crop: CropRect,
    pub transform: TransformConfig,
    pub trim: TrimConfig,
    pub output_policy: OutputPolicy,
    pub output_dir: Option<String>,
    pub suffix: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HwCapabilities {
    pub ffmpeg_available: bool,
    pub ffmpeg_path: Option<String>,
    pub nvenc: bool,
    pub qsv: bool,
    pub amf: bool,
    pub recommended_encoder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResult {
    pub before_bytes: u64,
    pub after_bytes: u64,
    pub saved_percent: f64,
    pub after_width: u32,
    pub after_height: u32,
    pub after_format: String,
    pub after_data_url: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgressEvent {
    pub id: String,
    pub progress: f64, // 0.0..=1.0
    pub stage: String,
    pub speed: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Done,
    Error,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobResult {
    pub id: String,
    pub input_path: String,
    pub output_path: String,
    pub input_bytes: u64,
    pub output_bytes: u64,
    pub saved_bytes: i64,
    pub saved_percent: f64,
    pub elapsed_ms: u64,
    pub status: JobStatus,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegDownloadProgress {
    pub percent: f64,
    pub message: String,
    pub done: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchIntent {
    pub action: String,
    pub paths: Vec<String>,
    pub auto_run: bool,
}

pub fn classify_extension(ext: &str) -> MediaKind {
    match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" | "png" | "webp" | "avif" | "bmp" | "tif" | "tiff" | "ico" | "jfif" => {
            MediaKind::Image
        }
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "wmv" | "flv" | "m4v" | "ts" | "gif" => {
            MediaKind::Video
        }
        "mp3" | "wav" | "flac" | "ogg" | "opus" | "aac" | "m4a" | "wma" => MediaKind::Audio,
        _ => MediaKind::Unknown,
    }
}

pub fn saved_stats(input_bytes: u64, output_bytes: u64) -> (i64, f64) {
    let saved = input_bytes as i64 - output_bytes as i64;
    let pct = if input_bytes > 0 {
        (saved as f64 / input_bytes as f64) * 100.0
    } else {
        0.0
    };
    (saved, pct)
}
