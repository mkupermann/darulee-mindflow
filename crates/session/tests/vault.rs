use mindmap_session::vault::{Vault, retarget_links, wikilinks};
use mindmap_session::{Session, dispatch};
use serde_json::json;

#[test]
fn links_are_found_and_retargeted() {
    assert_eq!(
        wikilinks("a [[Ziel]] b [[Ordner/Plan|der Plan]] [[Ziel#Teil]] [[ ]] [[offen"),
        ["Ziel", "Ordner/Plan", "Ziel"]
    );
    // Embedded files are no links to notes; an embedded note is.
    assert_eq!(
        wikilinks("![[Skizze.ink.svg]] ![[Bild.png]] ![[Notiz]] [[Version 1.2]]"),
        ["Notiz", "Version 1.2"]
    );
    assert_eq!(
        retarget_links(
            "[[Ziel]] [[ziel|so]] [[Ziel#Teil]] [[Zielgruppe]] [[A/Ziel]]",
            "A/Ziel",
            "B/Vision"
        ),
        "[[Vision]] [[Vision|so]] [[Vision#Teil]] [[Zielgruppe]] [[B/Vision]]"
    );
}

#[test]
fn notes_are_files_with_backlinks_search_and_rename() {
    let dir = tempfile::tempdir().unwrap();
    let v = Vault::open(dir.path()).unwrap();
    v.create(
        "Strategie",
        "Unsere [[Ziele]] und [[Kunden/Mittelstand|der Mittelstand]].",
    )
    .unwrap();
    v.create("Ziele", "- Umsatz\n- zurück zur [[Strategie]]")
        .unwrap();
    v.create("Kunden/Mittelstand", "Fertigung und Handel")
        .unwrap();
    std::fs::create_dir_all(dir.path().join(".obsidian")).unwrap();
    std::fs::write(dir.path().join(".obsidian/intern.md"), "x").unwrap();
    assert_eq!(
        v.list().iter().map(|n| n.name.as_str()).collect::<Vec<_>>(),
        ["Kunden/Mittelstand", "Strategie", "Ziele"]
    );
    assert_eq!(
        std::fs::read_to_string(dir.path().join("Kunden/Mittelstand.md")).unwrap(),
        "Fertigung und Handel"
    );
    assert_eq!(
        v.resolve("mittelstand").as_deref(),
        Some("Kunden/Mittelstand")
    );
    let back = v.backlinks("Kunden/Mittelstand");
    assert_eq!((back.len(), back[0].note.as_str()), (1, "Strategie"));
    assert_eq!(
        v.search("umsatz")
            .iter()
            .map(|h| h.note.as_str())
            .collect::<Vec<_>>(),
        ["Ziele"]
    );
    assert!(v.create("Ziele", "").is_err());
    for bad in ["../x", "/etc/x", "a/../b", ".versteckt", "a|b", ""] {
        assert!(v.write(bad, "x").is_err(), "{bad}");
    }

    assert_eq!(
        v.rename("Ziele", "Planung/Ziele 2027").unwrap(),
        ["Strategie"]
    );
    assert!(
        v.read("Strategie")
            .unwrap()
            .starts_with("Unsere [[Ziele 2027]] und")
    );
    assert!(v.read("Ziele").is_err() && v.read("Planung/Ziele 2027").is_ok());
    assert!(v.rename("Strategie", "Kunden/Mittelstand").is_err());
}

