use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn get_data_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("diary_data.json"))
}

#[tauri::command]
fn load_diary(app: tauri::AppHandle) -> Result<String, String> {
    let path = get_data_path(&app)?;
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_diary(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let path = get_data_path(&app)?;
    fs::write(path, data).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_diary, save_diary])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска Tauri-приложения");
}