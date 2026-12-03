use std::io::{Cursor, Write};

use mindmap_core::uuid::Uuid;
use mindmap_core::*;
use mindmap_io::*;
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

fn sample_document() -> Document {
    let s = SheetId(Uuid::from_u128(1));
    let mut doc = Document::new(
        "Projekt «Ü»",
        Sheet::new(s, "Übersicht", SheetKind::Mindmap),
    );
    let (a, b) = (NodeId(Uuid::from_u128(2)), NodeId(Uuid::from_u128(3)));
    for cmd in [
        Command::AddNode {
            sheet: s,
            node: a,
            parent: None,
            index: 0,
            text: "Zentrale Idee".into(),
            position: Point::new(0.1, 1.0 / 3.0),
        },
        Command::AddNode {
            sheet: s,
            node: b,
            parent: Some(a),
            index: 0,
            text: "Ast 🌳".into(),
            position: Point::new(-120.5, 7e-9),
        },
        Command::AddEdge {
            sheet: s,
            edge: Edge::new(EdgeId(Uuid::from_u128(4)), b, a, "zurück"),
        },
        Command::AddSheet {
            sheet: Sheet::new(SheetId(Uuid::from_u128(5)), "Prozess", SheetKind::Bpmn),
            index: 1,
        },
    ] {
        apply(&mut doc, cmd).unwrap();
    }
    doc
}

fn sample_package() -> Package {
    let mut pkg = Package::new(sample_document());
    pkg.add_asset(b"audio bytes".to_vec(), "webm");
    pkg.preview = Some(vec![0x89, b'P', b'N', b'G']);
    pkg
}

fn to_bytes(pkg: &Package) -> Vec<u8> {
    write_package(Cursor::new(Vec::new()), pkg)
        .unwrap()
        .into_inner()
}

fn raw_archive(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, bytes) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

#[test]
fn roundtrip_in_memory() {
    let pkg = sample_package();
    let back = read_package(Cursor::new(to_bytes(&pkg))).unwrap();
    assert_eq!(back, pkg);
}

#[test]
fn identical_assets_are_stored_once() {
    let mut pkg = Package::new(sample_document());
    let a = pkg.add_asset(b"same".to_vec(), ".PNG");
    let b = pkg.add_asset(b"same".to_vec(), "png");
    assert_eq!(a, b);
    assert!(a.ends_with(".png"));
    assert_eq!(pkg.assets.len(), 1);
    assert_ne!(a, asset_name(b"other", "png"));
}

#[test]
fn save_and_open_atomically() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(format!("Doc.{EXTENSION}"));
    let pkg = sample_package();
    save(&path, &pkg).unwrap();
    assert_eq!(open(&path).unwrap(), pkg);

    let mut changed = pkg.clone();
    changed.document.title = "Neu".into();
    save(&path, &changed).unwrap();
    assert_eq!(open(&path).unwrap(), changed);

    let leftovers: Vec<_> = std::fs::read_dir(dir.path()).unwrap().collect();
    assert_eq!(leftovers.len(), 1, "no temporary files remain");
}

#[test]
fn failed_save_keeps_previous_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Doc.mindmap");
    let pkg = sample_package();
    save(&path, &pkg).unwrap();

    let mut broken = pkg.clone();
    broken.assets.insert("../evil".into(), vec![1]);
    assert!(matches!(save(&path, &broken), Err(FileError::BadEntry(_))));
    assert_eq!(open(&path).unwrap(), pkg);
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
}

