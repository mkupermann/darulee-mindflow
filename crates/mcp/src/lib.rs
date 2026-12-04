//! Model Context Protocol (MCP) server: lets AI assistants read and edit the
//! open document through the same commands as the UI, so every change is an
//! ordinary undo step.
//!
//! This crate only speaks JSON-RPC ([`Server::handle`]); the transports
//! (HTTP inside the app, stdio bridge, dev server) live elsewhere.

pub mod http;
mod more;
pub mod stdio;
mod tools;

use mindmap_session::Session;
use serde_json::{Value, json};

/// Protocol versions this server understands, newest first.
pub const PROTOCOL_VERSIONS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

pub const SERVER_NAME: &str = "darulee-mindmap";

#[derive(Debug, Clone, Default)]
pub struct Server {
    /// Only reading tools are offered and allowed.
    pub read_only: bool,
}

/// Result of handling one message.
#[derive(Debug, Default)]
pub struct Handled {
    /// The JSON-RPC response; `None` for notifications.
    pub response: Option<Value>,
    /// The document was changed (the UI should refresh).
    pub changed: bool,
    /// Name of the client, from `initialize`.
    pub client: Option<String>,
}

impl Server {
    /// Handles one JSON-RPC message (a request, notification or batch).
    pub fn handle(&self, session: &mut Session, msg: Value) -> Handled {
        if let Value::Array(items) = msg {
            let mut out = Handled::default();
            let mut responses = Vec::new();
            for item in items {
                let h = self.handle(session, item);
                out.changed |= h.changed;
                out.client = out.client.or(h.client);
                responses.extend(h.response);
            }
            out.response = (!responses.is_empty()).then_some(Value::Array(responses));
            return out;
        }
        let id = msg.get("id").cloned();
        let method = msg
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let params = msg.get("params").cloned().unwrap_or(Value::Null);
        let mut out = Handled::default();
        let result: Result<Value, (i64, String)> = match method {
            "initialize" => {
                out.client = params
                    .pointer("/clientInfo/name")
                    .and_then(Value::as_str)
                    .map(str::to_owned);
                let asked = params
                    .get("protocolVersion")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let version = PROTOCOL_VERSIONS
                    .iter()
                    .find(|v| **v == asked)
                    .copied()
                    .unwrap_or(PROTOCOL_VERSIONS[0]);
                Ok(json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": { "listChanged": false } },
                    "serverInfo": { "name": SERVER_NAME, "title": "D'arulee MindFlow", "version": env!("CARGO_PKG_VERSION") },
                    "instructions": tools::INSTRUCTIONS,
                }))
            }
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": tools::list(self.read_only) })),
            "tools/call" => {
                let name = params
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let args = params
                    .get("arguments")
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                match tools::find(name) {
                    None => Err((-32602, format!("unknown tool: {name}"))),
                    Some(tool) if self.read_only && !tool.read_only => Ok(tool_error(
                        "The document is read-only for assistants (setting in D'arulee MindFlow).",
                    )),
                    Some(tool) => {
                        let before = session.revision();
                        let r = (tool.run)(session, &args);
                        out.changed = session.revision() != before;
                        Ok(match r {
                            Ok(text) => {
                                json!({ "content": [{ "type": "text", "text": text }], "isError": false })
                            }
                            Err(e) => tool_error(&e),
                        })
                    }
                }
            }
            m if m.starts_with("notifications/") => return out,
            _ => Err((-32601, format!("method not found: {method}"))),
        };
        // Requests without id are notifications: no answer.
        let Some(id) = id else { return out };
        out.response = Some(match result {
            Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
            Err((code, message)) => {
                json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
            }
        });
        out
    }
}

fn tool_error(message: &str) -> Value {
    json!({ "content": [{ "type": "text", "text": message }], "isError": true })
}
