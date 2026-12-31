use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::Instant;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use exoquant::{convert_to_indexed, ditherer, optimizer, Color as ExoColor};
use fast_image_resize::images::Image as FirImage;
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::{DynamicImage, ImageFormat as ImgFmt, ImageReader};
use thiserror::Error;

use crate::engine::ffmpeg_engine;
use crate::models::{
    CropRect, ImageFormat, JobOptions, OutputPolicy, PreviewResult, ResizeConfig, ResizeFilter,
    TransformConfig,
};

#[derive(Debug, Error)]
pub enum ImageEngineError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Image decode/encode error: {0}")]
    Image(#[from] image::ImageError),
    #[error("JPEG encode error: {0}")]
    Jpeg(String),
    #[error("PNG optimize error: {0}")]
    Oxipng(String),
    #[error("Resize error: {0}")]
    Resize(String),
    #[error("Format requires FFmpeg sidecar: {0}")]
    NeedsFfmpeg(String),
    #[error("FFmpeg error: {0}")]
    Ffmpeg(String),
}

pub fn resolve_target_format(input_path: &Path, target: ImageFormat) -> ImageFormat {
    if target != ImageFormat::Original {
        return target;
    }
    let ext = input_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" | "jfif" => ImageFormat::Jpeg,
        "png" => ImageFormat::Png,
        "webp" => ImageFormat::Webp,
        "avif" => ImageFormat::Avif,
        "bmp" => ImageFormat::Bmp,
        "tif" | "tiff" => ImageFormat::Tiff,
        "ico" => ImageFormat::Ico,
        _ => ImageFormat::Png,
    }
}

pub fn format_extension(fmt: ImageFormat) -> &'static str {
    match fmt {
        ImageFormat::Original => "png",
        ImageFormat::Jpeg => "jpg",
        ImageFormat::Png => "png",
        ImageFormat::Webp => "webp",
        ImageFormat::Avif => "avif",
        ImageFormat::Bmp => "bmp",
        ImageFormat::Tiff => "tiff",
        ImageFormat::Ico => "ico",
    }
}

pub fn format_mime(fmt: ImageFormat) -> &'static str {
    match fmt {
        ImageFormat::Jpeg => "image/jpeg",
        ImageFormat::Png => "image/png",
        ImageFormat::Webp => "image/webp",
        ImageFormat::Avif => "image/avif",
        ImageFormat::Bmp => "image/bmp",
        ImageFormat::Tiff => "image/tiff",
        ImageFormat::Ico => "image/x-icon",
        ImageFormat::Original => "image/png",
    }
}

pub fn resolve_output_path(
    input_path: &Path,
    target_fmt: ImageFormat,
    policy: OutputPolicy,
    custom_dir: Option<&str>,
    suffix: &str,
) -> PathBuf {
    let ext = format_extension(target_fmt);
    let stem = input_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let parent = input_path.parent().unwrap_or_else(|| Path::new("."));

    match policy {
        OutputPolicy::Overwrite => input_path.with_extension(ext),
        OutputPolicy::CustomDir => {
            let dir = custom_dir
                .filter(|d| !d.trim().is_empty())
                .map(PathBuf::from)
                .unwrap_or_else(|| parent.to_path_buf());
            let clean_suffix = if suffix.is_empty() { "" } else { suffix };
            dir.join(format!("{stem}{clean_suffix}.{ext}"))
        }
        OutputPolicy::SameDirSuffix => {
            let effective_suffix = if suffix.is_empty() { "_opt" } else { suffix };
            let candidate = parent.join(format!("{stem}{effective_suffix}.{ext}"));
            if candidate == input_path {
                parent.join(format!("{stem}_presso.{ext}"))
            } else {
                candidate
            }
        }
    }
}

