use mindmap_core::{NodeId, Point};
use mindmap_session::dispatch_state as dispatch;
use mindmap_session::*;
use serde_json::json;

fn session() -> Session {
    Session::new_document("Doc", "Blatt 1", "Zentrales Thema")
}

fn add_child(s: &mut Session) -> NodeId {
    let st = dispatch(s, "state", json!(null)).unwrap();
    let sheet = &st.document.sheets[0];
    let node = NodeId::new();
    let cmd = json!({
        "type": "add_node", "sheet": sheet.id, "node": node, "parent": sheet.roots[0],
        "index": 0, "text": "Ast", "position": Point::new(200.0, 0.0),
    });
    dispatch(s, "execute", json!({ "command": cmd })).unwrap();
    node
}

#[test]
fn new_document_has_a_central_topic() {
    let st = session().state();
    let sheet = &st.document.sheets[0];
    assert_eq!(sheet.roots.len(), 1);
    assert_eq!(sheet.nodes[&sheet.roots[0]].text, "Zentrales Thema");
    assert!(!st.dirty && !st.can_undo && st.path.is_none());
}

#[test]
fn execute_undo_redo_and_dirty_flag() {
    let mut s = session();
    let node = add_child(&mut s);
    let st = s.state();
    assert!(st.dirty && st.can_undo);
    assert!(st.document.sheets[0].nodes.contains_key(&node));

    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert!(!st.document.sheets[0].nodes.contains_key(&node));
    assert!(st.can_redo);
    let st = dispatch(&mut s, "redo", json!(null)).unwrap();
    assert!(st.document.sheets[0].nodes.contains_key(&node));
}

#[test]
fn merging_groups_until_seal() {
    let mut s = session();
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    for text in ["Z", "Ze", "Zen"] {
        let cmd = json!({ "type": "set_node_text", "sheet": sheet, "node": root, "text": text });
        dispatch(
            &mut s,
            "execute",
            json!({ "command": cmd, "merge_key": "typing" }),
        )
        .unwrap();
    }
    dispatch(&mut s, "seal", json!(null)).unwrap();
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document.sheets[0].nodes[&root].text, "Zentrales Thema");
    assert!(!st.can_undo);
}

#[test]
fn save_and_open() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("a.mindmap");
    let mut s = session();
    add_child(&mut s);

    let err = dispatch(&mut s, "save", json!({})).unwrap_err();
    assert_eq!(err.code, "no_path");

    let st = dispatch(&mut s, "save", json!({ "path": path })).unwrap();
    assert!(!st.dirty);
    assert_eq!(st.path.as_deref(), Some(path.to_str().unwrap()));
    let saved = st.document.clone();

    let st = dispatch(
        &mut s,
        "new_document",
        json!({ "title": "x", "sheet_name": "s", "root_text": "r" }),
    )
    .unwrap();
    assert_ne!(st.document, saved);

    let st = dispatch(&mut s, "open", json!({ "path": path })).unwrap();
    assert_eq!(st.document, saved);
    assert!(!st.dirty && !st.can_undo);

    add_child(&mut s);
    assert!(s.state().dirty);
    let st = dispatch(&mut s, "save", json!({})).unwrap();
    assert!(!st.dirty, "saving to the known path");
}

#[test]
fn errors_are_reported_not_panicked() {
    let mut s = session();
    assert_eq!(
        dispatch(&mut s, "nope", json!(null)).unwrap_err().code,
        "unknown_method"
    );
    assert_eq!(
        dispatch(&mut s, "execute", json!({ "command": { "type": "bogus" } }))
            .unwrap_err()
            .code,
        "bad_request"
    );
    let cmd = json!({ "type": "remove_sheet", "sheet": s.state().document.sheets[0].id });
    assert_eq!(
        dispatch(&mut s, "execute", json!({ "command": cmd }))
            .unwrap_err()
            .code,
        "command_rejected"
    );
    assert_eq!(
        dispatch(&mut s, "open", json!({ "path": "/does/not/exist.mindmap" }))
            .unwrap_err()
            .code,
        "open_failed"
    );
    assert!(
        dispatch(&mut s, "undo", json!(null)).is_ok(),
        "undo with empty history is a no-op"
    );
    assert_eq!(
        dispatch(
            &mut s,
            "new_document",
            json!({"title": "", "sheet_name": "", "root_text": "", "template": "x"})
        )
        .unwrap_err()
        .code,
        "bad_request"
    );
}

