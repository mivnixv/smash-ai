#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod crew;

use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn save_svg(app: tauri::AppHandle, svg: String) -> Result<bool, String> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("SVG image", &["svg"])
        .set_file_name("smash-board.svg")
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file.into_path().map_err(|error| error.to_string())?;
    std::fs::write(path, svg).map_err(|error| error.to_string())?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(crew::Cache::default())
        .invoke_handler(tauri::generate_handler![crew::crew_sessions, save_svg])
        .run(tauri::generate_context!())
        .expect("could not start Smash AI");
}