#[test]
fn topics_link_to_notes_and_maps_bundle_them() {
    let dir = tempfile::tempdir().unwrap();
    let vault = dir.path().join("vault");
    let mut s = Session::new_document("", "Blatt", "Projekt");
    let listed = dispatch(&mut s, "vault_open", json!({ "path": vault })).unwrap();
    assert_eq!(listed["notes"], json!([]));
    assert!(dispatch(&mut s, "vault_read", json!({ "name": "Neu" })).unwrap()["exists"] == false);
    dispatch(
        &mut s,
        "vault_write",
        json!({ "name": "Strategie", "content": "Siehe [[Ziele]] und [[Risiken]]." }),
    )
    .unwrap();
    dispatch(
        &mut s,
        "vault_write",
        json!({ "name": "Ziele", "content": "Mehr [[Umsatz]]" }),
    )
    .unwrap();
    dispatch(
        &mut s,
        "vault_write",
        json!({ "name": "Umsatz", "content": "1 Mio, siehe [[Strategie]]" }),
    )
    .unwrap();
    let read = dispatch(&mut s, "vault_read", json!({ "name": "ziele" })).unwrap();
    assert_eq!(read["name"], "Ziele");
    assert_eq!(read["backlinks"][0]["note"], "Strategie");
    assert_eq!(
        read["links"][0],
        json!({ "target": "Umsatz", "note": "Umsatz" })
    );

    // A map from a note: the note, what it links to, and their links; missing notes are left out.
    let st = dispatch(&mut s, "vault_map", json!({ "name": "Strategie" })).unwrap();
    let sheet = &st["document"]["sheets"][1];
    assert_eq!(sheet["name"], "Strategie");
    let texts: Vec<(String, String)> = sheet["nodes"]
        .as_object()
        .unwrap()
        .values()
        .map(|n| {
            (
                n["text"].as_str().unwrap().to_string(),
                n["note_ref"].as_str().unwrap().to_string(),
            )
        })
        .collect();
    assert_eq!(texts.len(), 3, "{texts:?}");
    assert!(texts.contains(&("Umsatz".into(), "Umsatz".into())));

    // Renaming follows into the open document, as one undo step.
    let st = dispatch(
        &mut s,
        "vault_rename",
        json!({ "name": "Umsatz", "to": "Zahlen/Umsatz" }),
    )
    .unwrap();
    assert!(
        st["document"]["sheets"][1]["nodes"]
            .as_object()
            .unwrap()
            .values()
            .any(|n| n["note_ref"] == "Zahlen/Umsatz")
    );
    assert_eq!(
        std::fs::read_to_string(vault.join("Ziele.md")).unwrap(),
        "Mehr [[Umsatz]]",
        "short links still resolve and stay"
    );

    // A branch becomes notes.
    let sheet0 = st["document"]["sheets"][0]["id"].clone();
    let root = st["document"]["sheets"][0]["roots"][0].clone();
    let child = mindmap_core::NodeId::new();
    dispatch(&mut s, "execute", json!({ "command": { "type": "batch", "commands": [
        { "type": "add_node", "sheet": sheet0, "node": child, "parent": root, "index": 0, "text": "Phase 1: Start/Plan", "position": { "x": 0, "y": 0 } },
        { "type": "set_note", "sheet": sheet0, "node": child, "note": "Kickoff im Januar" },
    ] } })).unwrap();
    let st = dispatch(
        &mut s,
        "vault_from_branch",
        json!({ "sheet": sheet0, "node": root, "folder": "Projekt" }),
    )
    .unwrap();
    let nodes = &st["document"]["sheets"][0]["nodes"];
    assert_eq!(
        nodes[child.0.to_string()]["note_ref"],
        "Projekt/Phase 1 Start Plan"
    );
    assert_eq!(nodes[child.0.to_string()]["note"], "");
    assert_eq!(
        std::fs::read_to_string(vault.join("Projekt/Phase 1 Start Plan.md")).unwrap(),
        "Kickoff im Januar"
    );
    assert_eq!(
        std::fs::read_to_string(vault.join("Projekt/Projekt.md")).unwrap(),
        "- [[Projekt/Phase 1 Start Plan]]\n"
    );

    // One file to pass on: the note texts are inside, the references gone.
    let single = dir.path().join("weitergeben.mindmap");
    dispatch(&mut s, "save_bundled", json!({ "path": single })).unwrap();
    let mut copy = Session::open(&single).unwrap();
    let st = dispatch(&mut copy, "state", json!(null)).unwrap();
    let n = &st["document"]["sheets"][0]["nodes"][child.0.to_string()];
    assert_eq!(
        (n["note"].as_str().unwrap(), n["note_ref"].is_null()),
        ("Kickoff im Januar", true)
    );
    assert!(dispatch(&mut copy, "vault_list", json!(null)).unwrap()["path"].is_null());
    assert!(dispatch(&mut copy, "vault_read", json!({ "name": "x" })).is_err());
}