#[test]
fn catalog_and_templates_through_the_json_entry_point() {
    let mut s = session();
    let cat = mindmap_session::dispatch(&mut s, "catalog", json!(null)).unwrap();
    assert!(cat["styles"]["themes"].as_array().unwrap().len() >= 8);
    assert_eq!(cat["styles"]["templates"].as_array().unwrap().len(), 39);
    assert_eq!(cat["document_templates"].as_array().unwrap().len(), 9);

    let st = mindmap_session::dispatch(
        &mut s,
        "new_document",
        json!({"title": "", "sheet_name": "Blatt 1", "root_text": "x", "template": "swot", "locale": "de"}),
    )
    .unwrap();
    let sheet = &st["document"]["sheets"][0];
    assert_eq!(sheet["nodes"].as_object().unwrap().len(), 5);
    let resolved = &st["resolved"][sheet["id"].as_str().unwrap()];
    assert_eq!(
        resolved["nodes"].as_object().unwrap().len(),
        5,
        "resolved styles are part of the state"
    );
}

#[test]
fn layout_is_folded_into_the_triggering_step() {
    let mut s = session();
    let st = dispatch(&mut s, "state", json!(null)).unwrap();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    dispatch(
        &mut s,
        "execute",
        json!({ "command": { "type": "set_layout", "sheet": sheet, "layout": "tree_down" } }),
    )
    .unwrap();
    let before = s.state().document;

    let child = add_child(&mut s);
    let sizes =
        json!({ root.to_string(): { "w": 140, "h": 40 }, child.to_string(): { "w": 90, "h": 30 } });
    let st = dispatch(
        &mut s,
        "layout",
        json!({ "sheet": sheet, "sizes": sizes, "amend": true }),
    )
    .unwrap();
    let c = st.document.sheets[0].nodes[&child].position;
    assert!(
        c.y > 0.0 && c.x.abs() < 1e-9,
        "tree down puts the child below the root: {c:?}"
    );

    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(
        st.document, before,
        "one undo removes the topic and its layout moves"
    );

    let st = dispatch(&mut s, "redo", json!(null)).unwrap();
    assert_eq!(st.document.sheets[0].nodes[&child].position, c);

    // Applying another arrangement once is its own undo step.
    let rev = st.revision;
    let st = dispatch(
        &mut s,
        "layout",
        json!({ "sheet": sheet, "sizes": sizes, "kind": "tree_right" }),
    )
    .unwrap();
    assert!(st.document.sheets[0].nodes[&child].position.x > 0.0);
    assert!(st.revision > rev);
    dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(s.state().document.sheets[0].nodes[&child].position, c);
}

#[test]
fn routes_for_orthogonal_links() {
    let mut s = session();
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    let child = add_child(&mut s);
    let edge = mindmap_core::EdgeId::new();
    let cmd = json!({ "type": "add_edge", "sheet": sheet, "edge": { "id": edge, "source": root, "target": child, "label": "",
        "template": null, "style": { "line_shape": "orthogonal" } } });
    dispatch(&mut s, "execute", json!({ "command": cmd })).unwrap();
    let sizes =
        json!({ root.to_string(): { "w": 140, "h": 40 }, child.to_string(): { "w": 90, "h": 30 } });
    let routes =
        mindmap_session::dispatch(&mut s, "routes", json!({ "sheet": sheet, "sizes": sizes }))
            .unwrap();
    let path = routes[edge.to_string()].as_array().unwrap();
    assert!(path.len() >= 2);
    assert_eq!(path[0]["x"], 70.0, "leaves the root's right side");
}

