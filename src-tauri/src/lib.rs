use std::sync::Mutex;

use mindmap_session::{ApiError, DocState, Session, dispatch};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
struct AppInfo {
    name: &'static str,
    core_version: &'static str,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "Mindmap",
        core_version: mindmap_core::VERSION,
    }
}

/// Single entry point for all document operations; see `mindmap_session::dispatch`.
#[tauri::command]
fn rpc(
    state: tauri::State<'_, Mutex<Session>>,
    method: String,
    params: Value,
) -> Result<DocState, ApiError> {
    let mut session = state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let result = dispatch(&mut session, &method, params);
    match &result {
        Ok(s) => log::debug!(
            "rpc {method}: ok, revision {}, {} nodes",
            s.revision,
            s.document
                .sheets
                .iter()
                .map(|s| s.nodes.len())
                .sum::<usize>()
        ),
        Err(e) => log::warn!("rpc {method}: {} {}", e.code, e.message),
    }
    result
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(Session::new_document("", "", "")))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .level_for("mindmap_app_lib", log::LevelFilter::Debug)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![app_info, rpc])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
