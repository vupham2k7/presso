use std::path::PathBuf;

use crate::models::LaunchIntent;

pub const IMAGE_EXTS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "avif", "bmp", "tif", "tiff", "ico",
];

pub const VIDEO_EXTS: &[&str] = &["mp4", "mkv", "mov", "webm", "avi", "m4v", "gif"];

pub const AUDIO_EXTS: &[&str] = &["mp3", "wav", "flac", "ogg", "opus", "aac", "m4a"];

pub struct MenuEntry {
    pub key: &'static str,
    pub label: &'static str,
    pub action: &'static str,
}

pub const IMAGE_MENU_ENTRIES: &[MenuEntry] = &[
    MenuEntry { key: "01_open", label: "Open in Presso", action: "open" },
    MenuEntry { key: "02_compress", label: "Quick Compress (Balanced)", action: "compress_balanced" },
    MenuEntry { key: "03_resize_crop", label: "Resize & Crop…", action: "resize_crop" },
    MenuEntry { key: "04_to_webp", label: "Convert to WebP", action: "convert_webp" },
    MenuEntry { key: "05_to_jpeg", label: "Convert to JPEG", action: "convert_jpeg" },
    MenuEntry { key: "06_to_png", label: "Convert to PNG", action: "convert_png" },
    MenuEntry { key: "07_to_avif", label: "Convert to AVIF", action: "convert_avif" },
    MenuEntry { key: "08_strip_meta", label: "Strip EXIF & GPS Metadata", action: "strip_metadata" },
];

pub const VIDEO_MENU_ENTRIES: &[MenuEntry] = &[
    MenuEntry { key: "01_open", label: "Open in Presso", action: "open" },
    MenuEntry { key: "02_discord", label: "Compress for Discord (8 MB)", action: "compress_discord" },
    MenuEntry { key: "03_email", label: "Compress for Email (25 MB)", action: "compress_email" },
    MenuEntry { key: "04_trim", label: "Trim & Audio…", action: "trim_audio" },
    MenuEntry { key: "05_to_mp4", label: "Convert to MP4 (H.264)", action: "convert_mp4" },
    MenuEntry { key: "06_to_gif", label: "Convert to GIF", action: "convert_gif" },
    MenuEntry { key: "07_extract_mp3", label: "Extract Audio (MP3)", action: "extract_mp3" },
    MenuEntry { key: "08_mute", label: "Mute Video", action: "mute_video" },
];

pub const AUDIO_MENU_ENTRIES: &[MenuEntry] = &[
    MenuEntry { key: "01_open", label: "Open in Presso", action: "open" },
    MenuEntry { key: "02_to_mp3", label: "Convert to MP3", action: "convert_mp3" },
    MenuEntry { key: "03_to_opus", label: "Convert to Opus", action: "convert_opus" },
    MenuEntry { key: "04_to_flac", label: "Convert to FLAC", action: "convert_flac" },
    MenuEntry { key: "05_to_wav", label: "Convert to WAV", action: "convert_wav" },
    MenuEntry { key: "06_loudnorm", label: "Normalize Loudness (EBU R128)", action: "normalize_audio" },
];

const IMAGE_SUBMENU_KEY: &str = "Presso.Menu.Image";
const VIDEO_SUBMENU_KEY: &str = "Presso.Menu.Video";
const AUDIO_SUBMENU_KEY: &str = "Presso.Menu.Audio";

fn disabled_flag_path() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("presso").join("context_menu_disabled"))
}

pub fn set_user_disabled_flag(disabled: bool) {
    if let Some(flag_path) = disabled_flag_path() {
        if disabled {
            if let Some(parent) = flag_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(&flag_path, b"1");
        } else {
            let _ = std::fs::remove_file(&flag_path);
        }
    }
}

pub fn is_user_disabled() -> bool {
    disabled_flag_path().map(|p| p.exists()).unwrap_or(false)
}

pub fn is_auto_run_action(action: &str) -> bool {
    !matches!(action, "open" | "resize_crop" | "trim_audio")
}