#[test]
fn assets_are_stored_served_saved_and_kept_with_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = session();
    // "hello" in base64
    let r = mindmap_session::dispatch(
        &mut s,
        "add_asset",
        json!({ "data": "aGVsbG8=", "extension": "txt" }),
    )
    .unwrap();
    let asset = r["asset"].as_str().unwrap().to_string();
    assert!(asset.ends_with(".txt"));
    assert_eq!(s.asset(&asset), Some(&b"hello"[..]));
    assert_eq!(mime_for(&asset), "text/plain; charset=utf-8");

    let out = dir.path().join("copy.txt");
    mindmap_session::dispatch(&mut s, "save_asset", json!({ "asset": asset, "path": out }))
        .unwrap();
    assert_eq!(std::fs::read(&out).unwrap(), b"hello");

    // Attach it, save the document, reopen: the bytes come back.
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    let att = json!({ "id": mindmap_core::AttachmentId::new(), "kind": "file", "asset": asset, "file_name": "hallo.txt",
        "mime_type": "text/plain", "size": 5, "duration_ms": null, "width": null, "height": null });
    dispatch(&mut s, "execute", json!({ "command": { "type": "add_attachment", "sheet": sheet, "node": root, "index": 0, "attachment": att } })).unwrap();
    let file = dir.path().join("doc.mindmap");
    dispatch(&mut s, "save", json!({ "path": file })).unwrap();
    let mut reopened = Session::open(&file).unwrap();
    assert_eq!(reopened.asset(&asset), Some(&b"hello"[..]));
    assert!(
        mindmap_session::dispatch(
            &mut reopened,
            "add_asset",
            json!({ "data": "%%%", "extension": "x" })
        )
        .is_err()
    );
}

#[test]
fn recordings_stream_to_disk_and_become_assets() {
    let mut s = session();
    let r = mindmap_session::dispatch(&mut s, "begin_recording", json!({ "extension": "webm" }))
        .unwrap();
    let id = r["id"].as_str().unwrap().to_string();
    // "hel" + "lo" in two chunks
    for chunk in ["aGVs", "bG8="] {
        mindmap_session::dispatch(
            &mut s,
            "append_recording",
            json!({ "id": id, "data": chunk }),
        )
        .unwrap();
    }
    let r = mindmap_session::dispatch(&mut s, "finish_recording", json!({ "id": id })).unwrap();
    let asset = r["asset"].as_str().unwrap();
    assert!(asset.ends_with(".webm"));
    assert_eq!(r["size"], 5);
    assert_eq!(s.asset(asset), Some(&b"hello"[..]));
    // Finished or cancelled recordings are gone.
    assert!(
        mindmap_session::dispatch(&mut s, "append_recording", json!({ "id": id, "data": "" }))
            .is_err()
    );
    let r = mindmap_session::dispatch(&mut s, "begin_recording", json!({ "extension": "ogg" }))
        .unwrap();
    let id = r["id"].as_str().unwrap().to_string();
    mindmap_session::dispatch(&mut s, "cancel_recording", json!({ "id": id })).unwrap();
    assert!(mindmap_session::dispatch(&mut s, "finish_recording", json!({ "id": id })).is_err());
}

