//! MCP server inside the app: off by default, only on 127.0.0.1, with a
//! bearer token. Changes made by assistants are announced to the UI with the
//! `doc-changed` event.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use mindmap_session::Session;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

pub const DEFAULT_PORT: u16 = 47_431;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub enabled: bool,
    pub read_only: bool,
    pub port: u16,
    pub token: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            enabled: false,
            read_only: false,
            port: DEFAULT_PORT,
            token: new_token(),
        }
    }
}

fn new_token() -> String {
    let a = mindmap_core::uuid::Uuid::new_v4().simple().to_string();
    let b = mindmap_core::uuid::Uuid::new_v4().simple().to_string();
    format!("{a}{b}")
}

#[derive(Default)]
pub struct McpState {
    settings: Mutex<Settings>,
    server: Mutex<Option<Arc<tiny_http::Server>>>,
    read_only: Arc<AtomicBool>,
    status: Arc<Mutex<Activity>>,
}

#[derive(Default)]
struct Activity {
    client: Option<String>,
    last: Option<Instant>,
    error: Option<String>,
}

/// What the settings dialog shows.
#[derive(Serialize)]
pub struct Status {
    enabled: bool,
    read_only: bool,
    running: bool,
    port: u16,
    url: String,
    token: String,
    /// The app binary, for the stdio bridge (`--mcp-stdio`).
    command: String,
    client: Option<String>,
    /// Seconds since the last request, if any.
    idle_seconds: Option<u64>,
    error: Option<String>,
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("mcp.json"))
}

fn save(app: &AppHandle, s: &Settings) {
    if let Some(p) = settings_path(app) {
        let _ = std::fs::create_dir_all(p.parent().expect("has parent"));
        if let Err(e) = std::fs::write(&p, serde_json::to_vec_pretty(s).expect("serializes")) {
            log::warn!("mcp settings not saved: {e}");
        }
    }
}

/// Loads the settings and starts the server if it was enabled.
pub fn init(app: &AppHandle) {
    let state = app.state::<McpState>();
    let loaded = settings_path(app)
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice::<Settings>(&b).ok())
        .unwrap_or_default();
    *state.settings.lock().expect("lock") = loaded.clone();
    // The file also tells the stdio bridge where to connect.
    save(app, &loaded);
    if loaded.enabled {
        start(app);
    }
}

fn stop(app: &AppHandle) {
    let state = app.state::<McpState>();
    if let Some(server) = state.server.lock().expect("lock").take() {
        server.unblock();
    }
}

fn start(app: &AppHandle) {
    stop(app);
    let state = app.state::<McpState>();
    let s = state.settings.lock().expect("lock").clone();
    state.read_only.store(s.read_only, Ordering::Relaxed);
    let server = match tiny_http::Server::http(("127.0.0.1", s.port)) {
        Ok(server) => Arc::new(server),
        Err(e) => {
            state.status.lock().expect("lock").error = Some(format!(
                "Port {} ist belegt oder nicht verfügbar: {e}",
                s.port
            ));
            return;
        }
    };
    state.status.lock().expect("lock").error = None;
    *state.server.lock().expect("lock") = Some(server.clone());
    let app = app.clone();
    let read_only = state.read_only.clone();
    let status = state.status.clone();
    let token = s.token.clone();
    std::thread::spawn(move || {
        for mut request in server.incoming_requests() {
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let headers: Vec<(String, String)> = request
                .headers()
                .iter()
                .map(|h| {
                    (
                        h.field.as_str().as_str().to_ascii_lowercase(),
                        h.value.as_str().to_owned(),
                    )
                })
                .collect();
            let header = |name: &str| {
                headers
                    .iter()
                    .find(|(k, _)| k == name)
                    .map(|(_, v)| v.clone())
            };
            let method = request.method().as_str().to_owned();
            let path_ok = request.url().split('?').next() == Some("/mcp");
            let reply = if path_ok {
                let server = mindmap_mcp::Server {
                    read_only: read_only.load(Ordering::Relaxed),
                };
                let session_state = app.state::<Mutex<Session>>();
                let mut session = session_state.lock().unwrap_or_else(|p| p.into_inner());
                mindmap_mcp::http::handle_http(
                    &server,
                    &mindmap_mcp::http::HttpRequest {
                        method: &method,
                        header: &header,
                        body: &body,
                    },
                    Some(&token),
                    &mut session,
                )
            } else {
                mindmap_mcp::http::HttpReply {
                    status: 404,
                    body: "not found".into(),
                    changed: false,
                    client: None,
                }
            };
            if reply.status < 400 {
                let mut a = status.lock().expect("lock");
                a.last = Some(Instant::now());
                if reply.client.is_some() {
                    a.client = reply.client.clone();
                }
            }
            if reply.changed {
                let _ = app.emit("doc-changed", ());
            }
            let mut response =
                tiny_http::Response::from_string(reply.body).with_status_code(reply.status);
            response.add_header(
                tiny_http::Header::from_bytes("Content-Type", "application/json").expect("header"),
            );
            let _ = request.respond(response);
        }
    });
}

fn status(app: &AppHandle) -> Status {
    let state = app.state::<McpState>();
    let s = state.settings.lock().expect("lock").clone();
    let a = state.status.lock().expect("lock");
    Status {
        enabled: s.enabled,
        read_only: s.read_only,
        running: state.server.lock().expect("lock").is_some(),
        port: s.port,
        url: format!("http://127.0.0.1:{}/mcp", s.port),
        token: s.token,
        command: std::env::current_exe()
            .map(|p| p.display().to_string())
            .unwrap_or_default(),
        client: a.client.clone(),
        idle_seconds: a.last.map(|t| t.elapsed().as_secs()),
        error: a.error.clone(),
    }
}

#[tauri::command]
pub fn mcp_status(app: AppHandle) -> Status {
    status(&app)
}

#[derive(Deserialize)]
pub struct Change {
    enabled: Option<bool>,
    read_only: Option<bool>,
    #[serde(default)]
    new_token: bool,
}

#[tauri::command]
pub fn mcp_configure(app: AppHandle, change: Change) -> Status {
    let state = app.state::<McpState>();
    let s = {
        let mut s = state.settings.lock().expect("lock");
        if let Some(e) = change.enabled {
            s.enabled = e;
        }
        if let Some(r) = change.read_only {
            s.read_only = r;
        }
        if change.new_token {
            s.token = new_token();
        }
        s.clone()
    };
    save(&app, &s);
    state.read_only.store(s.read_only, Ordering::Relaxed);
    if !s.enabled {
        stop(&app);
        *state.status.lock().expect("lock") = Activity::default();
    } else if change.enabled == Some(true)
        || change.new_token
        || state.server.lock().expect("lock").is_none()
    {
        start(&app);
    }
    status(&app)
}
