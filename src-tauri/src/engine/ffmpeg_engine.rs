use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use thiserror::Error;

use crate::models::{
    classify_extension, AudioFormat, HwCapabilities, JobOptions, MediaInfo, MediaKind,
    OutputPolicy, VideoCodec, VideoFormat,
};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Error)]
pub enum FfmpegError {
    #[error("FFmpeg not found. Install FFmpeg sidecar first.")]
    NotFound,
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("FFmpeg execution failed: {0}")]
    Failed(String),
    #[error("Job cancelled")]
    Cancelled,
}

pub fn new_ffmpeg_command(program: &Path) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn app_ffmpeg_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| std::env::temp_dir())
        .join("Presso")
        .join("bin")
}

pub fn resolve_ffmpeg_path() -> Option<PathBuf> {
    // 1. Next to current executable
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let local = dir.join(if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" });
            if local.exists() {
                return Some(local);
            }
        }
    }
    // 2. Presso AppData bin directory
    let data_bin = app_ffmpeg_dir().join(if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    });
    if data_bin.exists() {
        return Some(data_bin);
    }
    // 3. System PATH via ffmpeg-sidecar or where/which
    let sidecar_path = ffmpeg_sidecar::paths::ffmpeg_path();
    if sidecar_path.exists() {
        return Some(sidecar_path);
    }
    let checker = new_ffmpeg_command(Path::new(if cfg!(windows) { "where" } else { "which" }))
        .arg("ffmpeg")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output();
    if let Ok(out) = checker {
        if out.status.success() {
            let line = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            if !line.is_empty() {
                let p = PathBuf::from(line);
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }
    None
}

pub fn download_ffmpeg_sidecar() -> Result<PathBuf, FfmpegError> {
    let dest_dir = app_ffmpeg_dir();
    std::fs::create_dir_all(&dest_dir)?;
    let url = ffmpeg_sidecar::download::ffmpeg_download_url()
        .map_err(|e| FfmpegError::Failed(e.to_string()))?;
    let archive = ffmpeg_sidecar::download::download_ffmpeg_package(url, &dest_dir)
        .map_err(|e| FfmpegError::Failed(e.to_string()))?;
    ffmpeg_sidecar::download::unpack_ffmpeg(&archive, &dest_dir)
        .map_err(|e| FfmpegError::Failed(e.to_string()))?;
    let bin = dest_dir.join(if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    });
    if bin.exists() {
        Ok(bin)
    } else {
        resolve_ffmpeg_path().ok_or(FfmpegError::NotFound)
    }
}