/// A handwritten note keeps its picture beside the note; names that would
/// leave the folder and things that are no SVG are refused.
#[test]
fn handwriting_pictures_sit_beside_their_note() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = Session::new_document("", "Blatt", "Projekt");
    dispatch(&mut s, "vault_open", json!({ "path": dir.path() })).unwrap();
    let r = dispatch(&mut s, "vault_ink_read", json!({ "name": "Ordner/Skizze" })).unwrap();
    assert!(r["svg"].is_null(), "no picture yet");
    let svg = r#"<svg xmlns="http://www.w3.org/2000/svg"><path d="M0,0L1,1"/></svg>"#;
    dispatch(
        &mut s,
        "vault_ink_write",
        json!({ "name": "Ordner/Skizze", "content": svg }),
    )
    .unwrap();
    assert!(dir.path().join("Ordner/Skizze.ink.svg").exists());
    let r = dispatch(&mut s, "vault_ink_read", json!({ "name": "Ordner/Skizze" })).unwrap();
    assert_eq!(r["svg"], svg);
    // The picture is not a note of its own.
    let list = dispatch(&mut s, "vault_list", json!(null)).unwrap();
    assert_eq!(list["notes"].as_array().unwrap().len(), 0);
    for (name, content) in [("../draussen", svg), ("Gut", "<html>nein</html>")] {
        assert!(
            dispatch(
                &mut s,
                "vault_ink_write",
                json!({ "name": name, "content": content })
            )
            .is_err()
        );
    }
    let _ = Vault::open(dir.path()).unwrap();
}

#[test]
fn the_listing_names_every_folder_also_empty_ones() {
    let dir = tempfile::tempdir().unwrap();
    for folder in ["Projekte/Angebot", "Leer", ".obsidian", "Projekte/.git"] {
        std::fs::create_dir_all(dir.path().join(folder)).unwrap();
    }
    std::fs::write(dir.path().join("Projekte/Angebot/Preis.md"), "x").unwrap();
    std::fs::write(dir.path().join("Start.md"), "x").unwrap();
    let mut s = Session::new_document("", "Blatt", "Thema");
    let list = dispatch(
        &mut s,
        "vault_open",
        json!({ "path": dir.path().to_str().unwrap() }),
    )
    .unwrap();
    // Sorted, with `/`, without hidden folders.
    assert_eq!(
        list["folders"],
        json!(["Leer", "Projekte", "Projekte/Angebot"])
    );
    let names: Vec<&str> = list["notes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Projekte/Angebot/Preis", "Start"]);
    let closed = dispatch(&mut s, "vault_close", json!(null)).unwrap();
    assert_eq!(closed["folders"], json!([]));
}

fn vault_session(dir: &std::path::Path) -> Session {
    let mut s = Session::new_document("", "Blatt", "Thema");
    dispatch(
        &mut s,
        "vault_open",
        json!({ "path": dir.to_str().unwrap() }),
    )
    .unwrap();
    s
}

