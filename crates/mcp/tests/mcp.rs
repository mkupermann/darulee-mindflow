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

#[test]
fn a_bpmn_process_is_built_checked_and_exported() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (err, types) = call(
        &server,
        &mut s,
        "list_element_types",
        json!({ "notation": "bpmn", "query": "gateway" }),
    );
    assert!(!err && types.contains("bpmn.gateway.exclusive"), "{types}");
    assert!(
        call(
            &server,
            &mut s,
            "list_element_types",
            json!({ "notation": "uml" })
        )
        .0
    );

    let (err, added) = call(
        &server,
        &mut s,
        "add_sheet",
        json!({ "name": "Bestellung", "kind": "bpmn" }),
    );
    assert!(!err, "{added}");
    let (err, built) = call(
        &server,
        &mut s,
        "add_elements",
        json!({
            "sheet": "Bestellung",
            "elements": [
                { "key": "start", "type": "bpmn.start", "text": "Eingang", "x": 0, "y": 0 },
                { "key": "check", "type": "bpmn.task.user", "text": "Prüfen", "x": 140, "y": 0 },
                { "key": "end", "type": "bpmn.end", "text": "Erledigt", "x": 280, "y": 0 }
            ],
            "connections": [ { "from": "start", "to": "check" }, { "from": "check", "to": "end", "label": "ok" } ]
        }),
    );
    assert!(!err, "{built}");
    let sheet = &s.document().sheets[1];
    assert_eq!(sheet.nodes.len(), 3);
    assert_eq!(sheet.edges.len(), 2);
    assert!(
        sheet
            .edges
            .values()
            .all(|e| e.kind.as_deref() == Some("bpmn.sequence_flow"))
    );
    assert!(
        sheet
            .nodes
            .values()
            .all(|n| n.kind.is_some() && n.size.is_some())
    );

    let (_, clean) = call(
        &server,
        &mut s,
        "check_diagram",
        json!({ "sheet": "Bestellung" }),
    );
    assert!(clean.starts_with("No rule hints"), "{clean}");
    // A flow into the start event is against the rules: a hint, not a refusal.
    let built_ids = ids(&built);
    let (err, _) = call(
        &server,
        &mut s,
        "connect_topics",
        json!({ "from": built_ids[1], "to": built_ids[0] }),
    );
    assert!(!err);
    let (_, hints) = call(
        &server,
        &mut s,
        "check_diagram",
        json!({ "sheet": "Bestellung" }),
    );
    assert!(
        hints.contains("hint(s)") && hints.contains(&built_ids[0]),
        "{hints}"
    );

    let (err, xml) = call(
        &server,
        &mut s,
        "export_text",
        json!({ "format": "bpmn", "sheet": "Bestellung" }),
    );
    assert!(
        !err && xml.contains("<bpmn:definitions") || xml.contains("definitions"),
        "{xml}"
    );
    assert!(xml.contains("Prüfen"));
    let (_, map) = call(&server, &mut s, "get_map", json!({ "sheet": "Bestellung" }));
    assert!(
        map.contains("kind: BPMN")
            && map.contains("type: bpmn.task.user")
            && map.contains("[bpmn.sequence_flow]"),
        "{map}"
    );

    // The whole diagram was one step; unknown types are explained.
    assert!(
        call(
            &server,
            &mut s,
            "add_elements",
            json!({ "elements": [{ "type": "bpmn.nope" }] })
        )
        .0
    );
    let (err, bad) = call(
        &server,
        &mut s,
        "connect_topics",
        json!({ "from": built_ids[0], "to": built_ids[2], "type": "bpmn.nope" }),
    );
    assert!(err && bad.contains("list_element_types"), "{bad}");
}

