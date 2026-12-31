pub mod commands;
pub mod engine;
pub mod models;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Presso");
}