#[test]
fn damaged_files_give_errors() {
    let json = |s: &str| raw_archive(&[("document.json", s.as_bytes())]);
    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("not a zip", b"hello".to_vec()),
        ("empty", Vec::new()),
        ("no document", raw_archive(&[("other.txt", b"x")])),
        ("bad json", json("{not json")),
        ("no version", json(r#"{"document":{}}"#)),
        ("version 0", json(r#"{"format_version":0,"document":{}}"#)),
        ("too new", json(r#"{"format_version":999,"document":{}}"#)),
        (
            "wrong shape",
            json(r#"{"format_version":1,"document":{"title":5}}"#),
        ),
        (
            "no sheets",
            json(r#"{"format_version":1,"document":{"title":"","sheets":[]}}"#),
        ),
        (
            "path traversal",
            raw_archive(&[
                (
                    "document.json",
                    &serde_json::to_vec(
                        &serde_json::json!({"format_version":1,"document":sample_document()}),
                    )
                    .unwrap(),
                ),
                ("assets/../../x", b"x"),
            ]),
        ),
    ];
    for (label, bytes) in cases {
        assert!(
            read_package(Cursor::new(bytes)).is_err(),
            "{label} must be rejected"
        );
    }
    assert!(matches!(
        read_package(Cursor::new(json(r#"{"format_version":999,"document":{}}"#))),
        Err(FileError::TooNew(999))
    ));
}

#[test]
fn structurally_inconsistent_document_is_rejected() {
    let mut doc = sample_document();
    let sheet = &mut doc.sheets[0];
    let root = sheet.roots[0];
    sheet.nodes.get_mut(&root).unwrap().children.clear();
    let bytes = raw_archive(&[(
        "document.json",
        &serde_json::to_vec(&serde_json::json!({"format_version":1,"document":doc})).unwrap(),
    )]);
    assert!(matches!(
        read_package(Cursor::new(bytes)),
        Err(FileError::Invalid(_))
    ));
}

#[test]
fn truncated_or_flipped_files_never_panic() {
    let bytes = to_bytes(&sample_package());
    for cut in (0..bytes.len()).step_by(7) {
        let _ = read_package(Cursor::new(&bytes[..cut]));
    }
    for i in (0..bytes.len()).step_by(5) {
        let mut damaged = bytes.clone();
        damaged[i] ^= 0xA5;
        let _ = read_package(Cursor::new(damaged));
    }
}

#[test]
fn rich_node_content_roundtrips_and_unused_assets_are_dropped() {
    let mut pkg = Package::new(sample_document());
    let used = pkg.add_asset(b"voice memo".to_vec(), "webm");
    pkg.add_asset(b"deleted earlier".to_vec(), "png");

    let s = pkg.document.sheets[0].id;
    let node = pkg.document.sheets[0].roots[0];
    let anna = Person {
        id: PersonId(Uuid::from_u128(50)),
        name: "Anna".into(),
        email: "anna@example.com".into(),
        role: "PO".into(),
        color: "#3366ff".into(),
    };
    for cmd in [
        Command::AddPerson {
            person: anna.clone(),
        },
        Command::SetTask {
            sheet: s,
            node,
            task: Some(Task {
                due: Some("2027-03-31".into()),
                assignees: vec![anna.id],
                ..Task::default()
            }),
        },
        Command::SetNodePeople {
            sheet: s,
            node,
            people: vec![anna.id],
        },
        Command::AddLink {
            sheet: s,
            node,
            index: 0,
            link: Link {
                id: LinkId(Uuid::from_u128(51)),
                target: LinkTarget::Url {
                    url: "https://example.com".into(),
                },
                title: "Spec".into(),
            },
        },
        Command::AddAttachment {
            sheet: s,
            node,
            index: 0,
            attachment: Attachment {
                id: AttachmentId(Uuid::from_u128(52)),
                kind: AttachmentKind::Audio,
                asset: used.clone(),
                file_name: "Memo.webm".into(),
                mime_type: "audio/webm".into(),
                size: 10,
                duration_ms: Some(1500),
                width: None,
                height: None,
            },
        },
    ] {
        apply(&mut pkg.document, cmd).unwrap();
    }
    assert!(pkg.missing_assets().is_empty());

    let saved = pkg.without_unused_assets();
    assert_eq!(saved.assets.keys().collect::<Vec<_>>(), vec![&used]);
    assert_eq!(
        pkg.assets.len(),
        2,
        "in-memory package keeps assets for undo"
    );

    let back = read_package(Cursor::new(to_bytes(&saved))).unwrap();
    assert_eq!(back, saved);

    let mut damaged = saved.clone();
    damaged.assets.clear();
    assert_eq!(damaged.missing_assets(), vec![used]);
}

#[test]
fn saved_states_round_trip_and_bad_ones_are_left_out() {
    let mut pkg = sample_package();
    let first = pkg.document.clone();
    pkg.record_version(&first, "2026-12-01T09:00:00Z".into());
    pkg.record_version(&first, "2026-12-01T09:05:00Z".into());
    assert_eq!(
        pkg.versions.len(),
        1,
        "an unchanged state is not recorded twice"
    );
    let mut second = first.clone();
    second.title = "Later".into();
    pkg.record_version(&second, "2026-12-02T10:00:00Z".into());
    let back = read_package(Cursor::new(to_bytes(&pkg))).unwrap();
    assert_eq!(back.versions, pkg.versions);
    assert_eq!(back.versions[1].saved_at, "2026-12-02T10:00:00Z");

    // A damaged saved state does not stop the file from opening.
    let doc = serde_json::to_vec(
        &serde_json::json!({ "format_version": FORMAT_VERSION, "document": first }),
    )
    .unwrap();
    let bytes = raw_archive(&[("document.json", &doc), ("versions/0000.json", b"{broken")]);
    let opened = read_package(Cursor::new(bytes)).unwrap();
    assert!(opened.versions.is_empty());
}

#[test]
fn only_the_newest_saved_states_are_kept() {
    let mut pkg = sample_package();
    for i in 0..(MAX_VERSIONS + 5) {
        let mut d = pkg.document.clone();
        d.title = format!("v{i}");
        pkg.record_version(&d, format!("t{i}"));
    }
    assert_eq!(pkg.versions.len(), MAX_VERSIONS);
    assert_eq!(pkg.versions[0].document.title, "v5");
}