pub fn apply_crop(img: DynamicImage, crop: &CropRect) -> DynamicImage {
    if !crop.enabled {
        return img;
    }
    let w = img.width() as f64;
    let h = img.height() as f64;
    let cx = (crop.x.clamp(0.0, 0.99) * w).round() as u32;
    let cy = (crop.y.clamp(0.0, 0.99) * h).round() as u32;
    let cw = (crop.width.clamp(0.01, 1.0) * w).round() as u32;
    let ch = (crop.height.clamp(0.01, 1.0) * h).round() as u32;

    let safe_x = cx.min(img.width().saturating_sub(1));
    let safe_y = cy.min(img.height().saturating_sub(1));
    let safe_w = cw.max(1).min(img.width() - safe_x);
    let safe_h = ch.max(1).min(img.height() - safe_y);

    if safe_x == 0 && safe_y == 0 && safe_w == img.width() && safe_h == img.height() {
        return img;
    }
    img.crop_imm(safe_x, safe_y, safe_w, safe_h)
}

pub fn apply_transform(mut img: DynamicImage, transform: &TransformConfig) -> DynamicImage {
    img = match transform.rotate_deg % 360 {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };
    if transform.flip_h {
        img = img.fliph();
    }
    if transform.flip_v {
        img = img.flipv();
    }
    img
}

pub fn compute_target_dimensions(src_w: u32, src_h: u32, cfg: &ResizeConfig) -> (u32, u32) {
    if !cfg.enabled || (cfg.width.is_none() && cfg.height.is_none()) {
        return (src_w, src_h);
    }

    let (mut dst_w, mut dst_h) = match (cfg.width, cfg.height) {
        (Some(w), Some(h)) if cfg.keep_aspect => {
            let scale = (w as f64 / src_w as f64).min(h as f64 / src_h as f64);
            (
                (src_w as f64 * scale).round() as u32,
                (src_h as f64 * scale).round() as u32,
            )
        }
        (Some(w), Some(h)) => (w, h),
        (Some(w), None) => {
            if cfg.keep_aspect {
                let scale = w as f64 / src_w as f64;
                (w, (src_h as f64 * scale).round() as u32)
            } else {
                (w, src_h)
            }
        }
        (None, Some(h)) => {
            if cfg.keep_aspect {
                let scale = h as f64 / src_h as f64;
                ((src_w as f64 * scale).round() as u32, h)
            } else {
                (src_w, h)
            }
        }
        (None, None) => (src_w, src_h),
    };

    if cfg.no_upscale && (dst_w > src_w || dst_h > src_h) {
        if cfg.keep_aspect {
            let scale = (src_w as f64 / dst_w as f64)
                .min(src_h as f64 / dst_h as f64)
                .min(1.0);
            dst_w = (dst_w as f64 * scale).round() as u32;
            dst_h = (dst_h as f64 * scale).round() as u32;
        } else {
            dst_w = dst_w.min(src_w);
            dst_h = dst_h.min(src_h);
        }
    }

    (dst_w.max(1), dst_h.max(1))
}

fn to_resize_alg(filter: ResizeFilter) -> ResizeAlg {
    match filter {
        ResizeFilter::Lanczos3 => ResizeAlg::Convolution(FilterType::Lanczos3),
        ResizeFilter::CatmullRom => ResizeAlg::Convolution(FilterType::CatmullRom),
        ResizeFilter::Bilinear => ResizeAlg::Convolution(FilterType::Bilinear),
        ResizeFilter::Nearest => ResizeAlg::Nearest,
    }
}