#[test]
fn archimate_elements_inside_a_mind_map() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    let root = ids(&map)[1].clone();
    let (err, built) = call(
        &server,
        &mut s,
        "add_elements",
        json!({ "elements": [
            { "key": "a", "type": "archimate.BusinessActor", "text": "Kunde", "parent": root },
            { "key": "p", "type": "archimate.BusinessProcess", "text": "Bestellen", "parent": root }
        ], "connections": [ { "from": "a", "to": "p", "type": "archimate.Assignment" } ] }),
    );
    assert!(!err, "{built}");
    let sheet = &s.document().sheets[0];
    let central = &sheet.nodes[&sheet.roots[0]];
    assert_eq!(central.children.len(), 2);
    assert_eq!(
        sheet.edges.values().next().unwrap().kind.as_deref(),
        Some("archimate.Assignment")
    );

    // A topic becomes an element and a plain topic again.
    let actor = ids(&built)[0].clone();
    let (err, _) = call(&server, &mut s, "set_element_type", json!({ "id": actor }));
    assert!(!err);
    let node = s.document().sheets[0]
        .nodes
        .values()
        .find(|n| n.text == "Kunde")
        .unwrap();
    assert!(node.kind.is_none() && node.size.is_none());
    let (err, _) = call(
        &server,
        &mut s,
        "set_element_type",
        json!({ "id": actor, "type": "archimate.BusinessRole" }),
    );
    assert!(!err);
}

#[test]
fn tasks_follow_their_subtasks_and_people_are_responsible() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    let root = ids(&map)[1].clone();
    let (_, added) = call(
        &server,
        &mut s,
        "add_topics",
        json!({ "parent": root, "topics": [{ "text": "Meilensteine", "children": [{ "text": "Konzept" }, { "text": "Abnahme" }] }] }),
    );
    let got = ids(&added);
    let (plan, a, b) = (got[0].clone(), got[1].clone(), got[2].clone());
    for id in [&plan, &a, &b] {
        assert!(
            !call(
                &server,
                &mut s,
                "set_task_status",
                json!({ "id": id, "status": "open" })
            )
            .0
        );
    }
    let status = |s: &Session, text: &str| {
        s.document().sheets[0]
            .nodes
            .values()
            .find(|n| n.text == text)
            .and_then(|n| n.task.clone())
            .unwrap()
    };
    call(
        &server,
        &mut s,
        "set_task_status",
        json!({ "id": a, "status": "done" }),
    );
    assert_eq!(
        serde_json::to_value(status(&s, "Meilensteine").status).unwrap(),
        "open"
    );
    let (_, said) = call(
        &server,
        &mut s,
        "set_task_status",
        json!({ "id": b, "status": "done" }),
    );
    assert!(said.contains("above followed"), "{said}");
    let plan_task = status(&s, "Meilensteine");
    assert_eq!(serde_json::to_value(plan_task.status).unwrap(), "done");
    assert_eq!(plan_task.progress, Some(100));
    assert!(plan_task.completed.is_some());
    // Both changes are one undo step.
    call(&server, &mut s, "undo", json!({}));
    assert_eq!(
        serde_json::to_value(status(&s, "Abnahme").status).unwrap(),
        "open"
    );
    assert_eq!(
        serde_json::to_value(status(&s, "Meilensteine").status).unwrap(),
        "open"
    );
    call(&server, &mut s, "redo", json!({}));
    // Reopening through update_topic follows the same rule.
    let (err, _) = call(
        &server,
        &mut s,
        "update_topic",
        json!({ "id": a, "task": { "status": "open", "priority": 2 } }),
    );
    assert!(!err);
    let konzept = status(&s, "Konzept");
    assert!(konzept.completed.is_none() && konzept.priority == Some(2));
    assert_eq!(
        serde_json::to_value(status(&s, "Meilensteine").status).unwrap(),
        "in_progress"
    );
    let (_, tasks) = call(&server, &mut s, "list_tasks", json!({}));
    assert!(tasks.contains("completed "), "{tasks}");

    // Responsibility: people by name, created when missing.
    let (err, said) = call(
        &server,
        &mut s,
        "set_owners",
        json!({ "id": plan, "owners": ["Anna Berg"] }),
    );
    assert!(!err, "{said}");
    call(
        &server,
        &mut s,
        "upsert_person",
        json!({ "name": "anna berg", "role": "Leitung", "email": "anna@example.org" }),
    );
    let (_, people) = call(&server, &mut s, "list_people", json!({}));
    assert!(
        people.contains("Anna Berg (Leitung) <anna@example.org> — responsible for 1 topic(s)"),
        "{people}"
    );
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    assert!(map.contains("responsible: Anna Berg"), "{map}");
}