#[test]
fn exports_markdown_with_assets_png_jpg_svg_and_pdf() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = session();
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    // 1×1 PNG
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    let asset = mindmap_session::dispatch(
        &mut s,
        "add_asset",
        json!({ "data": png, "extension": "png" }),
    )
    .unwrap()["asset"]
        .as_str()
        .unwrap()
        .to_string();
    let att = json!({ "id": mindmap_core::AttachmentId::new(), "kind": "image", "asset": asset, "file_name": "bild.png",
        "mime_type": "image/png", "size": 70, "duration_ms": null, "width": 1, "height": 1 });
    dispatch(&mut s, "execute", json!({ "command": { "type": "add_attachment", "sheet": sheet, "node": root, "index": 0, "attachment": att } })).unwrap();

    let md = dir.path().join("Karte.md");
    let r = mindmap_session::dispatch(
        &mut s,
        "export",
        json!({ "format": "markdown", "path": md, "sheets": [sheet], "locale": "de" }),
    )
    .unwrap();
    assert_eq!(r["files"].as_array().unwrap().len(), 2);
    let text = std::fs::read_to_string(&md).unwrap();
    assert!(
        text.contains(&format!("![bild.png](<Karte-assets/{asset}>)")),
        "{text}"
    );
    assert!(dir.path().join("Karte-assets").join(&asset).exists());

    let svg = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><image href="asset:{asset}" width="10" height="10"/></svg>"#
    );
    for (format, name, magic) in [
        ("png", "a.png", &b"\x89PNG"[..]),
        ("jpg", "a.jpg", &b"\xFF\xD8"[..]),
        ("svg", "a.svg", &b"<svg"[..]),
    ] {
        let path = dir.path().join(name);
        mindmap_session::dispatch(
            &mut s,
            "export",
            json!({ "format": format, "path": path, "svg": svg, "scale": 2 }),
        )
        .unwrap();
        assert!(std::fs::read(&path).unwrap().starts_with(magic), "{format}");
    }
    assert!(
        std::fs::read_to_string(dir.path().join("a.svg"))
            .unwrap()
            .contains("href=\"data:image/png;base64,iVBOR")
    );
    let pdf = dir.path().join("a.pdf");
    mindmap_session::dispatch(
        &mut s,
        "export",
        json!({ "format": "pdf", "path": pdf, "pages": [svg, svg] }),
    )
    .unwrap();
    assert!(std::fs::read(&pdf).unwrap().starts_with(b"%PDF"));
}

/// Maps of other applications are told apart by the file extension; an XMind
/// file brings all its sheets, and sheets without a name are numbered.
#[test]
fn maps_of_other_applications_are_imported() {
    use std::io::Write;
    let dir = tempfile::tempdir().unwrap();
    let archive = |name: &str, entry: &str, content: &str| {
        let path = dir.path().join(name);
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file(entry, zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(content.as_bytes()).unwrap();
        zip.finish().unwrap();
        path
    };
    let xmind = archive(
        "Urlaub.xmind",
        "content.json",
        r#"[{"title":"Reise","rootTopic":{"title":"Urlaub","children":{"attached":[{"title":"Flug","markers":[{"markerId":"task-done"}]}]}}},
            {"rootTopic":{"title":"Kosten"}}]"#,
    );
    let s = Session::import(&xmind, "Blatt 1").unwrap();
    let doc = s.document();
    assert_eq!(doc.title, "Urlaub");
    let names: Vec<&str> = doc.sheets.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["Reise", "Blatt 2"]);
    assert_eq!(doc.sheets[0].nodes.len(), 2);
    assert!(doc.sheets[0].nodes.values().any(|n| n.task.is_some()));
    assert!(s.state().dirty, "an imported document is unsaved");

    let itmz = archive(
        "Ideen.itmz",
        "mapdata.xml",
        r#"<iThoughts><topics><topic text="Ideen"><topic text="Eins"/></topic></topics></iThoughts>"#,
    );
    let s = Session::import(&itmz, "Blatt 1").unwrap();
    assert_eq!(s.document().sheets[0].name, "Blatt 1");
    assert_eq!(s.document().sheets[0].nodes.len(), 2);

    // The extension decides: an iThoughts archive is no MindManager file.
    let wrong = dir.path().join("Ideen.mmap");
    std::fs::copy(&itmz, &wrong).unwrap();
    let e = Session::import(&wrong, "Blatt 1").err().unwrap();
    assert_eq!(e.code, "import_failed");
}

