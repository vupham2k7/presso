pub mod commands;
pub mod engine;
pub mod models;
pub mod shell_menu;

use commands::AppState;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            if let Some(intent) = shell_menu::parse_launch_args(args) {
                let _ = app.emit("launch-intent", intent);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(intent) = shell_menu::parse_launch_args(std::env::args()) {
                let state = app.state::<AppState>();
                if let Ok(mut pending) = state.pending_intent.lock() {
                    *pending = Some(intent);
                };
            }
            std::thread::spawn(|| {
                shell_menu::ensure_registered_on_first_run();
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::detect_capabilities,
            commands::ensure_ffmpeg,
            commands::probe_files,
            commands::paste_clipboard_image,
            commands::generate_preview,
            commands::start_batch,
            commands::cancel_batch,
            commands::reveal_in_explorer,
            commands::open_with_default_app,
            commands::open_parent_folder,
            commands::take_launch_intent,
            commands::get_context_menu_status,
            commands::set_context_menu_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Presso");
}