pub fn resize_simd(
    img: DynamicImage,
    dst_w: u32,
    dst_h: u32,
    filter: ResizeFilter,
) -> Result<DynamicImage, ImageEngineError> {
    let src_w = img.width();
    let src_h = img.height();
    if src_w == dst_w && src_h == dst_h {
        return Ok(img);
    }

    let rgba = img.to_rgba8();
    let src_image = FirImage::from_vec_u8(src_w, src_h, rgba.into_raw(), PixelType::U8x4)
        .map_err(|e| ImageEngineError::Resize(e.to_string()))?;
    let mut dst_image = FirImage::new(dst_w, dst_h, PixelType::U8x4);

    let mut resizer = Resizer::new();
    let opts = ResizeOptions::new().resize_alg(to_resize_alg(filter));
    resizer
        .resize(&src_image, &mut dst_image, &opts)
        .map_err(|e| ImageEngineError::Resize(e.to_string()))?;

    let buf = image::RgbaImage::from_raw(dst_w, dst_h, dst_image.into_vec())
        .ok_or_else(|| ImageEngineError::Resize("Failed to construct output RGBA buffer".into()))?;
    Ok(DynamicImage::ImageRgba8(buf))
}

pub fn encode_image_bytes(
    img: &DynamicImage,
    format: ImageFormat,
    quality: u8,
    png_lossy: bool,
    ffmpeg_path: Option<&Path>,
) -> Result<Vec<u8>, ImageEngineError> {
    let q = quality.clamp(1, 100);
    match format {
        ImageFormat::Jpeg | ImageFormat::Original => {
            let rgb = img.to_rgb8();
            let mut out = Vec::with_capacity((img.width() * img.height()) as usize);
            let mut encoder = jpeg_encoder::Encoder::new(&mut out, q);
            encoder.set_progressive(true);
            encoder.set_sampling_factor(if q >= 92 {
                jpeg_encoder::SamplingFactor::F_1_1
            } else {
                jpeg_encoder::SamplingFactor::F_2_2
            });
            encoder
                .encode(
                    rgb.as_raw(),
                    img.width() as u16,
                    img.height() as u16,
                    jpeg_encoder::ColorType::Rgb,
                )
                .map_err(|e| ImageEngineError::Jpeg(e.to_string()))?;
            Ok(out)
        }
        ImageFormat::Png => {
            let raw_png = if png_lossy {
                encode_quantized_png(img, q)?
            } else {
                let mut buf = Vec::new();
                img.write_to(&mut Cursor::new(&mut buf), ImgFmt::Png)?;
                buf
            };
            let level = if q >= 90 { 3 } else { 2 };
            let oxipng_opts = oxipng::Options::from_preset(level);
            oxipng::optimize_from_memory(&raw_png, &oxipng_opts)
                .map_err(|e| ImageEngineError::Oxipng(e.to_string()))
        }
        ImageFormat::Webp => {
            if let Some(ff) = ffmpeg_path {
                if q < 100 {
                    if let Ok(bytes) = ffmpeg_encode_still_image(ff, img, "webp", q) {
                        return Ok(bytes);
                    }
                }
            }
            // Pure-Rust lossless WebP fallback
            let rgba = img.to_rgba8();
            let mut out = Vec::new();
            let encoder = image_webp::WebPEncoder::new(&mut out);
            encoder
                .encode(
                    rgba.as_raw(),
                    img.width(),
                    img.height(),
                    image_webp::ColorType::Rgba8,
                )
                .map_err(|e| ImageEngineError::Image(image::ImageError::IoError(
                    std::io::Error::new(std::io::ErrorKind::Other, e.to_string()),
                )))?;
            Ok(out)
        }
        ImageFormat::Avif => {
            let ff = ffmpeg_path.ok_or_else(|| {
                ImageEngineError::NeedsFfmpeg(
                    "AVIF encoding requires FFmpeg. Click 'Install FFmpeg' in the top banner."
                        .into(),
                )
            })?;
            ffmpeg_encode_still_image(ff, img, "avif", q)
        }
        ImageFormat::Bmp => {
            let mut buf = Vec::new();
            img.write_to(&mut Cursor::new(&mut buf), ImgFmt::Bmp)?;
            Ok(buf)
        }
        ImageFormat::Tiff => {
            let mut buf = Vec::new();
            img.write_to(&mut Cursor::new(&mut buf), ImgFmt::Tiff)?;
            Ok(buf)
        }
        ImageFormat::Ico => {
            let ico_img = if img.width() > 256 || img.height() > 256 {
                let scale = (256.0 / img.width() as f64).min(256.0 / img.height() as f64);
                let nw = ((img.width() as f64 * scale).round() as u32).max(1);
                let nh = ((img.height() as f64 * scale).round() as u32).max(1);
                resize_simd(img.clone(), nw, nh, ResizeFilter::Lanczos3)?
            } else {
                img.clone()
            };
            let mut buf = Vec::new();
            ico_img.write_to(&mut Cursor::new(&mut buf), ImgFmt::Ico)?;
            Ok(buf)
        }
    }
}

