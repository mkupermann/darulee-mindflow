//! Bridge for clients that start MCP servers as a program speaking JSON-RPC
//! over stdin/stdout (Claude Desktop, many others): every line is forwarded to
//! the running app's HTTP endpoint.

use std::io::{BufRead, Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::time::Duration;

use serde_json::{Value, json};

/// Connection settings the app writes (`mcp.json` in its config folder).
#[derive(Debug, Clone, PartialEq)]
pub struct Endpoint {
    pub port: u16,
    pub token: String,
}

/// The app's config folder (same place Tauri uses for the identifier).
pub fn config_dir(identifier: &str) -> Option<PathBuf> {
    let base = if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support"))
    } else if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else {
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
    };
    base.map(|b| b.join(identifier))
}

pub fn read_endpoint(identifier: &str) -> Option<Endpoint> {
    let text = std::fs::read_to_string(config_dir(identifier)?.join("mcp.json")).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    Some(Endpoint {
        port: v["port"].as_u64()? as u16,
        token: v["token"].as_str()?.to_string(),
    })
}

/// Sends one message; `None` for an accepted notification.
pub fn post(endpoint: &Endpoint, body: &str) -> Result<Option<String>, String> {
    let mut stream = TcpStream::connect(("127.0.0.1", endpoint.port)).map_err(|e| e.to_string())?;
    stream.set_read_timeout(Some(Duration::from_secs(120))).ok();
    let req = format!(
        "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nAuthorization: Bearer {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        endpoint.port,
        endpoint.token,
        body.len()
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| e.to_string())?;
    let mut raw = Vec::new();
    stream.read_to_end(&mut raw).map_err(|e| e.to_string())?;
    let split = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or("bad response")?;
    let head = String::from_utf8_lossy(&raw[..split]).to_string();
    let mut body = raw[split + 4..].to_vec();
    let status: u16 = head
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    if head
        .to_ascii_lowercase()
        .contains("transfer-encoding: chunked")
    {
        body = dechunk(&body);
    }
    let text = String::from_utf8_lossy(&body).to_string();
    match status {
        200 => Ok(Some(text)),
        202 => Ok(None),
        401 => Err(
            "the app rejected the token; copy the configuration again from D'arulee MindFlow"
                .into(),
        ),
        _ => Err(format!("HTTP {status}: {text}")),
    }
}

fn dechunk(mut b: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    while let Some(i) = b.windows(2).position(|w| w == b"\r\n") {
        let size = usize::from_str_radix(String::from_utf8_lossy(&b[..i]).trim(), 16).unwrap_or(0);
        if size == 0 {
            break;
        }
        let start = i + 2;
        out.extend_from_slice(&b[start..(start + size).min(b.len())]);
        b = &b[(start + size + 2).min(b.len())..];
    }
    out
}

/// Runs until stdin closes. Settings are read for every message, so the
/// bridge keeps working when the app is started later or the token changes.
pub fn run(identifier: &str) {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let id = serde_json::from_str::<Value>(&line)
            .ok()
            .and_then(|v| v.get("id").cloned());
        let reply = match read_endpoint(identifier) {
            None => Err("D'arulee MindFlow is not set up for assistants: open the app, then Settings → Assistants (MCP) → enable.".to_string()),
            Some(ep) => post(&ep, &line).map_err(|e| format!("D'arulee MindFlow is not reachable (is it running with assistants enabled?): {e}")),
        };
        let out = match reply {
            Ok(Some(text)) => text,
            Ok(None) => continue,
            Err(message) => match id {
                Some(id) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32000, "message": message } }).to_string(),
                None => continue,
            },
        };
        if writeln!(stdout, "{out}")
            .and_then(|_| stdout.flush())
            .is_err()
        {
            break;
        }
    }
}
