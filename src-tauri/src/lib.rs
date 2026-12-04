mod mcp;

use std::sync::Mutex;

use mindmap_session::{ApiError, Session, dispatch, media, mime_for};
use serde::Serialize;
use serde_json::Value;
use tauri::Manager;

#[derive(Serialize)]
struct AppInfo {
    name: &'static str,
    core_version: &'static str,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "D'arulee MindFlow",
        core_version: mindmap_core::VERSION,
    }
}

/// Single entry point for all document operations; see `mindmap_session::dispatch`.
#[tauri::command]
fn rpc(
    state: tauri::State<'_, Mutex<Session>>,
    method: String,
    params: Value,
) -> Result<Value, ApiError> {
    let mut session = state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    // A bug in one operation must not take the app down with the user's
    // document: inside the system's event loop a panic cannot unwind and
    // aborts the process. Catch it here and report it as an error instead.
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        dispatch(&mut session, &method, params)
    }))
    .unwrap_or_else(|panic| {
        let detail = panic
            .downcast_ref::<String>()
            .map(String::as_str)
            .or_else(|| panic.downcast_ref::<&str>().copied())
            .unwrap_or("unknown")
            .to_string();
        log::error!("rpc {method}: internal error: {detail}");
        Err(ApiError {
            code: "internal_error".into(),
            message: format!("{method}: {detail}"),
        })
    });
    match &result {
        Ok(s) => log::debug!("rpc {method}: ok, revision {}", s["revision"]),
        Err(e) => log::warn!("rpc {method}: {} {}", e.code, e.message),
    }
    result
}

/// `--mcp-stdio`: act as the stdio bridge for MCP clients instead of opening a window.
pub fn run_mcp_bridge_if_asked() -> bool {
    if std::env::args().any(|a| a == "--mcp-stdio") {
        mindmap_mcp::stdio::run("com.darulee.mindmap");
        return true;
    }
    false
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Media of the open document: mmasset://localhost/<asset name>
        .register_uri_scheme_protocol("mmasset", |ctx, request| {
            let name = request.uri().path().trim_start_matches('/').to_owned();
            let range = request
                .headers()
                .get("range")
                .and_then(|v| v.to_str().ok())
                .map(str::to_owned);
            let state = ctx.app_handle().state::<Mutex<Session>>();
            let session = state.lock().unwrap_or_else(|p| p.into_inner());
            let builder = tauri::http::Response::builder()
                .header("Access-Control-Allow-Origin", "*")
                .header(
                    "Access-Control-Expose-Headers",
                    "Content-Range, Accept-Ranges",
                )
                .header("Accept-Ranges", "bytes");
            match session.asset(&name) {
                Some(bytes) => {
                    let served = media::serve(bytes, range.as_deref());
                    let mut b = builder
                        .status(served.status)
                        .header("Content-Type", mime_for(&name));
                    if let Some(cr) = served.content_range {
                        b = b.header("Content-Range", cr);
                    }
                    b.body(served.body).expect("valid response")
                }
                None => builder
                    .status(404)
                    .body(Vec::new())
                    .expect("valid response"),
            }
        })
        .manage(Mutex::new(Session::new_document("", "", "")))
        .manage(mcp::McpState::default())
        .setup(|app| {
            mcp::init(app.handle());
            if let Ok(dir) = app.path().app_data_dir() {
                mindmap_session::set_recovery_dir(dir.join("recovery"));
            }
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
        .invoke_handler(tauri::generate_handler![
            app_info,
            rpc,
            mcp::mcp_status,
            mcp::mcp_configure
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Last chance to keep unsaved work: a snapshot that is offered on the next start.
            if let tauri::RunEvent::Exit = event {
                let state = app.state::<Mutex<Session>>();
                let mut session = state.lock().unwrap_or_else(|p| p.into_inner());
                if let Err(e) = session.autosave() {
                    log::warn!("recovery snapshot on exit failed: {}", e.message);
                }
            }
        });
}
