//! Development-only HTTP bridge so the UI can run in a plain browser (for
//! visual checks and end-to-end tests) against the real Rust core.
//!
//! `cargo run -p mindmap-session --features devserver --bin devserver [port]`
//! POST /rpc  { "method": "...", "params": ... }  ->  DocState | ApiError

use mindmap_session::{ApiError, Session, dispatch};
use serde_json::{Value, json};
use tiny_http::{Header, Method, Response, Server};

fn main() {
    let port = std::env::args().nth(1).unwrap_or_else(|| "5174".into());
    let addr = format!("127.0.0.1:{port}");
    let server = Server::http(&addr).expect("could not bind dev server");
    eprintln!("mindmap devserver on http://{addr}/rpc");
    let mut session = Session::new_document("Demo", "Sheet 1", "Central topic");

    for mut request in server.incoming_requests() {
        let cors = [
            Header::from_bytes("Access-Control-Allow-Origin", "*").unwrap(),
            Header::from_bytes("Access-Control-Allow-Headers", "content-type").unwrap(),
            Header::from_bytes("Content-Type", "application/json").unwrap(),
        ];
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
                match dispatch(&mut session, &method, params) {
                    Ok(state) => (200, json!(state)),
                    Err(err) => (400, json!(err)),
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
