use mindmap_mcp::Server;
use mindmap_session::Session;
use serde_json::{Value, json};

fn call(server: &Server, s: &mut Session, name: &str, args: Value) -> (bool, String) {
    let h = server.handle(s, json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": args } }));
    let r = &h.response.unwrap()["result"];
    (
        r["isError"].as_bool().unwrap(),
        r["content"][0]["text"].as_str().unwrap().to_string(),
    )
}

fn ids(text: &str) -> Vec<String> {
    text.match_indices("[id: ")
        .map(|(i, _)| text[i + 5..i + 41].to_string())
        .collect()
}

#[test]
fn handshake_and_tool_list() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let h = server.handle(&mut s, json!({ "jsonrpc": "2.0", "id": 0, "method": "initialize",
        "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "claude", "version": "1" } } }));
    let r = h.response.unwrap();
    assert_eq!(r["result"]["protocolVersion"], "2025-06-18");
    assert_eq!(h.client.as_deref(), Some("claude"));
    assert!(
        server
            .handle(
                &mut s,
                json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })
            )
            .response
            .is_none()
    );
    let tools = server
        .handle(
            &mut s,
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }),
        )
        .response
        .unwrap();
    let names: Vec<&str> = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["name"].as_str().unwrap())
        .collect();
    assert!(names.contains(&"add_topics") && names.contains(&"get_map"));
    let ro = Server { read_only: true };
    let tools = ro
        .handle(
            &mut s,
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }),
        )
        .response
        .unwrap();
    assert!(
        tools["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .all(|t| t["annotations"]["readOnlyHint"] == true)
    );
    let unknown = server
        .handle(
            &mut s,
            json!({ "jsonrpc": "2.0", "id": 3, "method": "nope" }),
        )
        .response
        .unwrap();
    assert_eq!(unknown["error"]["code"], -32601);
}

#[test]
fn build_edit_search_and_undo() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    let root = ids(&map)[1].clone();
    let h = server.handle(&mut s, json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "add_topics", "arguments": {
        "parent": root,
        "topics": [
            { "text": "Ziele", "note": "Mehr **Umsatz**", "tags": ["wichtig"], "children": [{ "text": "Umsatz" }, { "text": "Marge" }] },
            { "text": "Risiken" }
        ] } } }));
    let text = h.response.unwrap()["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(h.changed, "{text}");
    assert!(text.starts_with("Added 4 topic(s)"), "{text}");
    let new = ids(&text);
    let st = s.state();
    let sheet = &st.document.sheets[0];
    assert_eq!(sheet.nodes.len(), 5);
    let ziele = sheet.nodes.values().find(|n| n.text == "Ziele").unwrap();
    assert_eq!(ziele.note, "Mehr **Umsatz**");
    assert_eq!(ziele.children.len(), 2);
    // Free placement: children beside, not on top of each other.
    let kids: Vec<_> = ziele
        .children
        .iter()
        .map(|c| sheet.nodes[c].position)
        .collect();
    assert!(kids[0] != kids[1]);

    let (err, msg) = call(
        &server,
        &mut s,
        "update_topic",
        json!({ "id": new[1], "task": { "status": "in_progress", "due": "2027-03-31", "assignees": ["Anna"] }, "people": ["Anna", "Ben"] }),
    );
    assert!(!err, "{msg}");
    let st = s.state();
    assert_eq!(st.document.people.len(), 2, "people created once each");
    let (_, tasks) = call(&server, &mut s, "list_tasks", json!({}));
    assert!(
        tasks.contains("Projekt › Ziele › Umsatz")
            && tasks.contains("in_progress, due 2027-03-31, assignees Anna"),
        "{tasks}"
    );
    let (err, msg) = call(
        &server,
        &mut s,
        "update_topic",
        json!({ "id": new[1], "task": { "due": "31.3.2027" } }),
    );
    assert!(err && msg.contains("YYYY-MM-DD"));

    let (_, found) = call(&server, &mut s, "search", json!({ "query": "umsatz" }));
    assert!(found.starts_with("2 topic(s)"), "{found}");
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    assert!(
        map.contains("tags: wichtig")
            && map.contains("note: Mehr **Umsatz**")
            && map.contains("people: Anna, Ben"),
        "{map}"
    );

    let (err, _) = call(
        &server,
        &mut s,
        "move_topic",
        json!({ "id": new[0], "parent": new[1] }),
    );
    assert!(err, "no move into own subtree");
    assert!(
        !call(
            &server,
            &mut s,
            "move_topic",
            json!({ "id": new[3], "parent": new[0], "index": 0 })
        )
        .0
    );
    assert_eq!(
        s.state().document.sheets[0].nodes[&ziele.id].children[0]
            .0
            .to_string(),
        new[3]
    );
    assert!(
        !call(
            &server,
            &mut s,
            "connect_topics",
            json!({ "from": new[1], "to": new[2], "label": "beeinflusst" })
        )
        .0
    );
    assert!(
        !call(
            &server,
            &mut s,
            "set_layout",
            json!({ "layout": "fishbone" })
        )
        .0
    );
    assert!(
        !call(
            &server,
            &mut s,
            "delete_topics",
            json!({ "ids": [new[0], new[1]] })
        )
        .0
    );
    assert_eq!(s.state().document.sheets[0].nodes.len(), 1);
    assert!(!call(&server, &mut s, "undo", json!({})).0);
    assert_eq!(s.state().document.sheets[0].nodes.len(), 5);
    let (_, md) = call(&server, &mut s, "export_markdown", json!({}));
    assert!(
        md.starts_with("# Projekt\n") && md.contains("## Ziele"),
        "{md}"
    );
    let (err, msg) = call(
        &server,
        &mut s,
        "add_sheet",
        json!({ "name": "Ideen", "central_topic": "Neu" }),
    );
    assert!(!err && s.state().document.sheets.len() == 2, "{msg}");
    let (err, msg) = call(&server, &mut s, "get_map", json!({ "sheet": "gibtsnicht" }));
    assert!(err && msg.contains("\"Blatt\""));
}