fn encode_quantized_png(img: &DynamicImage, quality: u8) -> Result<Vec<u8>, ImageEngineError> {
    let rgba = img.to_rgba8();
    let w = rgba.width() as usize;
    let h = rgba.height() as usize;
    let pixels: Vec<ExoColor> = rgba
        .pixels()
        .map(|p| ExoColor::new(p[0], p[1], p[2], p[3]))
        .collect();

    let num_colors: usize = match quality {
        0..=35 => 64,
        36..=60 => 128,
        61..=80 => 192,
        _ => 256,
    };

    let (palette, indexed) = convert_to_indexed(
        &pixels,
        w,
        num_colors,
        &optimizer::KMeans,
        &ditherer::FloydSteinberg::new(),
    );

    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, w as u32, h as u32);
        encoder.set_color(png::ColorType::Indexed);
        encoder.set_depth(png::BitDepth::Eight);

        let mut rgb_pal = Vec::with_capacity(palette.len() * 3);
        let mut trns = Vec::with_capacity(palette.len());
        let mut has_alpha = false;
        for c in &palette {
            rgb_pal.push(c.r);
            rgb_pal.push(c.g);
            rgb_pal.push(c.b);
            trns.push(c.a);
            if c.a < 255 {
                has_alpha = true;
            }
        }
        encoder.set_palette(rgb_pal);
        if has_alpha {
            encoder.set_trns(trns);
        }
        let mut writer = encoder
            .write_header()
            .map_err(|e| ImageEngineError::Oxipng(e.to_string()))?;
        writer
            .write_image_data(&indexed)
            .map_err(|e| ImageEngineError::Oxipng(e.to_string()))?;
    }
    Ok(out)
}

fn ffmpeg_encode_still_image(
    ffmpeg_path: &Path,
    img: &DynamicImage,
    ext: &str,
    quality: u8,
) -> Result<Vec<u8>, ImageEngineError> {
    let temp_dir = std::env::temp_dir();
    let uid = uuid::Uuid::new_v4();
    let tmp_in = temp_dir.join(format!("presso_in_{uid}.png"));
    let tmp_out = temp_dir.join(format!("presso_out_{uid}.{ext}"));

    img.save_with_format(&tmp_in, ImgFmt::Png)?;

    let mut cmd = ffmpeg_engine::new_ffmpeg_command(ffmpeg_path);
    cmd.arg("-y").arg("-i").arg(&tmp_in);

    if ext == "webp" {
        cmd.args(["-c:v", "libwebp", "-quality", &quality.to_string(), "-compression_level", "4"]);
    } else if ext == "avif" {
        let crf = ((100 - quality) as f64 * 0.63).round().clamp(0.0, 63.0) as u32;
        cmd.args([
            "-c:v",
            "libsvtav1",
            "-crf",
            &crf.to_string(),
            "-preset",
            "6",
            "-still-picture",
            "1",
        ]);
    }
    cmd.arg(&tmp_out);

    let output = cmd
        .output()
        .map_err(|e| ImageEngineError::Ffmpeg(e.to_string()))?;
    let _ = std::fs::remove_file(&tmp_in);

    if !output.status.success() {
        let _ = std::fs::remove_file(&tmp_out);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(ImageEngineError::Ffmpeg(
            stderr.lines().last().unwrap_or("FFmpeg image encode failed").to_string(),
        ));
    }

    let bytes = std::fs::read(&tmp_out)?;
    let _ = std::fs::remove_file(&tmp_out);
    Ok(bytes)
}