pub fn detect_hw_encoders(ffmpeg_path: Option<&Path>) -> HwCapabilities {
    let Some(ff) = ffmpeg_path else {
        return HwCapabilities {
            ffmpeg_available: false,
            ffmpeg_path: None,
            nvenc: false,
            qsv: false,
            amf: false,
            recommended_encoder: "libx264".into(),
        };
    };

    let output = new_ffmpeg_command(ff)
        .args(["-hide_banner", "-encoders"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output();

    let text = output
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let nvenc = text.contains("h264_nvenc");
    let qsv = text.contains("h264_qsv");
    let amf = text.contains("h264_amf");

    let recommended_encoder = if nvenc {
        "h264_nvenc"
    } else if qsv {
        "h264_qsv"
    } else if amf {
        "h264_amf"
    } else {
        "libx264"
    }
    .to_string();

    HwCapabilities {
        ffmpeg_available: true,
        ffmpeg_path: Some(ff.to_string_lossy().to_string()),
        nvenc,
        qsv,
        amf,
        recommended_encoder,
    }
}

pub fn probe_media(path: &Path, ffmpeg_path: Option<&Path>) -> Result<MediaInfo, FfmpegError> {
    let meta = std::fs::metadata(path)?;
    let size_bytes = meta.len();
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let kind = classify_extension(&ext);

    let mut info = MediaInfo {
        id: uuid::Uuid::new_v4().to_string(),
        path: path.to_string_lossy().to_string(),
        file_name,
        ext,
        kind,
        size_bytes,
        width: None,
        height: None,
        duration_secs: None,
        codec: None,
        fps: None,
        bitrate_kbps: None,
        has_audio: matches!(kind, MediaKind::Audio),
    };

    if kind == MediaKind::Image {
        if let Ok((w, h)) = image::image_dimensions(path) {
            info.width = Some(w);
            info.height = Some(h);
        }
        return Ok(info);
    }

    if let Some(ff) = ffmpeg_path {
        if let Ok(out) = new_ffmpeg_command(ff)
            .args(["-hide_banner", "-i"])
            .arg(path)
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output()
        {
            let stderr = String::from_utf8_lossy(&out.stderr);
            parse_ffmpeg_probe_stderr(&stderr, &mut info);
        }
        if matches!(kind, MediaKind::Video | MediaKind::Audio)
            && info.duration_secs.unwrap_or(0.0) <= 0.0
        {
            if let Some(secs) = probe_duration_fallback(ff, path) {
                info.duration_secs = Some(secs);
            }
        }
    }

    Ok(info)
}

pub fn probe_duration_fallback(ffmpeg_path: &Path, path: &Path) -> Option<f64> {
    let out = new_ffmpeg_command(ffmpeg_path)
        .args(["-hide_banner", "-i"])
        .arg(path)
        .args(["-map", "0:v:0?", "-c", "copy", "-f", "null", "-"])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .ok()?;
    let stderr = String::from_utf8_lossy(&out.stderr);
    let mut last_secs: Option<f64> = None;
    for line in stderr.lines() {
        if let Some(t) = line.split("time=").nth(1) {
            if let Some(tc) = t.split_whitespace().next() {
                if let Some(secs) = parse_timecode(tc) {
                    if secs > 0.0 {
                        last_secs = Some(secs);
                    }
                }
            }
        }
    }
    last_secs
}

fn parse_ffmpeg_probe_stderr(stderr: &str, info: &mut MediaInfo) {
    for line in stderr.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("Duration:") {
            if let Some(dur_str) = trimmed
                .strip_prefix("Duration:")
                .and_then(|s| s.split(',').next())
            {
                if let Some(secs) = parse_timecode(dur_str.trim()) {
                    info.duration_secs = Some(secs);
                }
            }
            if let Some(br_part) = trimmed.split("bitrate:").nth(1) {
                if let Some(num) = br_part.split_whitespace().next() {
                    if let Ok(br) = num.parse::<u32>() {
                        info.bitrate_kbps = Some(br);
                    }
                }
            }
        } else if trimmed.contains("Video:") {
            if let Some(after) = trimmed.split("Video:").nth(1) {
                let codec = after
                    .split(|c: char| c == ',' || c == ' ')
                    .find(|s| !s.is_empty());
                if let Some(c) = codec {
                    info.codec = Some(c.to_string());
                }
                for token in after.split(',') {
                    let t = token.trim();
                    if t.ends_with("fps") {
                        if let Some(num) = t.split_whitespace().next() {
                            if let Ok(fps) = num.parse::<f64>() {
                                info.fps = Some(fps);
                            }
                        }
                    }
                    // Look for WxH pattern like 1920x1080
                    if let Some(res) = extract_resolution(t) {
                        info.width = Some(res.0);
                        info.height = Some(res.1);
                    }
                }
            }
        } else if trimmed.contains("Audio:") {
            info.has_audio = true;
            if info.kind == MediaKind::Audio && info.codec.is_none() {
                if let Some(after) = trimmed.split("Audio:").nth(1) {
                    let codec = after
                        .split(|c: char| c == ',' || c == ' ')
                        .find(|s| !s.is_empty());
                    if let Some(c) = codec {
                        info.codec = Some(c.to_string());
                    }
                }
            }
        }
    }
}

fn extract_resolution(s: &str) -> Option<(u32, u32)> {
    for part in s.split_whitespace() {
        let clean = part.trim_end_matches(|c: char| !c.is_ascii_digit());
        if let Some((w_str, h_str)) = clean.split_once('x') {
            if let (Ok(w), Ok(h)) = (w_str.parse::<u32>(), h_str.parse::<u32>()) {
                if w >= 16 && h >= 16 && w <= 16384 && h <= 16384 {
                    return Some((w, h));
                }
            }
        }
    }
    None
}

pub fn parse_timecode(tc: &str) -> Option<f64> {
    let parts: Vec<&str> = tc.trim().split(':').collect();
    if parts.len() != 3 {
        return None;
    }
    let h: f64 = parts[0].parse().ok()?;
    let m: f64 = parts[1].parse().ok()?;
    let s: f64 = parts[2].parse().ok()?;
    Some(h * 3600.0 + m * 60.0 + s)
}

pub fn format_timecode(secs: f64) -> String {
    let clamped = secs.max(0.0);
    let h = (clamped / 3600.0).floor() as u32;
    let m = ((clamped % 3600.0) / 60.0).floor() as u32;
    let s = clamped % 60.0;
    format!("{h:02}:{m:02}:{s:06.3}")
}

/// Caps audio bitrate when targeting a tight total file size so video retains usable quality.
pub fn effective_target_audio_kbps(
    target_mb: f64,
    duration_secs: f64,
    requested_audio_kbps: u32,
    has_audio: bool,
) -> u32 {
    if !has_audio {
        return 0;
    }
    let safe_dur = duration_secs.max(1.0);
    let total_kbps = (target_mb.max(0.5) * 8192.0 * 0.92) / safe_dur;
    if total_kbps < 500.0 {
        requested_audio_kbps.min(64)
    } else if total_kbps < 1000.0 {
        requested_audio_kbps.min(96)
    } else {
        requested_audio_kbps.min(128)
    }
}

/// Pure function: returns a smart max height cap when targeting a tight video bitrate
/// so low-bitrate encodes stay crisp instead of blocky macroblocks. Never upscales.
pub fn compute_smart_video_max_height(video_kbps: u32, src_height: Option<u32>) -> Option<u32> {
    let cap = if video_kbps < 450 {
        480
    } else if video_kbps < 1200 {
        720
    } else if video_kbps < 2800 {
        1080
    } else {
        return None;
    };
    if let Some(h) = src_height {
        if h <= cap {
            return None;
        }
    }
    Some(cap)
}

/// Pure function: calculates target video bitrate in kbps for a target file size (MB).
/// Leaves 8% container/muxing overhead headroom and enforces a safe minimum floor.
pub fn calculate_target_video_bitrate_kbps(
    target_mb: f64,
    duration_secs: f64,
    audio_kbps: u32,
) -> u32 {
    let safe_dur = duration_secs.max(1.0);
    let total_kbps = (target_mb.max(0.5) * 8192.0 * 0.92) / safe_dur;
    let video_kbps = total_kbps - (audio_kbps as f64);
    video_kbps.round().max(100.0) as u32
}

pub fn resolve_av_output_path(info: &MediaInfo, options: &JobOptions) -> PathBuf {
    let input_path = Path::new(&info.path);
    let stem = input_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let parent = input_path.parent().unwrap_or_else(|| Path::new("."));

    let ext = if options.extract_audio || info.kind == MediaKind::Audio {
        match options.audio_format {
            AudioFormat::Original => {
                if info.kind == MediaKind::Video {
                    "m4a"
                } else {
                    info.ext.as_str()
                }
            }
            AudioFormat::Opus => "opus",
            AudioFormat::Mp3 => "mp3",
            AudioFormat::Aac => "m4a",
            AudioFormat::Flac => "flac",
            AudioFormat::Wav => "wav",
            AudioFormat::Ogg => "ogg",
        }
    } else {
        match options.video_format {
            VideoFormat::Original => info.ext.as_str(),
            VideoFormat::Mp4 => "mp4",
            VideoFormat::Webm => "webm",
            VideoFormat::Mkv => "mkv",
            VideoFormat::Mov => "mov",
            VideoFormat::Gif => "gif",
            VideoFormat::AnimatedWebp => "webp",
        }
    };

    match options.output_policy {
        OutputPolicy::Overwrite => input_path.with_extension(ext),
        OutputPolicy::CustomDir => {
            let dir = options
                .output_dir
                .as_deref()
                .filter(|d| !d.trim().is_empty())
                .map(PathBuf::from)
                .unwrap_or_else(|| parent.to_path_buf());
            dir.join(format!("{stem}{}.{ext}", options.suffix))
        }
        OutputPolicy::SameDirSuffix => {
            let suffix = if options.suffix.is_empty() {
                "_opt"
            } else {
                &options.suffix
            };
            let candidate = parent.join(format!("{stem}{suffix}.{ext}"));
            if candidate == input_path {
                parent.join(format!("{stem}_presso.{ext}"))
            } else {
                candidate
            }
        }
    }
}

pub fn build_ffmpeg_args(
    input: &str,
    output: &str,
    info: &MediaInfo,
    options: &JobOptions,
    hw: &HwCapabilities,
) -> Vec<String> {
    let mut args = vec!["-y".into(), "-hide_banner".into()];

    let trim_active = options.trim.enabled && options.trim.end_secs > options.trim.start_secs;
    if trim_active {
        args.push("-ss".into());
        args.push(format_timecode(options.trim.start_secs));
    }

    args.push("-i".into());
    args.push(input.into());

    if trim_active {
        args.push("-t".into());
        args.push(format!("{:.3}", options.trim.end_secs - options.trim.start_secs));
    }

    // Metadata stripping
    if options.strip_metadata {
        args.push("-map_metadata".into());
        args.push("-1".into());
    }

    // Pure Audio or Extract Audio from Video
    if options.extract_audio || info.kind == MediaKind::Audio {
        args.push("-vn".into());
        if options.loudnorm {
            args.push("-af".into());
            args.push("loudnorm=I=-16:TP=-1.5:LRA=11".into());
        }
        if trim_active && options.trim.lossless_copy && !options.loudnorm && options.audio_format == AudioFormat::Original {
            args.extend(["-c:a".into(), "copy".into()]);
        } else {
            append_audio_codec_args(&mut args, options.audio_format, options.audio_bitrate_kbps);
        }
        args.push(output.into());
        return args;
    }

    // High-Quality 2-pass Palette GIF
    if options.video_format == VideoFormat::Gif {
        let fps = options.gif_fps.clamp(5, 30);
        let w = options.gif_width.max(120);
        let mut chain = format!("fps={fps},scale={w}:-1:flags=lanczos");
        if options.crop.enabled {
            let crop_filter = build_crop_filter(info, &options.crop);
            if let Some(cf) = crop_filter {
                chain = format!("{cf},{chain}");
            }
        }
        args.push("-vf".into());
        args.push(format!(
            "{chain},split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5"
        ));
        args.push("-an".into());
        args.push(output.into());
        return args;
    }

    // Animated WebP
    if options.video_format == VideoFormat::AnimatedWebp {
        let fps = options.gif_fps.clamp(5, 30);
        let w = options.gif_width.max(120);
        args.extend([
            "-vf".into(),
            format!("fps={fps},scale={w}:-1:flags=lanczos"),
            "-c:v".into(),
            "libwebp".into(),
            "-lossless".into(),
            "0".into(),
            "-q:v".into(),
            options.quality.clamp(1, 100).to_string(),
            "-loop".into(),
            "0".into(),
            "-an".into(),
            output.into(),
        ]);
        return args;
    }

    let needs_video_filter = options.crop.enabled
        || options.resize.enabled
        || options.transform.rotate_deg % 360 != 0
        || options.transform.flip_h
        || options.transform.flip_v;

    // Lossless Instant Trim / Stream Copy fast path
    if trim_active
        && options.trim.lossless_copy
        && !needs_video_filter
        && !options.mute_video
        && !options.loudnorm
        && options.target_size_mb.is_none()
        && options.video_format == VideoFormat::Original
    {
        args.extend([
            "-c".into(),
            "copy".into(),
            "-avoid_negative_ts".into(),
            "make_zero".into(),
            output.into(),
        ]);
        return args;
    }

    // Pre-compute target-size bitrate so we can apply smart auto-downscale before building -vf
    let mut effective_audio_kbps = options.audio_bitrate_kbps;
    let target_video_kbps = options.target_size_mb.map(|target_mb| {
        let dur = if trim_active {
            options.trim.end_secs - options.trim.start_secs
        } else {
            info.duration_secs.unwrap_or(10.0)
        };
        effective_audio_kbps = if options.mute_video || !info.has_audio {
            0
        } else {
            effective_target_audio_kbps(target_mb, dur, options.audio_bitrate_kbps, info.has_audio)
        };
        calculate_target_video_bitrate_kbps(target_mb, dur, effective_audio_kbps)
    });

    // Compose Video Filter Graph
    let mut filters = Vec::new();
    if let Some(cf) = build_crop_filter(info, &options.crop) {
        filters.push(cf);
    }
    match options.transform.rotate_deg % 360 {
        90 => filters.push("transpose=1".into()),
        180 => filters.push("transpose=2,transpose=2".into()),
        270 => filters.push("transpose=2".into()),
        _ => {}
    }
    if options.transform.flip_h {
        filters.push("hflip".into());
    }
    if options.transform.flip_v {
        filters.push("vflip".into());
    }
    if options.resize.enabled {
        let w_expr = options
            .resize
            .width
            .map(|w| format!("min(iw,{w})"))
            .unwrap_or_else(|| "-2".into());
        let h_expr = options
            .resize
            .height
            .map(|h| format!("min(ih,{h})"))
            .unwrap_or_else(|| "-2".into());
        if options.resize.width.is_some() && options.resize.height.is_some() {
            if options.resize.no_upscale {
                filters.push(format!(
                    "scale='trunc({w_expr}/2)*2':'trunc({h_expr}/2)*2':flags=lanczos"
                ));
            } else {
                let w = (options.resize.width.unwrap() / 2) * 2;
                let h = (options.resize.height.unwrap() / 2) * 2;
                filters.push(format!("scale={}:{}:flags=lanczos", w.max(2), h.max(2)));
            }
        } else if let Some(w) = options.resize.width {
            let even_w = (w / 2) * 2;
            if options.resize.no_upscale {
                filters.push(format!(
                    "scale='min(iw,{})':-2:flags=lanczos",
                    even_w.max(2)
                ));
            } else {
                filters.push(format!("scale={}:-2:flags=lanczos", even_w.max(2)));
            }
        } else if let Some(h) = options.resize.height {
            let even_h = (h / 2) * 2;
            if options.resize.no_upscale {
                filters.push(format!(
                    "scale=-2:'min(ih,{})':flags=lanczos",
                    even_h.max(2)
                ));
            } else {
                filters.push(format!("scale=-2:{}:flags=lanczos", even_h.max(2)));
            }
        }
    } else if options.auto_downscale {
        if let Some(v_kbps) = target_video_kbps {
            if let Some(max_h) = compute_smart_video_max_height(v_kbps, info.height) {
                filters.push(format!("scale=-2:'min(ih,{max_h})':flags=lanczos"));
            }
        }
    }
    if !filters.is_empty() {
        args.push("-vf".into());
        args.push(filters.join(","));
    }

    // Video codec selection (GPU vs CPU)
    // Calibrated perceptual curve: q=100 -> CRF 18, q=78 -> CRF 24, q=50 -> CRF 32, q=10 -> CRF 44
    let q = options.quality.clamp(10, 100) as f64;
    let crf = (18.0 + ((100.0 - q) / 90.0) * 26.0)
        .round()
        .clamp(18.0, 44.0) as u32;

    let effective_codec = if options.video_format == VideoFormat::Webm {
        VideoCodec::Vp9
    } else {
        options.video_codec
    };

    let encoder_name = select_video_encoder(effective_codec, options.use_gpu, hw);
    args.extend(["-c:v".into(), encoder_name.clone()]);

    if let Some(v_kbps) = target_video_kbps {
        let maxrate = (v_kbps as f64 * 1.10).round() as u32;
        let bufsize = (v_kbps as f64 * 1.5).round() as u32;

        if encoder_name.ends_with("_nvenc") {
            args.extend([
                "-rc".into(),
                "vbr".into(),
                "-preset".into(),
                "p4".into(),
                "-b:v".into(),
                format!("{v_kbps}k"),
                "-maxrate".into(),
                format!("{maxrate}k"),
                "-bufsize".into(),
                format!("{bufsize}k"),
            ]);
        } else if encoder_name == "libx264" || encoder_name == "libx265" {
            args.extend([
                "-preset".into(),
                "medium".into(),
                "-b:v".into(),
                format!("{v_kbps}k"),
                "-maxrate".into(),
                format!("{maxrate}k"),
                "-bufsize".into(),
                format!("{bufsize}k"),
            ]);
        } else {
            args.extend([
                "-b:v".into(),
                format!("{v_kbps}k"),
                "-maxrate".into(),
                format!("{maxrate}k"),
                "-bufsize".into(),
                format!("{bufsize}k"),
            ]);
        }
    } else if encoder_name.ends_with("_nvenc") {
        let nvenc_cq = (crf + 2).min(46);
        args.extend([
            "-rc".into(),
            "vbr".into(),
            "-cq".into(),
            nvenc_cq.to_string(),
            "-preset".into(),
            "p4".into(),
        ]);
    } else if encoder_name.ends_with("_qsv") {
        args.extend(["-global_quality".into(), crf.to_string()]);
    } else if encoder_name.ends_with("_amf") {
        args.extend(["-rc".into(), "cqp".into(), "-qp_i".into(), crf.to_string(), "-qp_p".into(), crf.to_string()]);
    } else if encoder_name == "libvpx-vp9" {
        args.extend(["-crf".into(), crf.to_string(), "-b:v".into(), "0".into(), "-row-mt".into(), "1".into()]);
    } else if encoder_name == "libsvtav1" {
        args.extend(["-crf".into(), crf.to_string(), "-preset".into(), "6".into()]);
    } else {
        args.extend(["-crf".into(), crf.to_string(), "-preset".into(), "medium".into()]);
    }

    args.extend(["-pix_fmt".into(), "yuv420p".into()]);

    if options.video_format == VideoFormat::Mp4 || options.video_format == VideoFormat::Mov {
        args.extend(["-movflags".into(), "+faststart".into()]);
    }

    // Audio stream handling
    if options.mute_video || !info.has_audio {
        args.push("-an".into());
    } else {
        if options.loudnorm {
            args.extend(["-af".into(), "loudnorm=I=-16:TP=-1.5:LRA=11".into()]);
        }
        let target_a = if options.video_format == VideoFormat::Webm {
            AudioFormat::Opus
        } else {
            AudioFormat::Aac
        };
        append_audio_codec_args(&mut args, target_a, effective_audio_kbps);
    }

    args.push(output.into());
    args
}

fn build_crop_filter(info: &MediaInfo, crop: &crate::models::CropRect) -> Option<String> {
    if !crop.enabled {
        return None;
    }
    if let (Some(sw), Some(sh)) = (info.width, info.height) {
        let x = ((crop.x.clamp(0.0, 0.99) * sw as f64).round() as u32 / 2) * 2;
        let y = ((crop.y.clamp(0.0, 0.99) * sh as f64).round() as u32 / 2) * 2;
        let w = ((crop.width.clamp(0.01, 1.0) * sw as f64).round() as u32 / 2) * 2;
        let h = ((crop.height.clamp(0.01, 1.0) * sh as f64).round() as u32 / 2) * 2;
        let safe_w = w.max(2).min(sw.saturating_sub(x).max(2));
        let safe_h = h.max(2).min(sh.saturating_sub(y).max(2));
        Some(format!("crop={safe_w}:{safe_h}:{x}:{y}"))
    } else {
        Some(format!(
            "crop=trunc(iw*{:.4}/2)*2:trunc(ih*{:.4}/2)*2:trunc(iw*{:.4}/2)*2:trunc(ih*{:.4}/2)*2",
            crop.width.clamp(0.01, 1.0),
            crop.height.clamp(0.01, 1.0),
            crop.x.clamp(0.0, 0.99),
            crop.y.clamp(0.0, 0.99),
        ))
    }
}

fn select_video_encoder(codec: VideoCodec, use_gpu: bool, hw: &HwCapabilities) -> String {
    if use_gpu {
        match codec {
            VideoCodec::H264 => {
                if hw.nvenc {
                    return "h264_nvenc".into();
                }
                if hw.qsv {
                    return "h264_qsv".into();
                }
                if hw.amf {
                    return "h264_amf".into();
                }
            }
            VideoCodec::H265 => {
                if hw.nvenc {
                    return "hevc_nvenc".into();
                }
                if hw.qsv {
                    return "hevc_qsv".into();
                }
                if hw.amf {
                    return "hevc_amf".into();
                }
            }
            _ => {}
        }
    }
    match codec {
        VideoCodec::H264 => "libx264".into(),
        VideoCodec::H265 => "libx265".into(),
        VideoCodec::Av1 => "libsvtav1".into(),
        VideoCodec::Vp9 => "libvpx-vp9".into(),
    }
}

fn append_audio_codec_args(args: &mut Vec<String>, fmt: AudioFormat, bitrate_kbps: u32) {
    let br = format!("{}k", bitrate_kbps.clamp(32, 320));
    match fmt {
        AudioFormat::Opus | AudioFormat::Ogg => {
            args.extend(["-c:a".into(), "libopus".into(), "-b:a".into(), br]);
        }
        AudioFormat::Mp3 => {
            args.extend(["-c:a".into(), "libmp3lame".into(), "-b:a".into(), br]);
        }
        AudioFormat::Aac | AudioFormat::Original => {
            args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), br]);
        }
        AudioFormat::Flac => {
            args.extend(["-c:a".into(), "flac".into()]);
        }
        AudioFormat::Wav => {
            args.extend(["-c:a".into(), "pcm_s16le".into()]);
        }
    }
}