#[test]
fn read_only_refuses_changes() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let ro = Server { read_only: true };
    let root = s.state().document.sheets[0].roots[0].0.to_string();
    let (err, msg) = call(
        &ro,
        &mut s,
        "add_topics",
        json!({ "parent": root, "topics": [{ "text": "x" }] }),
    );
    assert!(err && msg.contains("read-only"));
    assert_eq!(s.state().document.sheets[0].nodes.len(), 1);
    assert!(!call(&ro, &mut s, "get_map", json!({})).0);
}

#[test]
fn selection_from_the_ui() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    mindmap_session::dispatch(
        &mut s,
        "set_ui_context",
        json!({ "sheet": sheet, "selection": [root] }),
    )
    .unwrap();
    let (_, text) = call(&Server::default(), &mut s, "get_selection", json!({}));
    assert!(
        text.contains("Current sheet: \"Blatt\"")
            && text.contains(&format!("- Projekt [id: {}]", root.0)),
        "{text}"
    );
}

#[test]
fn notes_of_the_note_folder() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (err, msg) = call(&server, &mut s, "list_notes", json!({}));
    assert!(err && msg.contains("No note folder"));
    mindmap_session::dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    assert!(
        !call(
            &server,
            &mut s,
            "write_note",
            json!({ "name": "Ziele", "content": "Mehr Umsatz" })
        )
        .0
    );
    assert!(
        !call(
            &server,
            &mut s,
            "write_note",
            json!({ "name": "Strategie", "content": "Siehe [[Ziele]]" })
        )
        .0
    );
    let (err, msg) = call(
        &server,
        &mut s,
        "write_note",
        json!({ "name": "Ziele", "content": "x" }),
    );
    assert!(err && msg.contains("overwrite"), "{msg}");
    let (_, read) = call(&server, &mut s, "read_note", json!({ "name": "ziele" }));
    assert!(
        read.starts_with("# Ziele\n\nMehr Umsatz") && read.contains("Linked from: Strategie"),
        "{read}"
    );
    let (_, found) = call(&server, &mut s, "list_notes", json!({ "query": "umsatz" }));
    assert_eq!(found, "- Ziele: Mehr Umsatz\n");
    let ro = Server { read_only: true };
    assert!(
        call(
            &ro,
            &mut s,
            "write_note",
            json!({ "name": "Neu", "content": "x" })
        )
        .0
    );
    assert!(
        call(
            &server,
            &mut s,
            "write_note",
            json!({ "name": "../raus", "content": "x" })
        )
        .0
    );
}

#[test]
fn assistant_prepares_learning_material() {
    let mut s = Session::new_document("", "Blatt", "Vertrieb");
    let server = Server::default();
    let root = s.state().document.sheets[0].roots[0].0.to_string();
    assert!(
        call(
            &server,
            &mut s,
            "list_study_cards",
            json!({ "today": "2026-12-02" })
        )
        .1
        .starts_with("No learning cards")
    );
    assert!(
        !call(
            &server,
            &mut s,
            "set_study",
            json!({ "topic": root, "study": true })
        )
        .0
    );
    let (err, msg) = call(
        &server,
        &mut s,
        "propose_cards",
        json!({ "topic": root, "cards": [{ "front": "Ohne Antwort" }] }),
    );
    assert!(err && msg.contains("=="), "{msg}");
    let (err, msg) = call(
        &server,
        &mut s,
        "propose_cards",
        json!({ "topic": root, "cards": [
        { "front": "Was ist Akquise?", "back": "Kunden gewinnen" }, { "front": "Ein Angebot gilt ==30 Tage==" } ] }),
    );
    assert!(!err, "{msg}");
    let cards = &s.state().document.sheets[0]
        .nodes
        .values()
        .next()
        .unwrap()
        .cards
        .clone();
    assert!(cards.len() == 2 && cards.iter().all(|c| c.proposed));
    // Suggestions are not asked before the user accepts them.
    let (_, list) = call(
        &server,
        &mut s,
        "list_study_cards",
        json!({ "today": "2026-12-02" }),
    );
    assert!(
        list.contains("No learning cards") || list.contains("2 suggested"),
        "{list}"
    );
    assert!(
        call(
            &server,
            &mut s,
            "list_study_cards",
            json!({ "today": "morgen" })
        )
        .0
    );
}