#[test]
fn folders_are_created_renamed_moved_and_deleted() {
    let dir = tempfile::tempdir().unwrap();
    let v = Vault::open(dir.path()).unwrap();
    v.create_folder("Projekte/Angebot").unwrap();
    assert!(dir.path().join("Projekte/Angebot").is_dir());
    assert!(v.create_folder("Projekte/Angebot").is_err());
    for bad in ["", "../raus", "/abs", "a//b", ".versteckt", "a/..", "a:b"] {
        assert!(v.create_folder(bad).is_err(), "{bad:?} must be rejected");
    }

    v.create("Projekte/Angebot/Preis", "x").unwrap();
    v.create("Projekte/Angebot/Tief/Detail", "siehe [[Preis]]")
        .unwrap();
    v.create("Start", "[[Projekte/Angebot/Preis]] und [[Preis|der Preis]] und [[Projekte/Angebot/Tief/Detail#Teil]]").unwrap();
    v.write_ink("Projekte/Angebot/Preis", "<svg></svg>")
        .unwrap();
    std::fs::write(dir.path().join("Projekte/Angebot/Bild.png"), b"png").unwrap();

    // Moving a folder takes everything along and keeps links with a path right.
    let moved = v
        .rename_folder("Projekte/Angebot", "Archiv/Angebot 2026")
        .unwrap();
    assert_eq!(
        moved,
        [
            (
                "Projekte/Angebot/Preis".to_string(),
                "Archiv/Angebot 2026/Preis".to_string()
            ),
            (
                "Projekte/Angebot/Tief/Detail".to_string(),
                "Archiv/Angebot 2026/Tief/Detail".to_string()
            ),
        ]
    );
    assert!(!dir.path().join("Projekte/Angebot").exists());
    assert!(dir.path().join("Archiv/Angebot 2026/Bild.png").exists());
    assert!(
        dir.path()
            .join("Archiv/Angebot 2026/Preis.ink.svg")
            .exists()
    );
    assert_eq!(
        v.read("Start").unwrap(),
        "[[Archiv/Angebot 2026/Preis]] und [[Preis|der Preis]] und [[Archiv/Angebot 2026/Tief/Detail#Teil]]"
    );
    assert_eq!(
        v.read("Archiv/Angebot 2026/Tief/Detail").unwrap(),
        "siehe [[Preis]]"
    );

    // Not into itself, not onto an existing folder, not a missing one.
    assert!(v.rename_folder("Archiv", "Archiv/Innen").is_err());
    assert!(v.rename_folder("Archiv", "Projekte").is_err());
    assert!(v.rename_folder("Fehlt", "Neu").is_err());
    // A change of case only is a rename.
    v.rename_folder("Projekte", "projekte").unwrap();

    // What a folder holds, hidden files included, so nothing is deleted unseen.
    std::fs::write(dir.path().join("Archiv/.DS_Store"), b"x").unwrap();
    std::fs::write(dir.path().join("Archiv/Plan.mindmap"), b"x").unwrap();
    assert_eq!(v.folder_contents("Archiv").unwrap(), (2, 4));
    v.delete_folder("Archiv").unwrap();
    assert!(!dir.path().join("Archiv").exists());
    assert!(v.delete_folder("Archiv").is_err());
    assert!(v.delete_folder("").is_err());
    assert!(dir.path().join("Start.md").exists());
}

#[test]
fn a_moved_note_takes_its_handwriting_along() {
    let dir = tempfile::tempdir().unwrap();
    let v = Vault::open(dir.path()).unwrap();
    v.create("Skizze", "Text\n\n![[Skizze.ink.svg]]\n").unwrap();
    v.write_ink("Skizze", "<svg></svg>").unwrap();
    v.rename("Skizze", "Ordner/Entwurf").unwrap();
    assert!(!dir.path().join("Skizze.ink.svg").exists());
    assert_eq!(
        v.read_ink("Ordner/Entwurf").unwrap().as_deref(),
        Some("<svg></svg>")
    );
    assert_eq!(
        v.read("Ordner/Entwurf").unwrap(),
        "Text\n\n![[Entwurf.ink.svg]]\n"
    );
}