pub fn encode_image_to_target_size(
    img: &DynamicImage,
    target_fmt: ImageFormat,
    target_bytes: usize,
    base_quality: u8,
    png_lossy: bool,
    auto_downscale: bool,
    filter: ResizeFilter,
    ffmpeg_path: Option<&Path>,
) -> Result<(Vec<u8>, u32, u32), ImageEngineError> {
    let mut best_bytes = encode_image_bytes(img, target_fmt, base_quality, png_lossy, ffmpeg_path)?;
    if best_bytes.len() <= target_bytes {
        return Ok((best_bytes, img.width(), img.height()));
    }

    let is_lossy = matches!(target_fmt, ImageFormat::Jpeg | ImageFormat::Webp | ImageFormat::Avif);

    // 1. For PNG, try lossy quantization before shrinking dimensions
    if target_fmt == ImageFormat::Png && !png_lossy {
        let q_bytes = encode_image_bytes(img, target_fmt, base_quality, true, ffmpeg_path)?;
        if q_bytes.len() < best_bytes.len() {
            best_bytes = q_bytes;
        }
        if best_bytes.len() <= target_bytes {
            return Ok((best_bytes, img.width(), img.height()));
        }
    }

    // 2. For lossy formats, binary search quality 15..=base_quality for highest quality <= target
    if is_lossy {
        let mut lo = 15u8;
        let mut hi = base_quality.max(16);
        let mut found: Option<Vec<u8>> = None;
        for _ in 0..6 {
            let mid = ((lo as u16 + hi as u16) / 2) as u8;
            let candidate = encode_image_bytes(img, target_fmt, mid, png_lossy, ffmpeg_path)?;
            if candidate.len() <= target_bytes {
                found = Some(candidate);
                lo = mid.saturating_add(1);
            } else {
                hi = mid.saturating_sub(1);
                if candidate.len() < best_bytes.len() {
                    best_bytes = candidate;
                }
            }
            if lo > hi {
                break;
            }
        }
        if let Some(hit) = found {
            return Ok((hit, img.width(), img.height()));
        }
    }

    // 3. Auto-downscale dimensions iteratively until encoded bytes <= target_bytes
    if auto_downscale {
        let mut current = img.clone();
        let effective_png_lossy = png_lossy || target_fmt == ImageFormat::Png;
        let q_for_scale = if is_lossy { 72u8.min(base_quality) } else { base_quality };

        for _ in 0..4 {
            let cur_w = current.width();
            let cur_h = current.height();
            if cur_w <= 256 && cur_h <= 256 {
                break;
            }
            let ratio = (target_bytes as f64 / best_bytes.len().max(1) as f64)
                .sqrt()
                .mul_add(0.93, 0.0)
                .clamp(0.45, 0.88);
            let next_w = ((cur_w as f64 * ratio).round() as u32).max(256.min(cur_w));
            let next_h = ((cur_h as f64 * ratio).round() as u32).max(256.min(cur_h));
            if next_w == cur_w && next_h == cur_h {
                break;
            }
            current = resize_simd(current, next_w, next_h, filter)?;
            let candidate =
                encode_image_bytes(&current, target_fmt, q_for_scale, effective_png_lossy, ffmpeg_path)?;
            best_bytes = candidate;
            if best_bytes.len() <= target_bytes {
                return Ok((best_bytes, next_w, next_h));
            }
        }
        return Ok((best_bytes, current.width(), current.height()));
    }

    Ok((best_bytes, img.width(), img.height()))
}