#[test]
fn tables_frames_links_formatting_and_sheets() {
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    let root = ids(&map)[1].clone();
    let (err, added) = call(
        &server,
        &mut s,
        "add_table",
        json!({ "parent": root, "title": "Budget", "rows": [["Posten", "Betrag"], ["Personal", "120.000"], ["Reisen"]] }),
    );
    assert!(!err, "{added}");
    let table_id = ids(&added)[0].clone();
    let node = |s: &Session, text: &str| {
        s.document().sheets[0]
            .nodes
            .values()
            .find(|n| n.text == text)
            .cloned()
            .unwrap()
    };
    let t = node(&s, "Budget").table.unwrap();
    assert!(
        t.header && t.rows.len() == 3 && t.rows[2] == ["Reisen", ""],
        "short rows are filled up"
    );
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    assert!(
        map.contains("table (3 x 2)") && map.contains("| Personal | 120.000 |"),
        "{map}"
    );
    assert!(
        !call(
            &server,
            &mut s,
            "set_table",
            json!({ "id": table_id, "header": false, "rows": [["a"]] })
        )
        .0
    );
    assert!(!call(&server, &mut s, "set_table", json!({ "id": table_id })).0);
    assert!(node(&s, "Budget").table.is_none());
    // Too large: explained, nothing changes.
    let big: Vec<Vec<&str>> = vec![vec!["x"; 21]];
    assert!(
        call(
            &server,
            &mut s,
            "set_table",
            json!({ "id": table_id, "rows": big })
        )
        .0
    );

    assert!(
        !call(
            &server,
            &mut s,
            "add_frame",
            json!({ "ids": [table_id], "title": "Zahlen" })
        )
        .0
    );
    assert_eq!(s.document().sheets[0].frames.len(), 1);
    assert!(
        !call(
            &server,
            &mut s,
            "add_link",
            json!({ "id": table_id, "url": "https://example.org/budget", "title": "Quelle" })
        )
        .0
    );
    assert!(
        call(
            &server,
            &mut s,
            "add_link",
            json!({ "id": table_id, "url": "keine adresse" })
        )
        .0
    );
    assert!(call(&server, &mut s, "add_link", json!({ "id": table_id })).0);
    assert!(
        !call(
            &server,
            &mut s,
            "add_link",
            json!({ "id": table_id, "topic": root })
        )
        .0
    );
    assert_eq!(node(&s, "Budget").links.len(), 2);

    // Formatting changes only what is given and can be taken back.
    assert!(
        !call(
            &server,
            &mut s,
            "format_topics",
            json!({ "ids": [table_id], "style": { "italic": true } })
        )
        .0
    );
    assert!(!call(&server, &mut s, "format_topics", json!({ "ids": [table_id], "style": { "font_size": 18, "fill": { "type": "solid", "color": "#ffcc00ff" } } })).0);
    let style = serde_json::to_value(node(&s, "Budget").style).unwrap();
    assert_eq!(style["italic"], true);
    assert_eq!(style["font_size"], 18.0);
    let (err, bad) = call(
        &server,
        &mut s,
        "format_topics",
        json!({ "ids": [table_id], "style": { "fill": "gelb" } }),
    );
    assert!(err && bad.contains("#rrggbbaa"), "{bad}");
    assert!(
        !call(
            &server,
            &mut s,
            "format_topics",
            json!({ "ids": [table_id], "reset": true })
        )
        .0
    );
    assert_eq!(
        serde_json::to_value(node(&s, "Budget").style).unwrap(),
        json!({})
    );

    let (_, themes) = call(&server, &mut s, "list_themes", json!({}));
    assert!(
        themes.contains("Shapes") && themes.lines().count() > 9,
        "{themes}"
    );
    let theme = themes
        .lines()
        .nth(2)
        .unwrap()
        .trim_start_matches("- ")
        .split(' ')
        .next()
        .unwrap()
        .to_string();
    assert!(!call(&server, &mut s, "set_theme", json!({ "theme": theme })).0);
    assert!(
        call(
            &server,
            &mut s,
            "set_theme",
            json!({ "theme": "gibt-es-nicht" })
        )
        .0
    );

    assert!(!call(&server, &mut s, "add_sheet", json!({ "name": "Zweites" })).0);
    assert!(
        !call(
            &server,
            &mut s,
            "update_sheet",
            json!({ "sheet": "Zweites", "name": "Anhang", "index": 0 })
        )
        .0
    );
    assert_eq!(s.document().sheets[0].name, "Anhang");
    assert!(
        !call(
            &server,
            &mut s,
            "delete_sheet",
            json!({ "sheet": "Anhang" })
        )
        .0
    );
    assert_eq!(s.document().sheets.len(), 1);
    assert!(
        call(&server, &mut s, "delete_sheet", json!({ "sheet": "Blatt" })).0,
        "the last sheet stays"
    );
    assert!(
        !call(
            &server,
            &mut s,
            "set_collapsed",
            json!({ "id": root, "collapsed": true })
        )
        .0
    );
    let (err, opml) = call(&server, &mut s, "export_text", json!({ "format": "opml" }));
    assert!(!err && opml.contains("<opml"), "{opml}");

    // A read-only server offers none of the changing tools.
    let ro = Server { read_only: true };
    assert!(call(&ro, &mut s, "set_table", json!({ "id": table_id })).0);
    assert!(!call(&ro, &mut s, "list_people", json!({})).0);
}

