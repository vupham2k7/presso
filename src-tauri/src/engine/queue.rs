use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use rayon::prelude::*;
use tauri::{AppHandle, Emitter};
use tokio::sync::Semaphore;

use crate::engine::{ffmpeg_engine, image_engine};
use crate::models::{
    saved_stats, JobOptions, JobProgressEvent, JobResult, JobStatus, MediaInfo, MediaKind,
};

pub async fn run_batch_jobs(
    app: AppHandle,
    items: Vec<MediaInfo>,
    options: JobOptions,
    cancel_flag: Arc<AtomicBool>,
) -> Vec<JobResult> {
    let ffmpeg_path = ffmpeg_engine::resolve_ffmpeg_path();
    let hw = ffmpeg_engine::detect_hw_encoders(ffmpeg_path.as_deref());

    let (images, av_items): (Vec<MediaInfo>, Vec<MediaInfo>) = items
        .into_iter()
        .partition(|item| item.kind == MediaKind::Image && !options.extract_audio);

    let mut all_results = Vec::new();

    // 1. Images run in parallel across all CPU cores using Rayon
    if !images.is_empty() {
        let app_clone = app.clone();
        let opts_clone = options.clone();
        let ff_clone = ffmpeg_path.clone();
        let cancel_clone = cancel_flag.clone();

        let img_results = tokio::task::spawn_blocking(move || {
            images
                .into_par_iter()
                .map(|item| {
                    if cancel_clone.load(Ordering::Relaxed) {
                        return JobResult {
                            id: item.id,
                            input_path: item.path,
                            output_path: String::new(),
                            input_bytes: item.size_bytes,
                            output_bytes: 0,
                            saved_bytes: 0,
                            saved_percent: 0.0,
                            elapsed_ms: 0,
                            status: JobStatus::Cancelled,
                            error: None,
                        };
                    }
                    let _ = app_clone.emit(
                        "job-progress",
                        JobProgressEvent {
                            id: item.id.clone(),
                            progress: 0.25,
                            stage: "processing".into(),
                            speed: None,
                        },
                    );
                    let start = Instant::now();
                    let res = image_engine::process_image_file(
                        Path::new(&item.path),
                        &opts_clone,
                        ff_clone.as_deref(),
                    );
                    let elapsed_ms = start.elapsed().as_millis() as u64;
                    let result = match res {
                        Ok((out_path, in_b, out_b)) => {
                            let (saved_b, saved_pct) = saved_stats(in_b, out_b);
                            JobResult {
                                id: item.id.clone(),
                                input_path: item.path,
                                output_path: out_path.to_string_lossy().to_string(),
                                input_bytes: in_b,
                                output_bytes: out_b,
                                saved_bytes: saved_b,
                                saved_percent: saved_pct,
                                elapsed_ms,
                                status: JobStatus::Done,
                                error: None,
                            }
                        }
                        Err(e) => JobResult {
                            id: item.id.clone(),
                            input_path: item.path,
                            output_path: String::new(),
                            input_bytes: item.size_bytes,
                            output_bytes: 0,
                            saved_bytes: 0,
                            saved_percent: 0.0,
                            elapsed_ms,
                            status: JobStatus::Error,
                            error: Some(e.to_string()),
                        },
                    };
                    let _ = app_clone.emit(
                        "job-progress",
                        JobProgressEvent {
                            id: item.id,
                            progress: 1.0,
                            stage: "done".into(),
                            speed: None,
                        },
                    );
                    let _ = app_clone.emit("job-result", &result);
                    result
                })
                .collect::<Vec<_>>()
        })
        .await
        .unwrap_or_default();

        all_results.extend(img_results);
    }

    // 2. Video/Audio jobs run with Semaphore(2) to keep GPU/RAM responsive
    if !av_items.is_empty() {
        let sem = Arc::new(Semaphore::new(2));
        let mut handles = Vec::with_capacity(av_items.len());

        for item in av_items {
            let permit = sem.clone().acquire_owned().await.unwrap();
            let app_c = app.clone();
            let opts_c = options.clone();
            let ff_c = ffmpeg_path.clone();
            let hw_c = hw.clone();
            let cancel_c = cancel_flag.clone();

            handles.push(tokio::task::spawn_blocking(move || {
                let _permit = permit;
                if cancel_c.load(Ordering::Relaxed) {
                    let res = JobResult {
                        id: item.id,
                        input_path: item.path,
                        output_path: String::new(),
                        input_bytes: item.size_bytes,
                        output_bytes: 0,
                        saved_bytes: 0,
                        saved_percent: 0.0,
                        elapsed_ms: 0,
                        status: JobStatus::Cancelled,
                        error: None,
                    };
                    let _ = app_c.emit("job-result", &res);
                    return res;
                }

                let Some(ff) = ff_c else {
                    let res = JobResult {
                        id: item.id,
                        input_path: item.path,
                        output_path: String::new(),
                        input_bytes: item.size_bytes,
                        output_bytes: 0,
                        saved_bytes: 0,
                        saved_percent: 0.0,
                        elapsed_ms: 0,
                        status: JobStatus::Error,
                        error: Some(
                            "FFmpeg is not installed. Click 'Install FFmpeg' in the banner above."
                                .into(),
                        ),
                    };
                    let _ = app_c.emit("job-result", &res);
                    return res;
                };

                let start = Instant::now();
                let item_id = item.id.clone();
                let app_prog = app_c.clone();
                let res = ffmpeg_engine::run_ffmpeg_job(
                    &ff,
                    &item,
                    &opts_c,
                    &hw_c,
                    cancel_c,
                    move |progress, speed| {
                        let _ = app_prog.emit(
                            "job-progress",
                            JobProgressEvent {
                                id: item_id.clone(),
                                progress,
                                stage: "encoding".into(),
                                speed,
                            },
                        );
                    },
                );
                let elapsed_ms = start.elapsed().as_millis() as u64;

                let result = match res {
                    Ok((out_path, in_b, out_b)) => {
                        let (saved_b, saved_pct) = saved_stats(in_b, out_b);
                        JobResult {
                            id: item.id,
                            input_path: item.path,
                            output_path: out_path.to_string_lossy().to_string(),
                            input_bytes: in_b,
                            output_bytes: out_b,
                            saved_bytes: saved_b,
                            saved_percent: saved_pct,
                            elapsed_ms,
                            status: JobStatus::Done,
                            error: None,
                        }
                    }
                    Err(ffmpeg_engine::FfmpegError::Cancelled) => JobResult {
                        id: item.id,
                        input_path: item.path,
                        output_path: String::new(),
                        input_bytes: item.size_bytes,
                        output_bytes: 0,
                        saved_bytes: 0,
                        saved_percent: 0.0,
                        elapsed_ms,
                        status: JobStatus::Cancelled,
                        error: None,
                    },
                    Err(e) => JobResult {
                        id: item.id,
                        input_path: item.path,
                        output_path: String::new(),
                        input_bytes: item.size_bytes,
                        output_bytes: 0,
                        saved_bytes: 0,
                        saved_percent: 0.0,
                        elapsed_ms,
                        status: JobStatus::Error,
                        error: Some(e.to_string()),
                    },
                };
                let _ = app_c.emit("job-result", &result);
                result
            }));
        }

        for h in handles {
            if let Ok(r) = h.await {
                all_results.push(r);
            }
        }
    }

    let _ = app.emit("batch-complete", &all_results);
    all_results
}
