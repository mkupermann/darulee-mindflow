use std::fs;
use std::io::Write;

use mindmap_session::project::{self, ProjectError};
use mindmap_session::{Session, dispatch};
use serde_json::json;

fn session() -> Session {
    Session::new_document("Doc", "Sheet 1", "Root")
}

#[test]
fn a_folder_becomes_a_project_and_lists_its_maps_and_notes() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Kundenprojekt");
    assert!(project::list(&root).unwrap_or(None).is_none());

    let info = project::open(&root).unwrap();
    assert_eq!(info.name, "Kundenprojekt");
    assert!(info.maps.is_empty());
    assert!(root.join(".darulee/project.json").is_file());

    fs::write(root.join("Plan.mindmap"), b"x").unwrap();
    fs::create_dir_all(root.join("Notizen")).unwrap();
    fs::write(root.join("Notizen/Ziele.md"), "# Ziele").unwrap();
    fs::create_dir_all(root.join("Teil")).unwrap();
    fs::write(root.join("Teil/Prozess.mindmap"), b"y").unwrap();
    // Hidden folders are not part of the project.
    fs::create_dir_all(root.join(".git")).unwrap();
    fs::write(root.join(".git/alt.mindmap"), b"z").unwrap();

    let info = project::open(&root).unwrap();
    assert_eq!(info.maps, ["Plan.mindmap", "Teil/Prozess.mindmap"]);
    assert_eq!(info.notes, 1);

    // Opening again keeps the name that was given.
    project::rename(&root, "  Angebot 2027 ").unwrap();
    assert_eq!(project::open(&root).unwrap().name, "Angebot 2027");
}

#[test]
fn packing_and_unpacking_gives_the_same_project() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Projekt");
    project::open(&root).unwrap();
    project::rename(&root, "Mein Projekt").unwrap();
    fs::write(root.join("Plan.mindmap"), b"map bytes").unwrap();
    fs::create_dir_all(root.join("Notizen")).unwrap();
    fs::write(
        root.join("Notizen/Ziele.md"),
        "Mehr [[Umsatz]] mit Umlauten: äöüß",
    )
    .unwrap();
    fs::write(root.join("Skizze.png"), [0u8, 159, 146, 150]).unwrap();

    // The packed file may lie inside the project; it does not swallow itself or older packs.
    let packed = root.join("Projekt.mindproject");
    assert_eq!(project::pack(&root, &packed).unwrap(), 4);
    assert_eq!(project::pack(&root, &packed).unwrap(), 4);

    let copy = dir.path().join("Kopie");
    let info = project::unpack(&packed, &copy).unwrap();
    assert_eq!(info.name, "Mein Projekt");
    assert_eq!(info.maps, ["Plan.mindmap"]);
    assert_eq!(info.notes, 1);
    assert_eq!(fs::read(copy.join("Plan.mindmap")).unwrap(), b"map bytes");
    assert_eq!(
        fs::read_to_string(copy.join("Notizen/Ziele.md")).unwrap(),
        "Mehr [[Umsatz]] mit Umlauten: äöüß"
    );
    assert_eq!(
        fs::read(copy.join("Skizze.png")).unwrap(),
        [0u8, 159, 146, 150]
    );

    // Unpacking never writes into a folder that already has content.
    assert!(matches!(
        project::unpack(&packed, &copy),
        Err(ProjectError::FolderNotEmpty(_))
    ));
}

#[test]
fn files_that_are_no_project_or_try_to_leave_the_folder_are_refused() {
    let dir = tempfile::tempdir().unwrap();
    let zip_with = |name: &str, entries: &[&str]| {
        let path = dir.path().join(name);
        let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
        for e in entries {
            zip.start_file(*e, zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(b"{\"version\":1,\"name\":\"x\"}").unwrap();
        }
        zip.finish().unwrap();
        path
    };
    let plain = zip_with("plain.mindproject", &["Plan.mindmap"]);
    assert!(matches!(
        project::unpack(&plain, &dir.path().join("a")),
        Err(ProjectError::NotAProject)
    ));
    let evil = zip_with(
        "evil.mindproject",
        &[".darulee/project.json", "../draussen.txt"],
    );
    assert!(matches!(
        project::unpack(&evil, &dir.path().join("b")),
        Err(ProjectError::UnsafePath(_))
    ));
    assert!(!dir.path().join("draussen.txt").exists());
    assert!(
        !dir.path().join("b").exists(),
        "nothing is written before all paths are checked"
    );

    // Not a ZIP at all: an error, not a panic.
    let junk = dir.path().join("junk.mindproject");
    fs::write(&junk, b"not a zip").unwrap();
    assert!(project::unpack(&junk, &dir.path().join("c")).is_err());
    // Packing something that is not a project is refused.
    assert!(matches!(
        project::pack(dir.path(), &dir.path().join("x.mindproject")),
        Err(ProjectError::NotAProject)
    ));
}

#[test]
fn the_json_entry_point_opens_packs_and_unpacks() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("P");
    let mut s = session();
    assert!(dispatch(&mut s, "project_state", json!(null)).unwrap()["project"].is_null());

    let st = dispatch(&mut s, "project_open", json!({ "path": root })).unwrap();
    assert_eq!(st["project"]["name"], "P");
    // The project's notes are the note folder.
    let notes = dispatch(&mut s, "vault_list", json!(null)).unwrap();
    assert_eq!(notes["path"], json!(root.display().to_string()));
    dispatch(
        &mut s,
        "vault_create",
        json!({ "name": "Ziele", "content": "Text" }),
    )
    .unwrap();
    // A map saved into the folder shows up in the project.
    dispatch(&mut s, "save", json!({ "path": root.join("Plan.mindmap") })).unwrap();
    let st = dispatch(&mut s, "project_state", json!(null)).unwrap();
    assert_eq!(st["project"]["maps"], json!(["Plan.mindmap"]));
    assert_eq!(st["project"]["notes"], 1);

    let packed = dir.path().join("P.mindproject");
    let done = dispatch(&mut s, "project_pack", json!({ "path": packed })).unwrap();
    assert_eq!(done["files"], 3);
    let copy = dir.path().join("Q");
    let st = dispatch(
        &mut s,
        "project_unpack",
        json!({ "path": packed, "to": copy }),
    )
    .unwrap();
    assert_eq!(st["project"]["maps"], json!(["Plan.mindmap"]));
    assert_eq!(st["project"]["path"], json!(copy.display().to_string()));
    // The unpacked map opens.
    dispatch(&mut s, "open", json!({ "path": copy.join("Plan.mindmap") })).unwrap();

    // The project stays open when another document replaces the current one.
    dispatch(
        &mut s,
        "new_document",
        json!({ "title": "", "sheet_name": "S", "root_text": "x", "template": "blank", "locale": "de" }),
    )
    .unwrap();
    let st = dispatch(&mut s, "project_state", json!(null)).unwrap();
    assert_eq!(st["project"]["path"], json!(copy.display().to_string()));
    dispatch(&mut s, "open", json!({ "path": copy.join("Plan.mindmap") })).unwrap();
    assert!(!dispatch(&mut s, "project_state", json!(null)).unwrap()["project"].is_null());

    let err = dispatch(
        &mut s,
        "project_unpack",
        json!({ "path": packed, "to": copy }),
    )
    .unwrap_err();
    assert_eq!(err.code, "project_failed");
    dispatch(&mut s, "project_close", json!(null)).unwrap();
    assert_eq!(
        dispatch(&mut s, "project_pack", json!({ "path": packed }))
            .unwrap_err()
            .code,
        "no_project"
    );
}
