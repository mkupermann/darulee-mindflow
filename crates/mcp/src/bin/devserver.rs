//! Development-only HTTP bridge so the UI can run in a plain browser (for
//! visual checks and end-to-end tests) against the real Rust core.
//!
//! `cargo run -p mindmap-mcp --features devserver --bin devserver [port]`
//! POST /rpc  { "method": "...", "params": ... }  ->  DocState | ApiError
//! POST /mcp  MCP JSON-RPC (no token; read-only with `--mcp-read-only`)
//! GET /revision  ->  { "revision": n } (the UI polls it to notice MCP changes)

use mindmap_session::{ApiError, Session, dispatch, media, mime_for};
use serde_json::{Value, json};
use tiny_http::{Header, Method, Response, Server};

fn main() {
    let port = std::env::args().nth(1).unwrap_or_else(|| "5174".into());
    let addr = format!("127.0.0.1:{port}");
    let server = Server::http(&addr).expect("could not bind dev server");
    eprintln!("mindmap devserver on http://{addr}/rpc");
    mindmap_session::set_recovery_dir(
        std::env::temp_dir().join(format!("mindmap-recovery-{port}")),
    );
    let mut session = Session::new_document("Demo", "Sheet 1", "Central topic");
    // For the browser checks an assistant named "mock" answers with the
    // content of a file; `MINDMAP_AI_MOCK` may name another one.
    let mock = std::env::var_os("MINDMAP_AI_MOCK")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("mindmap-ai-mock.txt"));
    let assistants = mindmap_assist::Jobs::with_mock(Some(mock));
    let mcp = mindmap_mcp::Server {
        read_only: std::env::args().any(|a| a == "--mcp-read-only"),
    };

    for mut request in server.incoming_requests() {
        let cors = [
            Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap(),
            Header::from_bytes(
                "Access-Control-Allow-Headers",
                "content-type, authorization, mcp-protocol-version",
            )
            .unwrap(),
            Header::from_bytes("Content-Type", "application/json").unwrap(),
        ];
        // Media of the open document: GET /asset/<name>
        if request.method() == &Method::Get && request.url().starts_with("/asset/") {
            let url = request.url().trim_start_matches("/asset/");
            let name = url.split_once('?').map_or(url, |(path, _)| path).to_owned();
            let range = request
                .headers()
                .iter()
                .find(|h| h.field.equiv("Range"))
                .map(|h| h.value.as_str().to_owned());
            // A file of the note folder: GET /asset/vault/<path>
            let served = match name.strip_prefix("vault/") {
                Some(file) => media::percent_decode(file)
                    .and_then(|file| session.vault_file(&file))
                    .and_then(|path| media::serve_file(&path, range.as_deref()).ok()),
                None => session
                    .asset(&name)
                    .map(|bytes| media::serve(bytes, range.as_deref())),
            };
            let response = match served {
                Some(served) => {
                    let mut r = Response::from_data(served.body).with_status_code(served.status);
                    r.add_header(Header::from_bytes("Content-Type", mime_for(&name)).unwrap());
                    r.add_header(Header::from_bytes("Accept-Ranges", "bytes").unwrap());
                    if let Some(cr) = served.content_range {
                        r.add_header(Header::from_bytes("Content-Range", cr).unwrap());
                    }
                    r.add_header(Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap());
                    r.add_header(
                        Header::from_bytes(
                            "Access-Control-Expose-Headers",
                            "Content-Range, Accept-Ranges",
                        )
                        .unwrap(),
                    );
                    r
                }
                None => {
                    let mut r = Response::from_data(Vec::new()).with_status_code(404);
                    r.add_header(Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap());
                    r
                }
            };
            let _ = request.respond(response);
            continue;
        }
        if request.url() == "/revision" {
            let mut r =
                Response::from_string(json!({ "revision": session.revision() }).to_string());
            for h in cors.clone() {
                r.add_header(h);
            }
            let _ = request.respond(r);
            continue;
        }
        if request.url() == "/mcp" && request.method() != &Method::Options {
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
            let reply = mindmap_mcp::http::handle_http(
                &mcp,
                &mindmap_mcp::http::HttpRequest {
                    method: &method,
                    header: &header,
                    body: &body,
                },
                None,
                &mut session,
            );
            let mut r = Response::from_string(reply.body).with_status_code(reply.status);
            for h in cors.clone() {
                r.add_header(h);
            }
            let _ = request.respond(r);
            continue;
        }
        if request.method() == &Method::Options {
            let mut response = Response::empty(204);
            for h in cors {
                response.add_header(h);
            }
            let _ = request.respond(response);
            continue;
        }

        let mut body = String::new();
        let _ = request.as_reader().read_to_string(&mut body);
        let (status, payload) = match serde_json::from_str::<Value>(&body) {
            Ok(v) => {
                let method = v["method"].as_str().unwrap_or_default().to_owned();
                let params = v.get("params").cloned().unwrap_or(Value::Null);
                if method.starts_with("ai_") {
                    match mindmap_assist::dispatch(&assistants, &method, params) {
                        Ok(v) => (200, v),
                        Err(e) => (400, json!(ApiError::new("ai_failed", e))),
                    }
                } else {
                    match dispatch(&mut session, &method, params) {
                        Ok(state) => (200, json!(state)),
                        Err(err) => (400, json!(err)),
                    }
                }
            }
            Err(e) => (
                400,
                json!(ApiError {
                    code: "bad_request".into(),
                    message: e.to_string()
                }),
            ),
        };
        let mut response = Response::from_string(payload.to_string()).with_status_code(status);
        for h in cors {
            response.add_header(h);
        }
        let _ = request.respond(response);
    }
}