#[test]
fn other_files_are_listed_by_kind_and_found_safely() {
    let dir = tempfile::tempdir().unwrap();
    let v = Vault::open(dir.path()).unwrap();
    std::fs::create_dir_all(dir.path().join("Ordner/.git")).unwrap();
    for f in [
        "Ordner/Brief.TXT",
        "Ordner/Vertrag.pdf",
        "Ordner/Foto.jpeg",
        "Ordner/Film.mp4",
        "Ordner/Ton.mp3",
        "Ordner/Notiz.md",
        "Ordner/Notiz.ink.svg",
        "Ordner/Programm.exe",
        "Ordner/.versteckt.txt",
        "Ordner/.git/x.txt",
        "Plan.mindmap",
        "Logo.svg",
    ] {
        std::fs::write(dir.path().join(f), b"abc").unwrap();
    }
    let files: Vec<(String, String, u64)> = v
        .files()
        .into_iter()
        .map(|f| (f.name, f.kind, f.size))
        .collect();
    let want = [
        ("Logo.svg", "image"),
        ("Ordner/Brief.TXT", "text"),
        ("Ordner/Film.mp4", "video"),
        ("Ordner/Foto.jpeg", "image"),
        ("Ordner/Ton.mp3", "audio"),
        ("Ordner/Vertrag.pdf", "pdf"),
    ]
    .map(|(n, k)| (n.to_string(), k.to_string(), 3));
    assert_eq!(files, want);

    assert_eq!(
        v.file_path("Ordner/Film.mp4").unwrap(),
        dir.path().join("Ordner/Film.mp4")
    );
    for bad in [
        "../x.txt",
        "Ordner/../../x.txt",
        "/etc/hosts",
        "Ordner/Programm.exe",
        "Ordner/.versteckt.txt",
        "Ordner/Notiz.md",
        "Fehlt.txt",
    ] {
        assert!(v.file_path(bad).is_none(), "{bad:?} must not be served");
    }
}

#[test]
fn folder_calls_reach_notes_document_and_listing() {
    let dir = tempfile::tempdir().unwrap();
    let mut s = vault_session(dir.path());
    let made = dispatch(
        &mut s,
        "vault_folder_create",
        json!({ "name": "Kunden/Nord" }),
    )
    .unwrap();
    assert_eq!(made["folders"], json!(["Kunden", "Kunden/Nord"]));
    dispatch(
        &mut s,
        "vault_create",
        json!({ "name": "Kunden/Nord/Meier", "content": "x" }),
    )
    .unwrap();
    std::fs::write(dir.path().join("Kunden/Nord/Vertrag.pdf"), b"%PDF").unwrap();
    let list = dispatch(&mut s, "vault_list", json!(null)).unwrap();
    assert_eq!(list["files"][0]["name"], "Kunden/Nord/Vertrag.pdf");
    assert_eq!(list["files"][0]["kind"], "pdf");

    // A topic that uses a note follows when the folder moves; one undo step.
    let state = dispatch(&mut s, "state", json!(null)).unwrap();
    let sheet = state["document"]["sheets"][0]["id"].clone();
    let root = state["document"]["sheets"][0]["roots"][0].clone();
    dispatch(
        &mut s,
        "execute",
        json!({ "command": { "type": "set_note_ref", "sheet": sheet, "node": root, "note_ref": "Kunden/Nord/Meier" } }),
    )
    .unwrap();
    let after = dispatch(
        &mut s,
        "vault_folder_rename",
        json!({ "name": "Kunden/Nord", "to": "Archiv/Nord" }),
    )
    .unwrap();
    let node = &after["document"]["sheets"][0]["nodes"][root.as_str().unwrap()];
    assert_eq!(node["note_ref"], "Archiv/Nord/Meier");
    assert!(dir.path().join("Archiv/Nord/Meier.md").exists());

    let info = dispatch(&mut s, "vault_folder_info", json!({ "name": "Archiv" })).unwrap();
    assert_eq!(info, json!({ "notes": 1, "files": 1 }));
    let gone = dispatch(&mut s, "vault_folder_delete", json!({ "name": "Archiv" })).unwrap();
    assert_eq!(gone["folders"], json!(["Kunden"]));
    assert_eq!(gone["notes"], json!([]));
    assert!(dispatch(&mut s, "vault_folder_delete", json!({ "name": ".." })).is_err());
}