pub fn process_image_file(
    input_path: &Path,
    options: &JobOptions,
    ffmpeg_path: Option<&Path>,
) -> Result<(PathBuf, u64, u64), ImageEngineError> {
    let input_bytes = std::fs::metadata(input_path)?.len();
    let img = ImageReader::open(input_path)?
        .with_guessed_format()?
        .decode()?;

    let cropped = apply_crop(img, &options.crop);
    let transformed = apply_transform(cropped, &options.transform);
    let (dst_w, dst_h) = compute_target_dimensions(
        transformed.width(),
        transformed.height(),
        &options.resize,
    );
    let resized = resize_simd(transformed, dst_w, dst_h, options.resize.filter)?;

    let target_fmt = resolve_target_format(input_path, options.image_format);
    let encoded = if let Some(target_mb) = options.target_size_mb {
        let target_bytes = (target_mb.max(0.05) * 1024.0 * 1024.0).round() as usize;
        let (bytes, _, _) = encode_image_to_target_size(
            &resized,
            target_fmt,
            target_bytes,
            options.quality,
            options.png_lossy,
            options.auto_downscale,
            options.resize.filter,
            ffmpeg_path,
        )?;
        bytes
    } else {
        encode_image_bytes(
            &resized,
            target_fmt,
            options.quality,
            options.png_lossy,
            ffmpeg_path,
        )?
    };

    let output_path = resolve_output_path(
        input_path,
        target_fmt,
        options.output_policy,
        options.output_dir.as_deref(),
        &options.suffix,
    );
    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let output_bytes = encoded.len() as u64;
    std::fs::write(&output_path, &encoded)?;
    Ok((output_path, input_bytes, output_bytes))
}