/// A branch becomes a BPMN process on a new sheet right after the map, the
/// branch links to it, and one undo takes both back.
#[test]
fn a_branch_becomes_a_process_in_one_undoable_step() {
    let mut s = session();
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    for (i, text) in ["Prüfen", "Freigeben"].iter().enumerate() {
        let cmd = json!({ "type": "add_node", "sheet": sheet, "node": NodeId::new(), "parent": root, "index": i, "text": text, "position": Point::new(200.0, 0.0) });
        dispatch(&mut s, "execute", json!({ "command": cmd })).unwrap();
    }
    let before = s.state().document;
    let st = dispatch(
        &mut s,
        "convert_branch",
        json!({ "sheet": sheet, "node": root, "to": "bpmn", "locale": "de" }),
    )
    .unwrap();
    assert_eq!(st.document.sheets.len(), 2);
    let made = &st.document.sheets[1];
    assert_eq!(made.name, "Zentrales Thema");
    assert_eq!(made.kind, mindmap_core::SheetKind::Bpmn);
    let mut texts: Vec<&str> = made.nodes.values().map(|n| n.text.as_str()).collect();
    texts.sort();
    assert_eq!(texts, ["Ende", "Freigeben", "Prüfen", "Start"]);
    let links = &st.document.sheets[0].nodes[&root].links;
    assert!(
        matches!(links.last().map(|l| &l.target), Some(mindmap_core::LinkTarget::Sheet { sheet }) if *sheet == made.id)
    );
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document, before);

    // ArchiMate as well; a topic without subtopics is refused with a reason.
    let st = dispatch(
        &mut s,
        "convert_branch",
        json!({ "sheet": sheet, "node": root, "to": "archimate" }),
    )
    .unwrap();
    assert_eq!(
        st.document.sheets[1].kind,
        mindmap_core::SheetKind::Archimate
    );
    let leaf = *st.document.sheets[0].nodes[&root].children.first().unwrap();
    let e = dispatch(
        &mut s,
        "convert_branch",
        json!({ "sheet": sheet, "node": leaf, "to": "bpmn" }),
    )
    .err()
    .unwrap();
    assert_eq!(e.code, "convert_empty");
}

/// Saving keeps states for the time machine; a state can be viewed and
/// restored, and the restore can be undone.
#[test]
fn time_machine_shows_and_restores_earlier_states() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("t.mindmap");
    let mut s = session();
    add_child(&mut s);
    dispatch(&mut s, "save", json!({ "path": path })).unwrap();
    let saved = s.state().document;
    add_child(&mut s);
    add_child(&mut s);
    let now = s.state().document;
    let tl = mindmap_session::dispatch(&mut s, "timeline", json!(null)).unwrap();
    assert_eq!(tl["versions"].as_array().unwrap().len(), 1);
    assert_eq!(tl["steps"].as_array().unwrap().len(), 3);
    assert!(
        tl["versions"][0]["saved_at"]
            .as_str()
            .unwrap()
            .ends_with('Z')
    );
    let view = mindmap_session::dispatch(&mut s, "timeline_view", json!({ "back": 2 })).unwrap();
    let back2: mindmap_core::Document = serde_json::from_value(view["document"].clone()).unwrap();
    assert_eq!(back2, saved);
    assert!(view["resolved"].is_object());
    assert_eq!(s.state().document, now, "looking back changes nothing");
    let st = dispatch(&mut s, "timeline_restore", json!({ "version": 0 })).unwrap();
    assert_eq!(st.document, saved);
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document, now);
    // Saved states survive closing the file.
    dispatch(&mut s, "save", json!({ "path": path })).unwrap();
    let mut reopened = Session::open(&path).unwrap();
    let tl = mindmap_session::dispatch(&mut reopened, "timeline", json!(null)).unwrap();
    assert_eq!(tl["versions"].as_array().unwrap().len(), 2);
}