#[test]
fn the_folder_is_read_once_and_build_output_is_left_out() {
    let dir = tempfile::tempdir().unwrap();
    for folder in [
        "node_modules/pkg",
        "target/doc",
        "Notizen/node_modules",
        "Notizen/Bilder",
    ] {
        std::fs::create_dir_all(dir.path().join(folder)).unwrap();
    }
    // What tools mark as cache (cargo does), and packages of others, hold no notes.
    std::fs::write(
        dir.path().join("target/CACHEDIR.TAG"),
        "Signature: 8a477f597d28d172789f06886806bc55",
    )
    .unwrap();
    for f in [
        "node_modules/pkg/README.md",
        "target/doc/Fremd.md",
        "target/bild.png",
        "Notizen/node_modules/x.md",
    ] {
        std::fs::write(dir.path().join(f), "x").unwrap();
    }
    std::fs::write(dir.path().join("Notizen/A.md"), "[[B]] [[Fehlt]] [[C]]").unwrap();
    std::fs::write(dir.path().join("Notizen/B.md"), "[[A]] und [[Notizen/A]]").unwrap();
    std::fs::write(dir.path().join("C.md"), "[[a]]").unwrap();
    std::fs::write(dir.path().join("Notizen/Bilder/Foto.png"), "x").unwrap();

    let mut s = vault_session(dir.path());
    let list = dispatch(&mut s, "vault_list", json!(null)).unwrap();
    let names: Vec<&str> = list["notes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["C", "Notizen/A", "Notizen/B"]);
    assert_eq!(list["folders"], json!(["Notizen", "Notizen/Bilder"]));
    assert_eq!(list["files"].as_array().unwrap().len(), 1);

    // Reading a note with links and backlinks does not read the folder tree again.
    let before = s.vault().unwrap().scans();
    let a = dispatch(&mut s, "vault_read", json!({ "name": "a" })).unwrap();
    assert_eq!(a["name"], "Notizen/A");
    assert_eq!(
        a["links"],
        json!([
            { "target": "B", "note": "Notizen/B" },
            { "target": "Fehlt", "note": null },
            { "target": "C", "note": "C" },
        ])
    );
    let back: Vec<&str> = a["backlinks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| b["note"].as_str().unwrap())
        .collect();
    assert_eq!(back, ["C", "Notizen/B"]);
    dispatch(&mut s, "vault_search", json!({ "query": "und" })).unwrap();
    assert_eq!(s.vault().unwrap().scans(), before);

    // What the app changes itself is seen at once.
    let v = s.vault().unwrap().clone();
    v.create("Neu", "x").unwrap();
    assert_eq!(v.resolve("neu").as_deref(), Some("Neu"));
    v.rename("Neu", "Notizen/Anders").unwrap();
    assert_eq!(
        (v.resolve("Neu"), v.resolve("Anders").as_deref()),
        (None, Some("Notizen/Anders"))
    );
    v.delete("Notizen/Anders").unwrap();
    assert_eq!(v.resolve("Anders"), None);
    v.create_folder("Leer").unwrap();
    assert!(v.folders().contains(&"Leer".to_string()));
    v.rename_folder("Notizen", "Texte").unwrap();
    assert_eq!(v.resolve("A").as_deref(), Some("Texte/A"));
    v.delete_folder("Texte").unwrap();
    assert_eq!(v.list().len(), 1);

    // What another program changes shows with the next listing.
    std::fs::write(dir.path().join("Extern.md"), "x").unwrap();
    let list = dispatch(&mut s, "vault_list", json!(null)).unwrap();
    assert_eq!(list["notes"].as_array().unwrap().len(), 2);
    assert_eq!(v.resolve("Extern").as_deref(), Some("Extern"));
}