pub fn run_ffmpeg_job<F>(
    ffmpeg_path: &Path,
    info: &MediaInfo,
    options: &JobOptions,
    hw: &HwCapabilities,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> Result<(PathBuf, u64, u64), FfmpegError>
where
    F: Fn(f64, Option<String>) + Send + 'static,
{
    let mut effective_info = info.clone();
    let trim_active = options.trim.enabled && options.trim.end_secs > options.trim.start_secs;

    if matches!(effective_info.kind, MediaKind::Video | MediaKind::Audio)
        && effective_info.duration_secs.unwrap_or(0.0) <= 0.0
    {
        if let Ok(probed) = probe_media(Path::new(&effective_info.path), Some(ffmpeg_path)) {
            if probed.duration_secs.unwrap_or(0.0) > 0.0 {
                effective_info.duration_secs = probed.duration_secs;
            }
            if effective_info.width.is_none() {
                effective_info.width = probed.width;
            }
            if effective_info.height.is_none() {
                effective_info.height = probed.height;
            }
            if probed.bitrate_kbps.is_some() {
                effective_info.bitrate_kbps = probed.bitrate_kbps;
            }
            effective_info.has_audio = probed.has_audio;
        }
    }

    if options.target_size_mb.is_some()
        && !trim_active
        && effective_info.duration_secs.unwrap_or(0.0) <= 0.0
    {
        return Err(FfmpegError::Failed(
            "Could not determine media duration for target file size.".into(),
        ));
    }

    let output_path = resolve_av_output_path(&effective_info, options);
    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let total_dur = if trim_active {
        options.trim.end_secs - options.trim.start_secs
    } else {
        effective_info.duration_secs.unwrap_or(1.0)
    }
    .max(0.1);

    let run_once = |job_opts: &JobOptions| -> Result<u64, FfmpegError> {
        let args = build_ffmpeg_args(
            &effective_info.path,
            &output_path.to_string_lossy(),
            &effective_info,
            job_opts,
            hw,
        );

        let mut child = new_ffmpeg_command(ffmpeg_path)
            .args(&args)
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()?;

        let mut last_error_line = String::new();
        if let Some(stderr) = child.stderr.take() {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                if cancel.load(Ordering::Relaxed) {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = std::fs::remove_file(&output_path);
                    return Err(FfmpegError::Cancelled);
                }
                if let Some(t) = line.split("time=").nth(1) {
                    if let Some(tc) = t.split_whitespace().next() {
                        if let Some(secs) = parse_timecode(tc) {
                            let speed = line
                                .split("speed=")
                                .nth(1)
                                .and_then(|s| s.split_whitespace().next())
                                .map(|s| s.to_string());
                            let pct = (secs / total_dur).clamp(0.0, 0.99);
                            on_progress(pct, speed);
                        }
                    }
                } else if !line.trim().is_empty() {
                    last_error_line = line;
                }
            }
        }

        let status = child.wait()?;
        if !status.success() {
            let _ = std::fs::remove_file(&output_path);
            return Err(FfmpegError::Failed(if last_error_line.is_empty() {
                "FFmpeg exited with error".into()
            } else {
                last_error_line
            }));
        }

        Ok(std::fs::metadata(&output_path)?.len())
    };

    let mut output_bytes = run_once(options)?;

    // Automatic corrective passes (up to 2) so output strictly stays <= target_size_mb
    if let Some(target_mb) = options.target_size_mb {
        let target_bytes = target_mb * 1024.0 * 1024.0;
        let mut current_target_mb = target_mb;
        for _ in 0..2 {
            if (output_bytes as f64) <= target_bytes {
                break;
            }
            let ratio = target_bytes / (output_bytes as f64);
            current_target_mb = (current_target_mb * ratio * 0.90).max(0.4);
            let mut retry_opts = options.clone();
            retry_opts.target_size_mb = Some(current_target_mb);
            output_bytes = run_once(&retry_opts)?;
        }
    }

    Ok((output_path, effective_info.size_bytes, output_bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CropRect, ResizeConfig, ToolMode, TransformConfig, TrimConfig};

    fn sample_video_info() -> MediaInfo {
        MediaInfo {
            id: "v1".into(),
            path: "input.mp4".into(),
            file_name: "input.mp4".into(),
            ext: "mp4".into(),
            kind: MediaKind::Video,
            size_bytes: 50_000_000,
            width: Some(1920),
            height: Some(1080),
            duration_secs: Some(60.0),
            codec: Some("h264".into()),
            fps: Some(30.0),
            bitrate_kbps: Some(6500),
            has_audio: true,
        }
    }

    fn base_options() -> JobOptions {
        JobOptions {
            mode: ToolMode::Compress,
            quality: 75,
            png_lossy: false,
            strip_metadata: true,
            target_size_mb: None,
            auto_downscale: true,
            use_gpu: false,
            video_codec: VideoCodec::H264,
            audio_bitrate_kbps: 128,
            extract_audio: false,
            mute_video: false,
            loudnorm: false,
            gif_fps: 15,
            gif_width: 480,
            image_format: crate::models::ImageFormat::Original,
            video_format: VideoFormat::Original,
            audio_format: AudioFormat::Original,
            resize: ResizeConfig::default(),
            crop: CropRect::default(),
            transform: TransformConfig::default(),
            trim: TrimConfig::default(),
            output_policy: OutputPolicy::SameDirSuffix,
            output_dir: None,
            suffix: "_opt".into(),
        }
    }

    fn cpu_hw() -> HwCapabilities {
        HwCapabilities {
            ffmpeg_available: true,
            ffmpeg_path: Some("ffmpeg".into()),
            nvenc: false,
            qsv: false,
            amf: false,
            recommended_encoder: "libx264".into(),
        }
    }

    #[test]
    fn test_target_bitrate_discord_8mb() {
        let br = calculate_target_video_bitrate_kbps(8.0, 60.0, 128);
        assert!(br > 800 && br < 1000, "unexpected bitrate: {br}");
        let floor = calculate_target_video_bitrate_kbps(1.0, 600.0, 128);
        assert_eq!(floor, 100);
    }

    #[test]
    fn test_target_bitrate_email_24mb_3m17s() {
        let a_kbps = effective_target_audio_kbps(24.0, 197.0, 128, true);
        let v_kbps = calculate_target_video_bitrate_kbps(24.0, 197.0, a_kbps);
        assert!(a_kbps <= 96, "expected capped audio kbps, got {a_kbps}");
        assert!(
            (750..=950).contains(&v_kbps),
            "expected ~820 kbps for 24 MB / 197s, got {v_kbps}"
        );
    }

    #[test]
    fn test_nvenc_target_size_uses_vbr_and_cap() {
        let mut info = sample_video_info();
        info.duration_secs = Some(197.0);
        let mut opts = base_options();
        opts.use_gpu = true;
        opts.target_size_mb = Some(24.0);
        let hw = HwCapabilities {
            ffmpeg_available: true,
            ffmpeg_path: Some("ffmpeg".into()),
            nvenc: true,
            qsv: false,
            amf: false,
            recommended_encoder: "h264_nvenc".into(),
        };
        let args = build_ffmpeg_args("in.mp4", "out.mp4", &info, &opts, &hw);
        assert!(args.contains(&"h264_nvenc".into()));
        assert!(args.contains(&"-rc".into()));
        assert!(args.contains(&"vbr".into()));
        assert!(args.contains(&"-b:v".into()));
        assert!(args.contains(&"-maxrate".into()));
        assert!(args.contains(&"-bufsize".into()));
    }

    #[test]
    fn test_compute_smart_video_max_height() {
        assert_eq!(compute_smart_video_max_height(820, Some(1080)), Some(720));
        assert_eq!(compute_smart_video_max_height(320, Some(1080)), Some(480));
        assert_eq!(compute_smart_video_max_height(820, Some(720)), None);
        assert_eq!(compute_smart_video_max_height(4000, Some(1080)), None);
    }

    #[test]
    fn test_auto_downscale_and_calibrated_crf() {
        let mut info = sample_video_info();
        info.duration_secs = Some(197.0);
        let mut opts = base_options();
        opts.target_size_mb = Some(24.0);
        opts.auto_downscale = true;
        let args = build_ffmpeg_args("in.mp4", "out.mp4", &info, &opts, &cpu_hw());
        let joined = args.join(" ");
        assert!(
            joined.contains("scale=-2:'min(ih,720)'"),
            "expected smart 720p downscale in args: {joined}"
        );

        let mut q_opts = base_options();
        q_opts.quality = 78;
        let q_args = build_ffmpeg_args("in.mp4", "out.mp4", &info, &q_opts, &cpu_hw());
        let crf_pos = q_args.iter().position(|a| a == "-crf").expect("missing -crf");
        let crf_val: u32 = q_args[crf_pos + 1].parse().unwrap();
        assert!(
            (23..=26).contains(&crf_val),
            "expected calibrated CRF 23-26 for quality 78, got {crf_val}"
        );
    }

    #[test]
    fn test_build_lossless_trim_args() {
        let info = sample_video_info();
        let mut opts = base_options();
        opts.trim = TrimConfig {
            enabled: true,
            start_secs: 5.0,
            end_secs: 20.0,
            lossless_copy: true,
        };
        let args = build_ffmpeg_args("in.mp4", "out.mp4", &info, &opts, &cpu_hw());
        assert!(args.contains(&"-c".into()));
        assert!(args.contains(&"copy".into()));
        assert!(args.contains(&"-ss".into()));
    }

    #[test]
    fn test_build_gif_palette_args() {
        let info = sample_video_info();
        let mut opts = base_options();
        opts.video_format = VideoFormat::Gif;
        let args = build_ffmpeg_args("in.mp4", "out.gif", &info, &opts, &cpu_hw());
        let joined = args.join(" ");
        assert!(joined.contains("palettegen"));
        assert!(joined.contains("paletteuse"));
        assert!(args.contains(&"-an".into()));
    }

    #[test]
    fn test_build_gpu_nvenc_and_extract_audio() {
        let info = sample_video_info();
        let mut opts = base_options();
        opts.use_gpu = true;
        let hw = HwCapabilities {
            ffmpeg_available: true,
            ffmpeg_path: Some("ffmpeg".into()),
            nvenc: true,
            qsv: false,
            amf: false,
            recommended_encoder: "h264_nvenc".into(),
        };
        let args = build_ffmpeg_args("in.mp4", "out.mp4", &info, &opts, &hw);
        assert!(args.contains(&"h264_nvenc".into()));

        opts.extract_audio = true;
        opts.audio_format = AudioFormat::Opus;
        let a_args = build_ffmpeg_args("in.mp4", "out.opus", &info, &opts, &hw);
        assert!(a_args.contains(&"-vn".into()));
        assert!(a_args.contains(&"libopus".into()));
    }
}
