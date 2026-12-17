use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

fn get_data_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("diary_data.json"))
}

fn load_diary_from_path(path: &Path) -> Result<String, String> {
    if path.exists() {
        let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
        if !raw.trim().is_empty() {
            return Ok(raw);
        }
    }
    let bak = path.with_extension("json.bak");
    if bak.exists() {
        let raw = fs::read_to_string(bak).map_err(|e| e.to_string())?;
        if !raw.trim().is_empty() {
            return Ok(raw);
        }
    }
    Ok(String::new())
}

const MAX_DIARY_PAYLOAD_BYTES: usize = 20 * 1024 * 1024;

fn save_diary_to_path(path: &Path, data: &str) -> Result<(), String> {
    if data.trim().is_empty() {
        return Err("Refusing to write empty diary payload".to_string());
    }
    if data.len() > MAX_DIARY_PAYLOAD_BYTES {
        return Err("Diary payload exceeds maximum allowed size".to_string());
    }
    serde_json::from_str::<serde_json::Value>(data)
        .map_err(|e| format!("Invalid diary JSON payload: {}", e))?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let tmp_path = path.with_extension("json.tmp");
    let bak_path = path.with_extension("json.bak");

    fs::write(&tmp_path, data.as_bytes()).map_err(|e| e.to_string())?;

    if path.exists() {
        let _ = fs::copy(path, &bak_path);
    }

    if let Err(rename_err) = fs::rename(&tmp_path, path) {
        // On Windows, fs::rename may fail if destination exists; remove & retry
        if path.exists() {
            if let Err(rm_err) = fs::remove_file(path) {
                let _ = fs::remove_file(&tmp_path);
                return Err(format!("{} (after {})", rm_err, rename_err));
            }
            if let Err(retry_err) = fs::rename(&tmp_path, path) {
                let _ = fs::remove_file(&tmp_path);
                return Err(retry_err.to_string());
            }
        } else {
            let _ = fs::remove_file(&tmp_path);
            return Err(rename_err.to_string());
        }
    }
    Ok(())
}

#[tauri::command]
fn load_diary(app: tauri::AppHandle) -> Result<String, String> {
    let path = get_data_path(&app)?;
    load_diary_from_path(&path)
}

#[tauri::command]
fn save_diary(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let path = get_data_path(&app)?;
    save_diary_to_path(&path, &data)
}

#[cfg(debug_assertions)]
mod dev_reload {
    use std::collections::HashMap;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::time::{Duration, SystemTime};
    use tauri::Manager;

    fn snapshot_dir(dir: &Path, map: &mut HashMap<PathBuf, (Option<SystemTime>, u64)>) {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    snapshot_dir(&path, map);
                } else if path.is_file() {
                    if let Ok(meta) = entry.metadata() {
                        map.insert(path, (meta.modified().ok(), meta.len()));
                    }
                }
            }
        }
    }

    pub fn start(app: &tauri::AppHandle) {
        let src_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src");
        let handle = app.clone();

        std::thread::spawn(move || {
            let mut prev = HashMap::new();
            snapshot_dir(&src_dir, &mut prev);

            loop {
                std::thread::sleep(Duration::from_millis(300));
                let mut curr = HashMap::new();
                snapshot_dir(&src_dir, &mut curr);
                if curr == prev {
                    continue;
                }

                let mut changed_paths = Vec::new();
                for (path, meta) in &curr {
                    if prev.get(path) != Some(meta) {
                        changed_paths.push(path.clone());
                    }
                }
                for path in prev.keys() {
                    if !curr.contains_key(path) {
                        changed_paths.push(path.clone());
                    }
                }
                prev = curr;

                if changed_paths.is_empty() {
                    continue;
                }

                let only_css = changed_paths.iter().all(|p| {
                    p.extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("css"))
                        .unwrap_or(false)
                });

                if let Some(window) = handle.get_webview_window("main") {
                    if only_css {
                        let _ = window.eval(
                            r#"
                            document.querySelectorAll('link[rel="stylesheet"]').forEach((oldLink) => {
                                const url = new URL(oldLink.href);
                                url.searchParams.set('t', Date.now());
                                const newLink = oldLink.cloneNode();
                                newLink.href = url.toString();
                                newLink.onload = () => oldLink.remove();
                                oldLink.after(newLink);
                            });
                            "#,
                        );
                    } else {
                        let _ = window.eval("window.location.reload();");
                    }
                }
            }
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_app| {
            #[cfg(debug_assertions)]
            dev_reload::start(_app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![load_diary, save_diary])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска Tauri-приложения");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("skeuo_diary_test_{}_{}", label, nanos));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn atomic_save_and_backup_work() {
        let dir = unique_temp_dir("atomic");
        let file = dir.join("diary_data.json");

        save_diary_to_path(&file, r#"{"v":1}"#).unwrap();
        assert_eq!(load_diary_from_path(&file).unwrap(), r#"{"v":1}"#);

        save_diary_to_path(&file, r#"{"v":2}"#).unwrap();
        assert_eq!(load_diary_from_path(&file).unwrap(), r#"{"v":2}"#);
        let bak = file.with_extension("json.bak");
        assert_eq!(fs::read_to_string(&bak).unwrap(), r#"{"v":1}"#);

        // If main file is truncated to empty, fallback loads backup
        fs::write(&file, "").unwrap();
        assert_eq!(load_diary_from_path(&file).unwrap(), r#"{"v":1}"#);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_empty_and_invalid_json() {
        let dir = unique_temp_dir("invalid");
        let file = dir.join("diary_data.json");

        assert!(save_diary_to_path(&file, "").is_err());
        assert!(save_diary_to_path(&file, "{broken json").is_err());
        assert!(!file.exists());

        let _ = fs::remove_dir_all(&dir);
    }
}