/// Drawn boxes and an arrow become topics and a connection; one undo brings
/// the drawing back; strokes that are no shape are refused with a reason.
#[test]
fn a_sketch_becomes_topics_and_connections() {
    let mut s = session();
    let sheet = s.state().document.sheets[0].id;
    let mut ids = Vec::new();
    let mut add = |s: &mut Session, pts: Vec<(f64, f64)>| {
        let id = mindmap_core::StrokeId::new();
        let (ox, oy) = pts[0];
        let flat: Vec<f64> = pts
            .iter()
            .flat_map(|(x, y)| [x - ox, y - oy, 0.5])
            .collect();
        let stroke = json!({ "id": id, "tool": "fineliner", "color": "#222222", "width": 2.0, "opacity": 1.0, "origin": Point::new(ox, oy), "points": flat });
        let cmd = json!({ "type": "add_stroke", "sheet": sheet, "index": 0, "stroke": stroke });
        dispatch(s, "execute", json!({ "command": cmd })).unwrap();
        ids.push(id);
    };
    let rect = |x: f64, y: f64| -> Vec<(f64, f64)> {
        let c = [
            (x, y),
            (x + 120.0, y),
            (x + 120.0, y + 60.0),
            (x, y + 60.0),
            (x, y),
        ];
        c.windows(2)
            .flat_map(|w| {
                (0..20).map(move |i| {
                    let t = i as f64 / 20.0;
                    (
                        w[0].0 + (w[1].0 - w[0].0) * t,
                        w[0].1 + (w[1].1 - w[0].1) * t,
                    )
                })
            })
            .collect()
    };
    add(&mut s, rect(400.0, 400.0));
    add(&mut s, rect(700.0, 400.0));
    add(
        &mut s,
        (0..20).map(|i| (525.0 + i as f64 * 8.5, 430.0)).collect(),
    );
    let before = s.state().document;
    let st = dispatch(
        &mut s,
        "sketch_to_structure",
        json!({ "sheet": sheet, "strokes": ids, "locale": "de" }),
    )
    .unwrap();
    let sh = &st.document.sheets[0];
    assert_eq!(sh.strokes.len(), 0);
    assert_eq!(sh.edges.len(), 1);
    assert!(sh.nodes.values().any(|n| n.text == "Thema 2"));
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document, before);
    let line = ids[2];
    let e = dispatch(
        &mut s,
        "sketch_to_structure",
        json!({ "sheet": sheet, "strokes": [line] }),
    )
    .err()
    .unwrap();
    assert_eq!(e.code, "sketch_empty");
}

/// A presentation with the map as a picture on the title slide.
#[test]
fn exports_a_presentation_with_the_map_as_picture() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = session();
    let sheet = s.state().document.sheets[0].id;
    add_child(&mut s);
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="#ffeecc"/></svg>"##;
    let path = dir.path().join("Karte.pptx");
    mindmap_session::dispatch(
        &mut s,
        "export",
        json!({ "format": "pptx", "path": path, "sheets": [sheet], "pages": [svg], "locale": "de",
            "content": { "notes": true, "attachments": true, "tasks": true, "people": true, "links": true, "tags": true, "collapsed": true } }),
    )
    .unwrap();
    let bytes = std::fs::read(&path).unwrap();
    assert_eq!(&bytes[..2], b"PK");
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let names: Vec<String> = zip.file_names().map(|n| n.unwrap().to_string()).collect();
    assert!(names.contains(&"ppt/media/map1.png".to_string()));
    assert!(
        names.contains(&"ppt/slides/slide2.xml".to_string()),
        "title slide plus the branch"
    );
    let mut pic = Vec::new();
    std::io::Read::read_to_end(&mut zip.by_name("ppt/media/map1.png").unwrap(), &mut pic).unwrap();
    // Drawn at twice the size.
    assert_eq!(u32::from_be_bytes(pic[16..20].try_into().unwrap()), 600);
}

/// Straightening a held stroke is a question to the core that changes nothing.
#[test]
fn straightening_answers_without_changing_the_document() {
    let mut s = session();
    let before = s.state().document;
    let wobbly: Vec<f64> = (0..20)
        .flat_map(|i| [f64::from(i) * 10.0, f64::from(i % 2) * 2.0, 0.5])
        .collect();
    let r = mindmap_session::dispatch(&mut s, "straighten", json!({ "points": wobbly })).unwrap();
    let pts = r["points"].as_array().unwrap();
    assert!(pts.len() >= 6);
    let curve: Vec<f64> = (0..30)
        .flat_map(|i| [f64::from(i) * 5.0, (f64::from(i) / 4.0).sin() * 50.0, 0.5])
        .collect();
    let r = mindmap_session::dispatch(&mut s, "straighten", json!({ "points": curve })).unwrap();
    assert!(r["points"].is_null());
    assert_eq!(s.state().document, before);
}