#[test]
fn cards_and_columns_of_a_task_board_stay_in_step() {
    let doc = mindmap_session::templates::build("kanban", "", "", "", true).unwrap();
    let mut s = Session::from_document(doc);
    let server = Server::default();
    let find = |s: &Session, text: &str| {
        s.document().sheets[0]
            .nodes
            .values()
            .find(|n| n.text == text)
            .unwrap()
            .clone()
    };
    let card = find(&s, "Anforderungen sammeln");
    let (backlog, done, blocked) = (
        find(&s, "Backlog").id,
        find(&s, "Erledigt").id,
        find(&s, "Blockiert").id,
    );
    assert_eq!(card.parent, Some(backlog));

    // A new status moves the card to the end of the column for it.
    let (err, said) = call(
        &server,
        &mut s,
        "set_task_status",
        json!({ "id": card.id.0.to_string(), "status": "done" }),
    );
    assert!(!err, "{said}");
    let moved = find(&s, "Anforderungen sammeln");
    assert_eq!(moved.parent, Some(done));
    assert_eq!(find(&s, "Erledigt").children.last(), Some(&card.id));
    assert!(moved.task.unwrap().completed.is_some());
    // Status and move are one undo step.
    call(&server, &mut s, "undo", json!({}));
    assert_eq!(find(&s, "Anforderungen sammeln"), card);

    // Moved into a column, the card takes the column's status.
    let (err, said) = call(
        &server,
        &mut s,
        "move_topic",
        json!({ "id": card.id.0.to_string(), "parent": blocked.0.to_string() }),
    );
    assert!(!err, "{said}");
    assert!(said.contains("status"), "{said}");
    let moved = find(&s, "Anforderungen sammeln");
    assert_eq!(moved.parent, Some(blocked));
    assert_eq!(
        serde_json::to_value(moved.task.unwrap().status).unwrap(),
        "blocked"
    );
    // A status without a column leaves the card where it is.
    call(
        &server,
        &mut s,
        "set_task_status",
        json!({ "id": card.id.0.to_string(), "status": "cancelled" }),
    );
    assert_eq!(find(&s, "Anforderungen sammeln").parent, Some(blocked));
}

