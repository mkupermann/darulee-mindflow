//! Streamable HTTP transport (one POST per JSON-RPC message, JSON answers),
//! independent of the HTTP library that receives the request.

use mindmap_session::Session;
use serde_json::Value;

use crate::Server;

pub struct HttpRequest<'a> {
    pub method: &'a str,
    /// Header lookup, case-insensitive name.
    pub header: &'a dyn Fn(&str) -> Option<String>,
    pub body: &'a str,
}

#[derive(Debug)]
pub struct HttpReply {
    pub status: u16,
    pub body: String,
    pub changed: bool,
    pub client: Option<String>,
}

impl HttpReply {
    fn plain(status: u16, body: &str) -> Self {
        Self {
            status,
            body: body.into(),
            changed: false,
            client: None,
        }
    }
}

/// Browsers may only reach the server from the app itself or localhost
/// (protects against DNS rebinding); other clients send no Origin.
fn origin_allowed(origin: &str) -> bool {
    let o = origin.trim_end_matches('/');
    o == "null"
        || o.starts_with("tauri://")
        || [
            "http://localhost",
            "http://127.0.0.1",
            "https://tauri.localhost",
            "http://tauri.localhost",
        ]
        .iter()
        .any(|p| o == *p || o.starts_with(&format!("{p}:")))
}

/// Handles one request to the MCP endpoint. `token`: required bearer token, if any.
pub fn handle_http(
    server: &Server,
    req: &HttpRequest,
    token: Option<&str>,
    session: &mut Session,
) -> HttpReply {
    if let Some(origin) = (req.header)("origin")
        && !origin_allowed(&origin)
    {
        return HttpReply::plain(403, "origin not allowed");
    }
    if let Some(t) = token {
        let ok = (req.header)("authorization").is_some_and(|a| {
            a.strip_prefix("Bearer ")
                .is_some_and(|given| constant_eq(given.trim(), t))
        });
        if !ok {
            return HttpReply::plain(401, "missing or wrong token");
        }
    }
    match req.method {
        "POST" => {}
        // No server-initiated messages: no event stream, no sessions to end.
        "GET" | "DELETE" => return HttpReply::plain(405, "method not allowed"),
        _ => return HttpReply::plain(405, "method not allowed"),
    }
    let msg: Value = match serde_json::from_str(req.body) {
        Ok(v) => v,
        Err(e) => {
            let err = serde_json::json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": e.to_string() } });
            return HttpReply {
                status: 400,
                body: err.to_string(),
                changed: false,
                client: None,
            };
        }
    };
    let h = server.handle(session, msg);
    match h.response {
        Some(r) => HttpReply {
            status: 200,
            body: r.to_string(),
            changed: h.changed,
            client: h.client,
        },
        None => HttpReply {
            status: 202,
            body: String::new(),
            changed: h.changed,
            client: h.client,
        },
    }
}

fn constant_eq(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}