pub fn generate_image_preview(
    input_path: &Path,
    options: &JobOptions,
    ffmpeg_path: Option<&Path>,
) -> Result<PreviewResult, ImageEngineError> {
    let start = Instant::now();
    let before_bytes = std::fs::metadata(input_path)?.len();
    let img = ImageReader::open(input_path)?
        .with_guessed_format()?
        .decode()?;

    let cropped = apply_crop(img, &options.crop);
    let transformed = apply_transform(cropped, &options.transform);
    let (dst_w, dst_h) = compute_target_dimensions(
        transformed.width(),
        transformed.height(),
        &options.resize,
    );
    let resized = resize_simd(transformed, dst_w, dst_h, options.resize.filter)?;
    let target_fmt = resolve_target_format(input_path, options.image_format);
    let (encoded, final_w, final_h) = if let Some(target_mb) = options.target_size_mb {
        let target_bytes = (target_mb.max(0.05) * 1024.0 * 1024.0).round() as usize;
        encode_image_to_target_size(
            &resized,
            target_fmt,
            target_bytes,
            options.quality,
            options.png_lossy,
            options.auto_downscale,
            options.resize.filter,
            ffmpeg_path,
        )?
    } else {
        let bytes = encode_image_bytes(
            &resized,
            target_fmt,
            options.quality,
            options.png_lossy,
            ffmpeg_path,
        )?;
        (bytes, dst_w, dst_h)
    };

    let after_bytes = encoded.len() as u64;
    let saved_percent = if before_bytes > 0 {
        ((before_bytes as i64 - after_bytes as i64) as f64 / before_bytes as f64) * 100.0
    } else {
        0.0
    };

    // For preview display in browser, convert BMP/TIFF/ICO previews to PNG data URL if needed
    let (display_mime, display_bytes) = match target_fmt {
        ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::Webp | ImageFormat::Avif => {
            (format_mime(target_fmt), encoded)
        }
        _ => {
            let mut png_buf = Vec::new();
            resized.write_to(&mut Cursor::new(&mut png_buf), ImgFmt::Png)?;
            ("image/png", png_buf)
        }
    };

    let data_url = format!("data:{};base64,{}", display_mime, BASE64.encode(&display_bytes));

    Ok(PreviewResult {
        before_bytes,
        after_bytes,
        saved_percent,
        after_width: final_w,
        after_height: final_h,
        after_format: format_extension(target_fmt).to_ascii_uppercase(),
        after_data_url: data_url,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, Rgb, Rgba};

    fn make_test_rgb(w: u32, h: u32) -> DynamicImage {
        let img = ImageBuffer::from_fn(w, h, |x, y| {
            Rgb([(x % 256) as u8, (y % 256) as u8, ((x + y) % 256) as u8])
        });
        DynamicImage::ImageRgb8(img)
    }

    fn make_test_rgba(w: u32, h: u32) -> DynamicImage {
        let img = ImageBuffer::from_fn(w, h, |x, y| {
            Rgba([
                ((x * 3) % 256) as u8,
                ((y * 5) % 256) as u8,
                ((x ^ y) % 256) as u8,
                255,
            ])
        });
        DynamicImage::ImageRgba8(img)
    }

    #[test]
    fn test_compute_target_dimensions_keep_aspect_no_upscale() {
        let cfg = ResizeConfig {
            enabled: true,
            width: Some(1000),
            height: Some(1000),
            keep_aspect: true,
            no_upscale: true,
            filter: ResizeFilter::Lanczos3,
        };
        assert_eq!(compute_target_dimensions(2000, 1000, &cfg), (1000, 500));
        assert_eq!(compute_target_dimensions(500, 400, &cfg), (500, 400));
    }

    #[test]
    fn test_resize_crop_rotate_simd() {
        let img = make_test_rgb(640, 480);
        let cropped = apply_crop(
            img,
            &CropRect {
                enabled: true,
                x: 0.25,
                y: 0.25,
                width: 0.5,
                height: 0.5,
            },
        );
        assert_eq!(cropped.width(), 320);
        assert_eq!(cropped.height(), 240);

        let rotated = apply_transform(
            cropped,
            &TransformConfig {
                rotate_deg: 90,
                flip_h: false,
                flip_v: false,
            },
        );
        assert_eq!(rotated.width(), 240);
        assert_eq!(rotated.height(), 320);

        let resized = resize_simd(rotated, 120, 160, ResizeFilter::Lanczos3).unwrap();
        assert_eq!(resized.width(), 120);
        assert_eq!(resized.height(), 160);
    }

    #[test]
    fn test_encode_jpeg_png_webp_ico() {
        let rgb = make_test_rgb(320, 240);
        let jpg_q85 = encode_image_bytes(&rgb, ImageFormat::Jpeg, 85, false, None).unwrap();
        let jpg_q30 = encode_image_bytes(&rgb, ImageFormat::Jpeg, 30, false, None).unwrap();
        assert!(jpg_q30.len() < jpg_q85.len());

        let rgba = make_test_rgba(256, 256);
        let png_lossless = encode_image_bytes(&rgba, ImageFormat::Png, 80, false, None).unwrap();
        let png_lossy = encode_image_bytes(&rgba, ImageFormat::Png, 60, true, None).unwrap();
        assert!(!png_lossless.is_empty());
        assert!(!png_lossy.is_empty());

        let webp = encode_image_bytes(&rgba, ImageFormat::Webp, 85, false, None).unwrap();
        assert!(webp.starts_with(b"RIFF"));

        let ico = encode_image_bytes(&rgba, ImageFormat::Ico, 85, false, None).unwrap();
        assert!(!ico.is_empty());
    }

    #[test]
    fn test_image_target_size_solver_hits_target() {
        let rgb = make_test_rgb(800, 600);
        let baseline = encode_image_bytes(&rgb, ImageFormat::Jpeg, 95, false, None).unwrap();
        let target = (baseline.len() / 3).max(4096);
        let (encoded, w, h) = encode_image_to_target_size(
            &rgb,
            ImageFormat::Jpeg,
            target,
            95,
            false,
            true,
            ResizeFilter::Lanczos3,
            None,
        )
        .unwrap();
        assert!(
            encoded.len() <= target,
            "expected encoded size {} <= target {} (final {}x{})",
            encoded.len(),
            target,
            w,
            h
        );
    }
}