pub fn parse_launch_args<I: IntoIterator<Item = String>>(args: I) -> Option<LaunchIntent> {
    let mut action = "open".to_string();
    let mut paths: Vec<String> = Vec::new();
    let mut iter = args.into_iter().skip(1);

    while let Some(arg) = iter.next() {
        if arg == "--action" {
            if let Some(val) = iter.next() {
                let trimmed = val.trim();
                if !trimmed.is_empty() {
                    action = trimmed.to_string();
                }
            }
            continue;
        }
        if let Some(val) = arg.strip_prefix("--action=") {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                action = trimmed.to_string();
            }
            continue;
        }
        if arg.starts_with('-') {
            continue;
        }
        let cleaned = arg.trim().trim_matches('"');
        if !cleaned.is_empty() {
            paths.push(cleaned.to_string());
        }
    }

    if paths.is_empty() {
        return None;
    }

    let auto_run = is_auto_run_action(&action);
    Some(LaunchIntent {
        action,
        paths,
        auto_run,
    })
}

pub fn ensure_registered_on_first_run() {
    if is_user_disabled() {
        return;
    }
    let _ = install_context_menu();
}

#[cfg(target_os = "windows")]
fn register_submenu(
    classes: &winreg::RegKey,
    submenu_name: &str,
    entries: &[MenuEntry],
    exe_str: &str,
    icon_val: &str,
) -> Result<(), String> {
    let sub_root_path = format!(r"{submenu_name}\shell");
    let _ = classes.delete_subkey_all(submenu_name);
    let (sub_root, _) = classes
        .create_subkey(&sub_root_path)
        .map_err(|e| e.to_string())?;

    for entry in entries {
        let (item_key, _) = sub_root
            .create_subkey(entry.key)
            .map_err(|e| e.to_string())?;
        item_key
            .set_value("MUIVerb", &entry.label)
            .map_err(|e| e.to_string())?;
        item_key
            .set_value("Icon", &icon_val)
            .map_err(|e| e.to_string())?;
        let (cmd_key, _) = item_key
            .create_subkey("command")
            .map_err(|e| e.to_string())?;
        let cmd = format!(r#""{exe_str}" --action {} "%1""#, entry.action);
        cmd_key.set_value("", &cmd).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn register_extension_group(
    classes: &winreg::RegKey,
    exts: &[&str],
    submenu_name: &str,
    icon_val: &str,
) -> Result<(), String> {
    for ext in exts {
        let assoc_path = format!(r"SystemFileAssociations\.{ext}\shell\Presso");
        let (key, _) = classes
            .create_subkey(&assoc_path)
            .map_err(|e| e.to_string())?;
        key.set_value("MUIVerb", &"Presso")
            .map_err(|e| e.to_string())?;
        key.set_value("Icon", &icon_val)
            .map_err(|e| e.to_string())?;
        key.set_value("ExtendedSubCommandsKey", &submenu_name)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "windows")]
pub fn install_context_menu() -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_str = exe.to_string_lossy().to_string();
    let icon_val = format!("{exe_str},0");

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (classes, _) = hkcu
        .create_subkey(r"Software\Classes")
        .map_err(|e| e.to_string())?;

    register_submenu(&classes, IMAGE_SUBMENU_KEY, IMAGE_MENU_ENTRIES, &exe_str, &icon_val)?;
    register_submenu(&classes, VIDEO_SUBMENU_KEY, VIDEO_MENU_ENTRIES, &exe_str, &icon_val)?;
    register_submenu(&classes, AUDIO_SUBMENU_KEY, AUDIO_MENU_ENTRIES, &exe_str, &icon_val)?;

    register_extension_group(&classes, IMAGE_EXTS, IMAGE_SUBMENU_KEY, &icon_val)?;
    register_extension_group(&classes, VIDEO_EXTS, VIDEO_SUBMENU_KEY, &icon_val)?;
    register_extension_group(&classes, AUDIO_EXTS, AUDIO_SUBMENU_KEY, &icon_val)?;

    // Folder right-click
    let (dir_key, _) = classes
        .create_subkey(r"Directory\shell\Presso")
        .map_err(|e| e.to_string())?;
    dir_key
        .set_value("", &"Open Folder in Presso")
        .map_err(|e| e.to_string())?;
    dir_key
        .set_value("Icon", &icon_val)
        .map_err(|e| e.to_string())?;
    let (dir_cmd, _) = dir_key
        .create_subkey("command")
        .map_err(|e| e.to_string())?;
    dir_cmd
        .set_value("", &format!(r#""{exe_str}" --action open "%1""#))
        .map_err(|e| e.to_string())?;

    // Folder background right-click
    let (bg_key, _) = classes
        .create_subkey(r"Directory\Background\shell\Presso")
        .map_err(|e| e.to_string())?;
    bg_key
        .set_value("", &"Open Folder in Presso")
        .map_err(|e| e.to_string())?;
    bg_key
        .set_value("Icon", &icon_val)
        .map_err(|e| e.to_string())?;
    let (bg_cmd, _) = bg_key
        .create_subkey("command")
        .map_err(|e| e.to_string())?;
    bg_cmd
        .set_value("", &format!(r#""{exe_str}" --action open "%V""#))
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[cfg(target_os = "windows")]
pub fn uninstall_context_menu() -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(classes) = hkcu.open_subkey_with_flags(
        r"Software\Classes",
        winreg::enums::KEY_ALL_ACCESS,
    ) {
        for sub in [IMAGE_SUBMENU_KEY, VIDEO_SUBMENU_KEY, AUDIO_SUBMENU_KEY] {
            let _ = classes.delete_subkey_all(sub);
        }
        for ext in IMAGE_EXTS
            .iter()
            .chain(VIDEO_EXTS.iter())
            .chain(AUDIO_EXTS.iter())
        {
            let _ = classes.delete_subkey_all(format!(r"SystemFileAssociations\.{ext}\shell\Presso"));
        }
        let _ = classes.delete_subkey_all(r"Directory\shell\Presso");
        let _ = classes.delete_subkey_all(r"Directory\Background\shell\Presso");
    }
    Ok(())
}

#[cfg(target_os = "windows")]
pub fn is_context_menu_installed() -> bool {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    hkcu.open_subkey_with_flags(
        format!(r"Software\Classes\{IMAGE_SUBMENU_KEY}\shell"),
        KEY_READ,
    )
    .is_ok()
}

#[cfg(not(target_os = "windows"))]
pub fn install_context_menu() -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn uninstall_context_menu() -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn is_context_menu_installed() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_launch_args_empty() {
        let intent = parse_launch_args(vec!["presso.exe".to_string()]);
        assert!(intent.is_none());
    }

    #[test]
    fn test_parse_launch_args_bare_path() {
        let intent = parse_launch_args(vec![
            "presso.exe".to_string(),
            r"C:\Photos\cat.png".to_string(),
        ])
        .expect("should parse bare path");
        assert_eq!(intent.action, "open");
        assert_eq!(intent.paths, vec![r"C:\Photos\cat.png".to_string()]);
        assert!(!intent.auto_run);
    }

    #[test]
    fn test_parse_launch_args_quick_convert_autorun() {
        let intent = parse_launch_args(vec![
            "presso.exe".to_string(),
            "--action".to_string(),
            "convert_webp".to_string(),
            r"C:\Photos\hero image.png".to_string(),
        ])
        .expect("should parse convert action");
        assert_eq!(intent.action, "convert_webp");
        assert_eq!(intent.paths, vec![r"C:\Photos\hero image.png".to_string()]);
        assert!(intent.auto_run);
    }

    #[test]
    fn test_parse_launch_args_resize_crop_manual() {
        let intent = parse_launch_args(vec![
            "presso.exe".to_string(),
            "--action=resize_crop".to_string(),
            r"D:\Media\banner.jpg".to_string(),
        ])
        .expect("should parse resize_crop action");
        assert_eq!(intent.action, "resize_crop");
        assert!(!intent.auto_run);
    }

    #[test]
    fn test_menu_entries_cover_all_formats() {
        assert!(!IMAGE_MENU_ENTRIES.is_empty());
        assert!(!VIDEO_MENU_ENTRIES.is_empty());
        assert!(!AUDIO_MENU_ENTRIES.is_empty());
        assert!(IMAGE_MENU_ENTRIES.iter().any(|e| e.action == "convert_webp"));
        assert!(VIDEO_MENU_ENTRIES.iter().any(|e| e.action == "compress_discord"));
        assert!(AUDIO_MENU_ENTRIES.iter().any(|e| e.action == "normalize_audio"));
    }
}
