use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use image::{ImageBuffer, Rgba};
use tauri::{AppHandle, Emitter, State};

use crate::engine::{ffmpeg_engine, image_engine, queue};
use crate::models::{
    FfmpegDownloadProgress, HwCapabilities, JobOptions, JobResult, LaunchIntent, MediaInfo,
    PreviewResult,
};
use crate::shell_menu;

pub struct AppState {
    pub cancel_flag: Arc<AtomicBool>,
    pub pending_intent: Mutex<Option<LaunchIntent>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            pending_intent: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub async fn detect_capabilities() -> HwCapabilities {
    tokio::task::spawn_blocking(|| {
        let ff = ffmpeg_engine::resolve_ffmpeg_path();
        ffmpeg_engine::detect_hw_encoders(ff.as_deref())
    })
    .await
    .unwrap_or(HwCapabilities {
        ffmpeg_available: false,
        ffmpeg_path: None,
        nvenc: false,
        qsv: false,
        amf: false,
        recommended_encoder: "libx264".into(),
    })
}

#[tauri::command]
pub async fn ensure_ffmpeg(app: AppHandle) -> Result<HwCapabilities, String> {
    let _ = app.emit(
        "ffmpeg-download",
        FfmpegDownloadProgress {
            percent: 15.0,
            message: "Downloading static FFmpeg build...".into(),
            done: false,
            error: None,
        },
    );

    let res = tokio::task::spawn_blocking(ffmpeg_engine::download_ffmpeg_sidecar)
        .await
        .map_err(|e| e.to_string())?;

    match res {
        Ok(path) => {
            let caps = ffmpeg_engine::detect_hw_encoders(Some(&path));
            let _ = app.emit(
                "ffmpeg-download",
                FfmpegDownloadProgress {
                    percent: 100.0,
                    message: "FFmpeg installed and ready.".into(),
                    done: true,
                    error: None,
                },
            );
            Ok(caps)
        }
        Err(e) => {
            let msg = e.to_string();
            let _ = app.emit(
                "ffmpeg-download",
                FfmpegDownloadProgress {
                    percent: 0.0,
                    message: msg.clone(),
                    done: true,
                    error: Some(msg.clone()),
                },
            );
            Err(msg)
        }
    }
}

#[tauri::command]
pub async fn probe_files(paths: Vec<String>) -> Vec<MediaInfo> {
    tokio::task::spawn_blocking(move || {
        let ff = ffmpeg_engine::resolve_ffmpeg_path();
        let mut results = Vec::new();
        for p in paths {
            let path = Path::new(&p);
            if path.is_dir() {
                if let Ok(entries) = std::fs::read_dir(path) {
                    for entry in entries.flatten() {
                        let ep = entry.path();
                        if ep.is_file() {
                            if let Ok(info) = ffmpeg_engine::probe_media(&ep, ff.as_deref()) {
                                if info.kind != crate::models::MediaKind::Unknown {
                                    results.push(info);
                                }
                            }
                        }
                    }
                }
            } else if path.is_file() {
                if let Ok(info) = ffmpeg_engine::probe_media(path, ff.as_deref()) {
                    if info.kind != crate::models::MediaKind::Unknown {
                        results.push(info);
                    }
                }
            }
        }
        results
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub async fn paste_clipboard_image() -> Result<MediaInfo, String> {
    tokio::task::spawn_blocking(|| {
        let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        let img_data = clipboard
            .get_image()
            .map_err(|_| "No image found in clipboard.".to_string())?;
        let w = img_data.width as u32;
        let h = img_data.height as u32;
        let buf: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_raw(w, h, img_data.bytes.into_owned())
                .ok_or_else(|| "Failed to read clipboard image buffer.".to_string())?;

        let cache_dir = std::env::temp_dir().join("presso_clipboard");
        std::fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
        let fname = format!("clipboard_{}.png", &uuid::Uuid::new_v4().to_string()[..8]);
        let path = cache_dir.join(fname);
        buf.save(&path).map_err(|e| e.to_string())?;

        ffmpeg_engine::probe_media(&path, None).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn generate_preview(path: String, options: JobOptions) -> Result<PreviewResult, String> {
    tokio::task::spawn_blocking(move || {
        let ff = ffmpeg_engine::resolve_ffmpeg_path();
        image_engine::generate_image_preview(Path::new(&path), &options, ff.as_deref())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn start_batch(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<MediaInfo>,
    options: JobOptions,
) -> Result<Vec<JobResult>, String> {
    state.cancel_flag.store(false, Ordering::Relaxed);
    let results =
        queue::run_batch_jobs(app, items, options, state.cancel_flag.clone()).await;
    Ok(results)
}

#[tauri::command]
pub fn cancel_batch(state: State<'_, AppState>) {
    state.cancel_flag.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let normalized = path.replace('/', "\\");
        Command::new("explorer")
            .raw_arg(format!("/select,\"{}\"", normalized))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let p = Path::new(&path);
        let dir = p.parent().unwrap_or(p);
        Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn open_with_default_app(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(&path, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_parent_folder(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let p = Path::new(&path);
    let dir = p.parent().unwrap_or(p);
    app.opener()
        .open_path(dir.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn take_launch_intent(state: State<'_, AppState>) -> Option<LaunchIntent> {
    state.pending_intent.lock().ok().and_then(|mut g| g.take())
}

#[tauri::command]
pub fn get_context_menu_status() -> bool {
    shell_menu::is_context_menu_installed()
}

#[tauri::command]
pub fn set_context_menu_enabled(enabled: bool) -> Result<bool, String> {
    if enabled {
        shell_menu::set_user_disabled_flag(false);
        shell_menu::install_context_menu()?;
        Ok(true)
    } else {
        shell_menu::set_user_disabled_flag(true);
        shell_menu::uninstall_context_menu()?;
        Ok(false)
    }
}