/// A page is placed by the core; a handwritten note is a new sheet with a page,
/// linked from the topic; one undo removes it again.
#[test]
fn pages_and_handwritten_notes() {
    let mut s = session();
    let st = s.state();
    let sheet = st.document.sheets[0].id;
    let root = st.document.sheets[0].roots[0];
    let page = NodeId::new();
    let st = dispatch(&mut s, "add_page", json!({ "sheet": sheet, "node": page, "position": Point::new(600.0, 0.0), "lines": "dotted" })).unwrap();
    let made = &st.document.sheets[0].nodes[&page];
    assert_eq!(made.page.unwrap().lines, mindmap_core::PageLines::Dotted);
    assert_eq!(made.position, Point::new(600.0, 0.0));

    let before = s.state().document;
    let st = dispatch(
        &mut s,
        "handwritten_note",
        json!({ "sheet": sheet, "node": root, "locale": "de" }),
    )
    .unwrap();
    assert_eq!(st.document.sheets.len(), 2);
    let note = &st.document.sheets[1];
    assert_eq!(note.name, "Notiz: Zentrales Thema");
    assert_eq!(note.nodes.values().filter(|n| n.page.is_some()).count(), 1);
    assert!(matches!(
        st.document.sheets[0].nodes[&root].links.last().map(|l| &l.target),
        Some(mindmap_core::LinkTarget::Sheet { sheet }) if *sheet == note.id
    ));
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document, before);
}

/// An ETVX step is inserted as one undo step; a chained step takes the
/// predecessor's outputs as its inputs and is joined exit → entry.
#[test]
fn etvx_steps_are_inserted_and_chained() {
    let mut s = session();
    let sheet = s.state().document.sheets[0].id;
    let st = dispatch(
        &mut s,
        "insert_etvx_step",
        json!({ "sheet": sheet, "position": Point::new(0.0, 400.0), "locale": "de" }),
    )
    .unwrap();
    let sh = &st.document.sheets[0];
    assert_eq!(sh.frames.len(), 1);
    let kind = |n: &mindmap_core::Node| n.kind.clone().unwrap_or_default();
    let exit = sh
        .nodes
        .values()
        .find(|n| kind(n) == "etvx.exit")
        .unwrap()
        .id;
    // Fill an output of the first step, then chain the second one.
    let mut table = sh.nodes[&exit].table.clone().unwrap();
    table.rows[1][1] = "Freigegebener Auftrag".into();
    dispatch(
        &mut s,
        "execute",
        json!({ "command": { "type": "set_table", "sheet": sheet, "node": exit, "table": table } }),
    )
    .unwrap();
    let before = s.state().document;
    let st = dispatch(&mut s, "insert_etvx_step", json!({ "sheet": sheet, "position": Point::new(2200.0, 400.0), "after": exit, "locale": "de" })).unwrap();
    let sh = &st.document.sheets[0];
    assert_eq!(sh.frames.len(), 2);
    let headers: Vec<String> = sh
        .nodes
        .values()
        .filter(|n| kind(n) == "etvx.header")
        .map(|n| n.table.as_ref().unwrap().rows[1][1].clone())
        .collect();
    assert!(
        headers.contains(&"P-01".to_string()) && headers.contains(&"P-02".to_string()),
        "{headers:?}"
    );
    let handover = sh
        .edges
        .values()
        .find(|e| e.source == exit)
        .expect("joined");
    let entry = &sh.nodes[&handover.target];
    assert_eq!(kind(entry), "etvx.entry");
    assert_eq!(
        entry.table.as_ref().unwrap().rows[1][1],
        "Freigegebener Auftrag"
    );
    let st = dispatch(&mut s, "undo", json!(null)).unwrap();
    assert_eq!(st.document, before);
    // A template sheet goes right after the current one.
    let st = dispatch(
        &mut s,
        "add_template_sheet",
        json!({ "sheet": sheet, "kind": "sipoc_etvx", "locale": "de" }),
    )
    .unwrap();
    assert_eq!(st.document.sheets[1].name, "Prozess-Template");
    let st = dispatch(
        &mut s,
        "add_template_sheet",
        json!({ "sheet": sheet, "kind": "kanban", "locale": "de" }),
    )
    .unwrap();
    let board = &st.document.sheets[1];
    assert_eq!(board.name, "Kanban-Board");
    assert_eq!(
        board
            .nodes
            .values()
            .filter(|n| n.column_status.is_some())
            .count(),
        4
    );
}
