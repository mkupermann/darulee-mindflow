mod mcp;

use std::sync::Mutex;

use mindmap_session::{ApiError, Session, dispatch, media, mime_for};
use serde::Serialize;
use serde_json::Value;
use tauri::{Emitter, Manager};

/// Files the system asked the app to open (Finder double-click, "Open With",
/// a path on the command line) that the interface has not picked up yet.
#[derive(Default)]
struct OpenedFiles(Mutex<Vec<String>>);

/// File types the app registers for; anything else handed over is ignored.
fn is_openable(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("mindmap") || e.eq_ignore_ascii_case("mindproject"))
}

/// Paths waiting to be opened; the interface asks once it has started.
#[tauri::command]
fn take_opened_files(state: tauri::State<'_, OpenedFiles>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap_or_else(|p| p.into_inner()))
}

/// Queues paths and tells a running interface about them.
fn hand_over(app: &tauri::AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    app.state::<OpenedFiles>()
        .0
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .extend(paths);
    if let Err(e) = app.emit("open-files", ()) {
        log::warn!("open-files event failed: {e}");
    }
}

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
    assistants: tauri::State<'_, mindmap_assist::Jobs>,
    method: String,
    params: Value,
) -> Result<Value, ApiError> {
    // Questions to AI assistants run beside the document and do not wait for it.
    if method.starts_with("ai_") {
        return mindmap_assist::dispatch(&assistants, &method, params)
            .map_err(|e| ApiError::new("ai_failed", e));
    }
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
            // A file of the note folder: mmasset://localhost/vault/<path>
            let served = match name.strip_prefix("vault/") {
                Some(file) => media::percent_decode(file)
                    .and_then(|file| session.vault_file(&file))
                    .and_then(|path| media::serve_file(&path, range.as_deref()).ok()),
                None => session
                    .asset(&name)
                    .map(|bytes| media::serve(bytes, range.as_deref())),
            };
            match served {
                Some(served) => {
                    let mut b = builder
                        .status(served.status)
                        .header("Content-Type", mime_for(&name))
                        .header("X-Content-Type-Options", "nosniff");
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
        .manage(mindmap_assist::Jobs::new())
        .manage(OpenedFiles::default())
        .setup(|app| {
            mcp::init(app.handle());
            // Windows and Linux pass an associated file as an argument.
            let from_args = std::env::args_os()
                .skip(1)
                .map(std::path::PathBuf::from)
                .filter(|p| is_openable(p) && p.is_file())
                .filter_map(|p| p.to_str().map(str::to_owned))
                .collect();
            hand_over(app.handle(), from_args);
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
            take_opened_files,
            mcp::mcp_status,
            mcp::mcp_configure
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // macOS hands over files through an event, also on a cold start.
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = &event {
                let paths = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .filter(|p| is_openable(p))
                    .filter_map(|p| p.to_str().map(str::to_owned))
                    .collect();
                hand_over(app, paths);
            }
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