#[test]
fn tasks_have_project_and_subject_and_notes_have_tasks() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(
        dir.path().join("Plan.md"),
        "# Plan\n\n- [ ] Besuch planen @Anna #vertrieb !2 +Hausbau 📅 2026-12-18\n- [x] Auftakt\n- kein Kästchen\n",
    )
    .unwrap();
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let server = Server::default();
    let (_, map) = call(&server, &mut s, "get_map", json!({}));
    let root = ids(&map)[1].clone();

    // A task of the map: project and subject are set and listed.
    let (err, said) = call(
        &server,
        &mut s,
        "update_topic",
        json!({ "id": root, "task": { "status": "open", "project": " Haus am See ", "subject": "Finanzen" } }),
    );
    assert!(!err, "{said}");
    let (_, tasks) = call(&server, &mut s, "list_tasks", json!({}));
    assert!(
        tasks.contains("project Haus am See, subject Finanzen"),
        "{tasks}"
    );
    assert!(
        !tasks.contains("Tasks in notes"),
        "no note folder yet: {tasks}"
    );
    let (err, said) = call(
        &server,
        &mut s,
        "update_note_task",
        json!({ "note": "Plan", "line": 3, "status": "done" }),
    );
    assert!(err && said.contains("No note folder"), "{said}");

    // Tasks written in notes are listed with the note and the line they stand in.
    mindmap_session::dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    let (_, tasks) = call(&server, &mut s, "list_tasks", json!({}));
    assert!(
        tasks.contains("Tasks in notes")
            && tasks.contains("- Besuch planen [note: Plan, line: 3]: open, due 2026-12-18, priority 2, project Hausbau, assignees Anna, tags vertrieb")
            && tasks.contains("- Auftakt [note: Plan, line: 4]: done")
            && !tasks.contains("kein Kästchen"),
        "{tasks}"
    );
    let (_, open) = call(&server, &mut s, "list_tasks", json!({ "status": "done" }));
    assert!(
        open.contains("Auftakt") && !open.contains("Besuch planen"),
        "{open}"
    );

    // One of them is changed: only what is named, the rest of the line and of the note stays.
    let (err, said) = call(
        &server,
        &mut s,
        "update_note_task",
        json!({ "note": "Plan", "line": 3, "status": "in_progress", "due": "2026-12-20", "subject": "Kunden", "priority": null }),
    );
    assert!(!err, "{said}");
    let text = std::fs::read_to_string(dir.path().join("Plan.md")).unwrap();
    assert_eq!(
        text,
        "# Plan\n\n- [/] Besuch planen @Anna #vertrieb +Hausbau ~Kunden 📅 2026-12-20\n- [x] Auftakt\n- kein Kästchen\n"
    );
    // Done gets the day it was done, given by the caller, who knows the date.
    let (err, said) = call(
        &server,
        &mut s,
        "update_note_task",
        json!({ "note": "Plan", "line": 3, "status": "done", "today": "2026-12-15" }),
    );
    assert!(!err, "{said}");
    assert!(
        std::fs::read_to_string(dir.path().join("Plan.md"))
            .unwrap()
            .contains(
                "- [x] Besuch planen @Anna #vertrieb +Hausbau ~Kunden 📅 2026-12-20 ✅ 2026-12-15"
            )
    );

    // What is no task, or no date, is refused and nothing is written.
    for (args, why) in [
        (
            json!({ "note": "Plan", "line": 1, "status": "done" }),
            "no task",
        ),
        (
            json!({ "note": "Plan", "line": 3, "due": "morgen" }),
            "YYYY-MM-DD",
        ),
        (
            json!({ "note": "Fehlt", "line": 1, "status": "done" }),
            "no task",
        ),
    ] {
        let (err, said) = call(&server, &mut s, "update_note_task", args);
        assert!(err && said.contains(why), "{said}");
    }
}

/// The README names the number of tools; it must be the number the server offers.
#[test]
fn the_readme_names_the_real_number_of_tools() {
    let server = Server { read_only: false };
    let mut s = Session::new_document("", "Sheet", "Topic");
    let tools = server
        .handle(
            &mut s,
            json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }),
        )
        .response
        .unwrap();
    let count = tools["result"]["tools"].as_array().unwrap().len();
    let readme = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../README.md");
    let text = std::fs::read_to_string(readme).unwrap();
    let phrase = format!("through {count} tools");
    assert_eq!(
        text.matches(&phrase).count(),
        text.matches(" tools: topics").count() + text.matches(" tools. That is off").count(),
        "README.md should say “{phrase}” wherever it counts the tools: the server offers {count}"
    );
    assert!(text.contains(&phrase));
}
